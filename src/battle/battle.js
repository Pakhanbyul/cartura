// task-4 1단계 시제품 판정 로직. 화면·타이머와 분리된 순수 상태 기계다.
// 시간은 호출자가 advance(dtMs)로 넣는다 (한 번에 최대 MAX_STEP_MS, 내부는 TICK_MS 고정 간격).
//
// 준비(시간제한 없음): 카드팩 구매·개봉 → 사람+무기로 직업 제작 → 격자에 배치·이동·교환 → 장착·판매
//   → 보관 한도 검사 → 전투 시작
// 전투: 적이 화면 오른쪽 밖에서 무리별로 진입, 승패까지 연속 자동전투 (7초 정지 없음)
// 승리: 골드 1회 → 생존자 진형 복귀 → 전진 → 문 선택 → 다음 스테이지 (팩 가격 기본가, 골드 이월)
// 패배: 지휘자 사망 또는 전투 시간 상한 초과 → 다시 시험
import { createRng } from '../core/rng.js';
import {
  MAX_STEP_MS, TICK_MS, BATTLE_LIMIT_MS, W, GRID, CAPACITY, COMMANDER_CELL,
  START_GOLD, VICTORY_GOLD, STORAGE_SIZE, SELL_PRICE, PRICE_STEP, CARD_KINDS, PACKS,
  WEAPONS, TRAITS, BASE_TRAITS, ADVANCED_TRAITS, GRADES, GRADE_MULT, GEARS, HEROES, COMMANDER,
  SKILLS, SKILL_MAX_LEVEL, COMMON_SLOTS, INHERIT_CHANCE, ABSORB_GAIN, SYNTH_ODDS, FUSIONS,
  MATCH, FLAG, PITY_PACKS, HAND, IMPROVED_GROWTH, ATTACK_IMPACT_MS, ENEMY_TYPES, LANES, WAVES, STAGE_HP_GROWTH, RETURN_MS, ADVANCE_MS, DOORS, SCENARIOS,
} from './config.js';

// test: 시험 도구 (정식 화면에는 없다)
//   premium 상위팩 판매, synth 영웅 합성 사용, outcome 합성 결과 강제('random'|'absorb'|'fuse'|'mutant'),
//   inherit 흡수 계승('random'|'on'|'off'), unlocked 해금된 고급 특성, personGuarantee 팩마다 사람 1장 보장,
//   showEntry 준비 중 적 진입 위치 표시
//   개선안: match 3장 맞추기, flag 지휘자 대신 깃발, pity 사람·직업 보정, autoSell 대기 카드 자동 판매(전투 잠금 없음)
export const DEFAULT_TEST = {
  premium: false, synth: true, outcome: 'random', inherit: 'random', unlocked: [], personGuarantee: false, showEntry: false,
  match: false, flag: false, pity: false, autoSell: false, bag: false, hand: false,
};
//   bag 재료 주머니: 무기·장비는 보관함 칸을 차지하지 않고 종류별로 겹쳐 모인다
export const IMPROVED = { match: true, flag: true, pity: true, autoSell: true, bag: true };
//   hand 손패 소환: 카드팩·보관함 대신 손패 3장을 돌려 영웅을 바로 소환한다
export const HAND_MODE = { match: true, flag: true, autoSell: true, hand: true };

export function createBattle({ seed = 1, scenario = 'basic', test, gold } = {}) {
  const sc = SCENARIOS[scenario] ? scenario : 'basic';
  const def = SCENARIOS[sc];
  const s = {
    seed,
    scenario: sc,
    test: { ...DEFAULT_TEST, ...test },
    rng: createRng(seed), // 전투·합성
    packRng: createRng((seed ^ 0x9e3779b9) >>> 0), // 팩 전용: 같은 시드면 배치·합성·전투와 무관하게 같은 팩 순서
    phase: 'prep',
    stage: 1,
    clock: 0, // 이번 전투의 경과 시간(ms). 준비 중에는 흐르지 않는다.
    acc: 0,
    gold: gold ?? def.gold ?? START_GOLD,
    bought: { normal: 0, premium: 0 }, // 이번 스테이지의 팩 종류별 구매 성공 횟수
    rewarded: false,
    storage: [],
    waiting: [], // 보관함 밖 대기 카드 (= 미배치 카드)
    materials: [], // 재료 주머니 (개선안 bag): 무기·장비, 칸 제한 없음
    allies: [], // 지휘자 + 영웅
    enemies: [],
    spawns: [], // 아직 진입하지 않은 적 (준비 중에는 보이지 않는다)
    waveInfo: [], // 무리별 진입 시각·위치 (시험 도구의 진입 위치 표시용)
    pending: [], // 공격 효과 시점에 처리할 피해·회복
    phaseMs: 0, // 복귀·전진 연출 경과 시간
    doors: [],
    chosenDoor: null,
    picks: [], // 위치 교환을 위해 탭한 유닛
    synth: null, // { inheritor, sacrifice, stage } 영웅 합성 창
    pendingInherit: null, // 흡수 계승 성공 후 칸이 가득 차 교체·포기를 고르는 중
    battle: null,
    defeatReason: null,
    lastResult: null,
    lastPack: null,
    lastMerge: null, // 마지막 자동 승급 목록 (연출용, seq로 새 승급 구분)
    autoSold: 0,
    hand: null, // 손패 소환: { cards, swaps, pair, triple, n }
    deals: 0, // 이번 스테이지 돌리기 횟수
    swapsLeft: HAND.swaps, // 이번 스테이지 남은 교체 (스테이지당 1회)
    lastSummon: null, // 마지막 소환 목록 (연출용, seq)
    log: newLog(),
    nextId: 1,
  };
  s.log.stageStartGold = s.gold;
  addCommander(s);
  for (const h of def.heroes) {
    const u = addHero(s, h.card, h.trait, h.gear ? { gear: h.gear[0], grade: h.gear[1] } : null, { c: h.c, r: h.r });
    if (h.skills) u.skills = h.skills.map(([id, level]) => ({ id, level }));
  }
  if (!s.test.hand) for (const c of def.storage) receive(s, { id: s.nextId++, ...c });
  buildWaves(s);
  checkMerge(s);
  return s;
}

function newLog() {
  return {
    packs: 0, packGold: 0, cardsGot: 0, personCards: 0, packsNoPerson: 0, noPersonStreak: 0, maxNoPersonStreak: 0,
    firstCraftPack: null, crafted: 0, deployed: 0, moved: 0, swapped: 0, equipped: 0,
    sold: 0, sellGold: 0, cantAfford: 0, merges: 0, autoSold: 0, deals: 0, dealGold: 0, swaps: 0, summons: 0, pairs: 0, triples: 0, dryStreak: 0, pity: 0, synth: [], battles: [], stageStartGold: 0, stageDeploys: 0,
  };
}

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
export const living = (units) => units.filter((u) => u.alive);
export const heroes = (s) => s.allies.filter((u) => !u.commander);
export const commander = (s) => s.allies.find((u) => u.commander);
export const skillLevel = (u, id) => u.skills.find((k) => k.id === id)?.level ?? 0;
const isPrep = (s) => s.phase === 'prep';
const busy = (s) => !!(s.synth || s.pendingInherit);
const free = (s) => isPrep(s) && !busy(s);

function weighted(rng, table) {
  const entries = Array.isArray(table) ? table.map((w, i) => [i, w]) : Object.entries(table);
  const total = entries.reduce((a, [, w]) => a + w, 0);
  let r = rng() * total;
  for (const [k, w] of entries) { r -= w; if (r < 0) return k; }
  return entries.at(-1)[0];
}

// ── 격자 ──
export const cellPos = ({ c, r }) => ({ x: GRID.x0 + c * GRID.dx, y: GRID.y0 + r * GRID.dy });
const inGrid = (cell) => !!cell && Number.isInteger(cell.c) && Number.isInteger(cell.r)
  && cell.c >= 0 && cell.c < GRID.cols && cell.r >= 0 && cell.r < GRID.rows;
export const occupant = (s, cell) => s.allies.find((u) => u.home.c === cell.c && u.home.r === cell.r) ?? null;

// 배치 영역 안(가장자리 여유 포함)이면 가장 가까운 빈칸, 밖이면 null
export function nearestEmpty(s, x, y, margin = 14) {
  const minX = GRID.x0 - margin, maxX = GRID.x0 + (GRID.cols - 1) * GRID.dx + margin;
  const minY = GRID.y0 - margin - 20, maxY = GRID.y0 + (GRID.rows - 1) * GRID.dy + margin;
  if (x < minX || x > maxX || y < minY || y > maxY) return null;
  let best = null, bestD = Infinity;
  for (let r = 0; r < GRID.rows; r++) {
    for (let c = 0; c < GRID.cols; c++) {
      if (occupant(s, { c, r })) continue;
      const p = cellPos({ c, r });
      const d = Math.hypot(p.x - x, p.y - y);
      if (d < bestD) { best = { c, r }; bestD = d; }
    }
  }
  return best;
}

function firstEmpty(s) {
  for (let c = GRID.cols - 1; c >= 0; c--) {
    for (let r = 0; r < GRID.rows; r++) if (!occupant(s, { c, r })) return { c, r };
  }
  return null;
}

// ── 유닛 ──
function makeUnit(s, side, base, extra) {
  const index = side === 'ally' ? s.allies.length : s.enemies.length;
  return {
    id: s.nextId++, side, ...extra,
    baseHp: base.hp, maxHp: base.hp, hp: base.hp, atk: base.atk, heal: base.heal ?? 0,
    intervalMs: base.intervalMs, role: base.role ?? 'melee', range: base.range, speed: base.speed,
    alive: true, diedAt: null, x: 0, y: 0, left: side === 'enemy', moving: false, home: { c: -1, r: -1 },
    nextActionAt: 250 + index * 120, action: 'idle', actionStartMs: 0, streak: null, hunterUntil: -1,
  };
}

function place(u, cell) {
  u.home = { c: cell.c, r: cell.r };
  const p = cellPos(cell);
  u.x = p.x; u.y = p.y;
}

function addCommander(s) {
  if (s.test.flag) {
    const f = makeUnit(s, 'ally', { hp: FLAG.hp, atk: 0, intervalMs: 1e9, role: 'flag', range: 0, speed: 0 }, {
      commander: true, flag: true, hero: 'flag', name: FLAG.name, trait: null, gear: null,
      kind: 'flag', slots: 0, skills: [], unique: '부러지면 패배',
    });
    place(f, COMMANDER_CELL);
    s.allies.push(f);
    return f;
  }
  const u = makeUnit(s, 'ally', COMMANDER, {
    commander: true, hero: 'commander', name: COMMANDER.name, trait: null, gear: null,
    kind: 'commander', slots: 0, skills: [], unique: '고유 능력 (1단계 비활성)',
  });
  place(u, COMMANDER_CELL);
  s.allies.push(u);
  return u;
}

export const gearValue = (g) => (g ? GEARS[g.gear].base * GRADE_MULT[g.grade] : 0);
const gearStat = (u, stat) => (u.gear && GEARS[u.gear.gear].stat === stat ? gearValue(u.gear) : 0);

// 특성·장비를 반영해 최대 체력을 다시 계산한다. 체력 비율은 유지한다.
function refresh(u) {
  const ratio = u.maxHp ? u.hp / u.maxHp : 1;
  u.maxHp = Math.round((u.baseHp + gearStat(u, 'hp')) * (u.trait === 'sturdy' ? 1.25 : 1));
  u.hp = Math.max(1, Math.round(u.maxHp * ratio));
}

const starMul = (star) => 1 + MATCH.starMult * (star - 1);

function addHero(s, card, trait, gear, cell, star = 1) {
  const h = HEROES[card];
  const m = starMul(star);
  const base = { ...h, hp: Math.round(h.hp * m), atk: Math.round(h.atk * m), heal: h.heal ? Math.round(h.heal * m) : 0 };
  const u = makeUnit(s, 'ally', base, {
    card, star, hero: h.hero, name: h.name, unique: h.unique, pool: h.pool, trait, gear: gear ?? null,
    kind: 'normal', slots: COMMON_SLOTS.normal,
    skills: [{ id: pick(s.rng, h.pool), level: 1 }], // 일반 영웅 1/2
  });
  place(u, cell);
  refresh(u);
  s.allies.push(u);
  return u;
}

// 스킬·특성·장비를 반영한 실제 능력치
export function stats(u, clock = 0) {
  const speed = (u.trait === 'agile' ? 0.15 : 0) + gearStat(u, 'speed') + 0.08 * skillLevel(u, 'haste')
    + (u.trait === 'hunter' && clock < u.hunterUntil ? 0.3 : 0);
  return {
    atk: Math.round(u.atk + 2 * skillLevel(u, 'strike') + (u.trait === 'mighty' ? 4 : 0) + gearStat(u, 'atk')),
    heal: u.heal ? u.heal + 4 * skillLevel(u, 'bless') : 0,
    intervalMs: Math.max(250, Math.round(u.intervalMs * (1 - speed))),
    guard: skillLevel(u, 'guard'),
    regen: 2 * skillLevel(u, 'regen'),
    crit: 0.1 * skillLevel(u, 'focus'),
  };
}

export function findUnit(s, id) {
  return s.allies.find((u) => u.id === id) ?? s.enemies.find((u) => u.id === id) ?? null;
}

// ── 카드 ──
const josaEul = (w) => { const c = w.charCodeAt(w.length - 1) - 0xac00; return c >= 0 && c <= 11171 && c % 28 ? '을' : '를'; };
export const gearLabel = (g) => `${GRADES[g.grade]} ${GEARS[g.gear].name}`;
export const gearDesc = (g) => {
  const d = GEARS[g.gear];
  const v = gearValue(g);
  return `${d.label} +${d.pct ? `${Math.round(v * 100)}%` : Math.round(v)}`;
};
export function cardLabel(c) {
  if (c.kind === 'person') return `${TRAITS[c.trait].name}한 사람`;
  if (c.kind === 'weapon') return WEAPONS[c.weapon].name;
  if (c.kind === 'gear') return gearLabel(c);
  return `${TRAITS[c.trait].name}한 ${HEROES[c.card].name} 카드${(c.star ?? 1) > 1 ? ` ★${c.star}` : ''}`;
}

export const findCard = (s, id) => s.storage.find((c) => c.id === id) ?? s.waiting.find((c) => c.id === id) ?? s.materials.find((c) => c.id === id) ?? null;

function removeCard(s, id) {
  for (const list of [s.storage, s.waiting, s.materials]) {
    const i = list.findIndex((c) => c.id === id);
    if (i >= 0) return list.splice(i, 1)[0];
  }
  return null;
}

// 빈칸이 생기면 대기 카드를 자동으로 넣는다
function fillStorage(s) {
  while (s.storage.length < STORAGE_SIZE && s.waiting.length) s.storage.push(s.waiting.shift());
}

// 새 카드 또는 돌려받은 장비: 빈칸에 넣고 넘치면 대기
function receive(s, card) {
  if (s.test.bag && (card.kind === 'weapon' || card.kind === 'gear')) s.materials.push(card);
  else if (s.storage.length < STORAGE_SIZE) s.storage.push(card);
  else s.waiting.push(card);
  return card;
}

const gearCard = (s, g) => ({ id: s.nextId++, kind: 'gear', gear: g.gear, grade: g.grade });

// 보관함이 가득 차고 대기 카드가 남아 있으면 전투 진입 잠금. 정리해야 할 장수를 돌려준다.
export function cardsToClear(s) {
  return s.storage.length >= STORAGE_SIZE ? s.waiting.length : 0;
}

// ── 카드팩 ──
export const price = (s, type = 'normal') => PACKS[type].base + PRICE_STEP * s.bought[type];

export function canBuy(s, type = 'normal') {
  const p = PACKS[type];
  if (!p || (p.test && !s.test.premium)) return false;
  return free(s) && (s.test.autoSell || s.waiting.length === 0) && s.gold >= price(s, type);
}

function drawPerson(s, pack, r) {
  const roll = r(), which = r(); // 해금 상태와 무관하게 난수 소모량을 같게 유지
  const adv = ADVANCED_TRAITS.filter((t) => s.test.unlocked.includes(t));
  const list = adv.length && roll < pack.advancedTrait ? adv : BASE_TRAITS;
  return list[Math.floor(which * list.length) % list.length];
}

function drawPackCard(s, pack) {
  const r = s.packRng;
  const kind = weighted(r, s.test.match ? MATCH.kinds : CARD_KINDS);
  const id = s.nextId++;
  if (kind === 'job') {
    const weapon = pick(r, Object.keys(WEAPONS));
    return { id, kind, card: WEAPONS[weapon].card, trait: drawPerson(s, pack, r), gear: null, star: 1 };
  }
  if (kind === 'person') return { id, kind, trait: drawPerson(s, pack, r), gear: null };
  if (kind === 'weapon') return { id, kind, weapon: pick(r, Object.keys(WEAPONS)) };
  const gear = pick(r, Object.keys(GEARS));
  return { id, kind, gear, grade: Number(weighted(r, pack.gearGrades)) };
}

// 한 번의 구매 = 한 번 차감 + 한 번 개봉 + 다음 가격 인상. 실패하면 골드·가격·카드 모두 그대로.
export function buyPack(s, type = 'normal') {
  if (!canBuy(s, type)) return null;
  const pack = PACKS[type];
  const cost = price(s, type);
  s.gold -= cost;
  s.bought[type]++;
  const cards = Array.from({ length: pack.size }, () => drawPackCard(s, pack));
  const source = (c) => c.kind === 'person' || c.kind === 'job';
  const pity = s.test.pity && s.log.dryStreak >= PITY_PACKS;
  if ((s.test.personGuarantee || pity) && !cards.some(source)) {
    const last = cards.at(-1);
    const trait = drawPerson(s, pack, s.packRng);
    cards[cards.length - 1] = s.test.match
      ? { id: last.id, kind: 'job', card: WEAPONS[pick(s.packRng, Object.keys(WEAPONS))].card, trait, gear: null, star: 1 }
      : { id: last.id, kind: 'person', trait, gear: null };
    if (pity) s.log.pity++;
  }
  s.log.dryStreak = cards.some(source) ? 0 : s.log.dryStreak + 1;
  for (const c of cards) receive(s, c);
  const persons = cards.filter((c) => c.kind === 'person').length;
  const L = s.log;
  L.packs++; L.packGold += cost; L.cardsGot += cards.length; L.personCards += persons;
  if (persons) L.noPersonStreak = 0;
  else { L.packsNoPerson++; L.noPersonStreak++; L.maxNoPersonStreak = Math.max(L.maxNoPersonStreak, L.noPersonStreak); }
  s.lastPack = cards.map((c) => c.id);
  s.lastResult = { type: 'pack', pack: pack.name, cost, cards: cards.map(cardLabel) };
  const opened = cards.map((c) => ({ ...c, label: cardLabel(c) })); // 승급으로 사라져도 개봉 연출에 쓸 사본
  checkMerge(s);
  return opened;
}

export function sell(s, cardId) {
  if (!free(s)) return false;
  const c = removeCard(s, cardId);
  if (!c) return false;
  s.gold += SELL_PRICE;
  s.log.sold++;
  s.log.sellGold += SELL_PRICE;
  fillStorage(s);
  s.lastResult = { type: 'sell', card: cardLabel(c), gold: SELL_PRICE };
  return true;
}

// ── 카드끼리 합성 (1단계: 사람+무기, 사람+장비, 직업 카드+장비) ──
// sacrifice = 끌어온 카드(제물), inheritor = 놓은 곳의 카드(계승자). 순서가 바뀌어도 결과는 같다.
export function combinePreview(s, sacrificeId, inheritorId) {
  const a = findCard(s, sacrificeId), b = findCard(s, inheritorId);
  if (!a || !b) return null;
  if (a === b) return { ok: false, reason: '자기 자신과는 합성할 수 없습니다' };
  const by = (kind) => (a.kind === kind ? a : b.kind === kind ? b : null);
  const person = by('person'), weapon = by('weapon'), gear = by('gear'), job = by('job');
  if (person && weapon) {
    const card = WEAPONS[weapon.weapon].card;
    return {
      ok: true, type: 'craft', sacrifice: a, inheritor: b,
      result: `${TRAITS[person.trait].name}한 ${HEROES[card].name} 카드`,
      note: `특성 ${TRAITS[person.trait].name} 유지${person.gear ? ` · ${gearLabel(person.gear)} 착용` : ''}`,
      card, trait: person.trait, gear: person.gear, personId: person.id, weaponId: weapon.id,
    };
  }
  if ((person || job) && gear) {
    const holder = person ?? job;
    return {
      ok: true, type: 'holdGear', sacrifice: a, inheritor: b,
      result: `${gearLabel(gear)}${josaEul(GEARS[gear.gear].name)} 지닌 ${cardLabel(holder)}`,
      note: holder.gear ? `기존 ${gearLabel(holder.gear)}은(는) 보관함으로 돌아갑니다` : '배치하면 영웅의 장비 칸으로 옮겨 갑니다',
      holderId: holder.id, gearId: gear.id,
    };
  }
  return { ok: false, reason: '1단계에서는 아직 지원하지 않는 조합입니다 (2단계 자유 합성)' };
}

export function combine(s, sacrificeId, inheritorId) {
  if (!free(s)) return null;
  const pv = combinePreview(s, sacrificeId, inheritorId);
  if (!pv?.ok) return null;
  if (pv.type === 'craft') {
    removeCard(s, pv.personId);
    removeCard(s, pv.weaponId);
    const job = receive(s, { id: s.nextId++, kind: 'job', card: pv.card, trait: pv.trait, gear: pv.gear, star: 1 });
    fillStorage(s);
    s.log.crafted++;
    if (s.log.firstCraftPack === null) s.log.firstCraftPack = s.log.packs;
    s.lastResult = { type: 'craft', card: cardLabel(job), note: pv.note };
    checkMerge(s);
    return job;
  }
  const holder = findCard(s, pv.holderId);
  const g = removeCard(s, pv.gearId);
  const old = holder.gear;
  holder.gear = { gear: g.gear, grade: g.grade };
  if (old) receive(s, gearCard(s, old));
  fillStorage(s);
  s.log.equipped++;
  s.lastResult = { type: 'holdGear', card: cardLabel(holder), gear: gearLabel(holder.gear), returned: old ? gearLabel(old) : null };
  checkMerge(s);
  return holder;
}

// 사람 + 무기 → 직업 카드
export function craft(s, personId, weaponId) {
  const pv = combinePreview(s, personId, weaponId);
  return pv?.type === 'craft' ? combine(s, personId, weaponId) : null;
}

// ── 배치·이동·교환 ──
export const heroCount = (s) => heroes(s).length;

// 직업 카드를 격자에 배치 (cell이 없으면 앞쪽 빈칸). 수용량을 먼저 검사하고, 가득 차면 카드를 그대로 둔다.
export function deploy(s, jobId, cell) {
  if (!free(s)) return null;
  const c = findCard(s, jobId);
  if (!c || c.kind !== 'job') return null;
  if (heroCount(s) >= CAPACITY) return null;
  const target = cell ?? firstEmpty(s);
  if (!inGrid(target) || occupant(s, target)) return null;
  removeCard(s, jobId);
  const u = addHero(s, c.card, c.trait, c.gear, target, c.star ?? 1);
  if (HEROES[c.card].rare) { u.rare = true; u.color = HEROES[c.card].color; }
  fillStorage(s);
  s.log.deployed++;
  s.log.stageDeploys++;
  s.lastResult = { type: 'deploy', name: u.name, trait: u.trait };
  checkMerge(s);
  return u;
}

// 영웅(또는 지휘자)을 빈칸으로 이동
export function moveUnit(s, unitId, cell) {
  if (!free(s)) return false;
  const u = s.allies.find((x) => x.id === unitId);
  if (!u || !inGrid(cell) || occupant(s, cell)) return false;
  place(u, cell);
  s.picks = [];
  s.log.moved++;
  return true;
}

export function swapUnits(s, aId, bId) {
  if (!free(s) || aId === bId) return false;
  const a = s.allies.find((x) => x.id === aId), b = s.allies.find((x) => x.id === bId);
  if (!a || !b) return false;
  const ha = a.home;
  place(a, b.home);
  place(b, ha);
  s.picks = [];
  s.log.swapped++;
  return true;
}

// 탭으로 위치 교환: 첫 탭 선택, 같은 유닛 다시 탭 해제, 다른 유닛 탭 교환
export function tapUnit(s, id) {
  if (!free(s) || !s.allies.some((u) => u.id === id)) return false;
  if (s.picks[0] === id) { s.picks = []; return true; }
  if (!s.picks.length) { s.picks = [id]; return true; }
  return swapUnits(s, s.picks[0], id);
}

// 장비 카드를 배치한 영웅에게 장착. 기존 장비는 보관함으로 돌아간다(넘치면 대기).
export function equip(s, gearId, heroId) {
  if (!free(s)) return false;
  const g = findCard(s, gearId);
  const u = heroes(s).find((x) => x.id === heroId);
  if (!g || g.kind !== 'gear' || !u) return false;
  removeCard(s, gearId);
  const old = u.gear;
  u.gear = { gear: g.gear, grade: g.grade };
  refresh(u);
  if (old) receive(s, gearCard(s, old));
  fillStorage(s);
  s.log.equipped++;
  s.lastResult = { type: 'equip', name: u.name, gear: gearLabel(u.gear), returned: old ? gearLabel(old) : null };
  checkMerge(s);
  return true;
}

// ── 손패 소환 ──
// 돌리기: 손패 3장을 새로 뽑는다. 같은 직업 2장 → 그 직업 1성 소환, 3장 → 2성 소환 (손패마다 각각 한 번).
// 교체: 손패 한 장을 다시 뽑는다 (스테이지당 1회 — 아껴 써야 한다). 교체로 2장·3장이 되면 아직 받지 않은 소환을 준다.
// 소환된 영웅은 격자 빈칸에 바로 선다. 자리가 없으면 직업 카드로 보관함에 들어간다.
export const dealCost = (s) => (s.deals < HAND.freeDeals ? 0 : HAND.cost + HAND.step * (s.deals - HAND.freeDeals));
export const canDeal = (s) => s.test.hand && free(s) && s.gold >= dealCost(s);
export const canSwap = (s) => s.test.hand && free(s) && !!s.hand && s.swapsLeft > 0 && !s.hand.triple;

const drawJob = (s) => weighted(s.packRng, HAND.jobs);

export function deal(s) {
  if (!canDeal(s)) return null;
  const cost = dealCost(s);
  s.gold -= cost;
  s.deals++;
  s.log.deals++;
  s.log.dealGold += cost;
  s.hand = { cards: Array.from({ length: HAND.size }, () => drawJob(s)), swapped: false, pair: false, triple: false, n: s.log.deals, changed: null };
  s.lastResult = { type: 'deal', cost };
  return evalHand(s);
}

export function swapCard(s, i) {
  if (!canSwap(s) || !(i >= 0 && i < s.hand.cards.length)) return null;
  s.hand.cards[i] = drawJob(s);
  s.swapsLeft--;
  s.hand.swapped = true;
  s.hand.changed = i;
  s.log.swaps++;
  return evalHand(s);
}

// 손패에서 가장 많은 직업과 장수
export function handBest(cards) {
  const n = {};
  for (const c of cards) n[c] = (n[c] ?? 0) + 1;
  const [card, count] = Object.entries(n).sort((a, b) => b[1] - a[1])[0];
  return { card, count };
}

function evalHand(s) {
  const h = s.hand;
  const { card, count } = handBest(h.cards);
  const got = [];
  if (count >= 2 && !h.pair) { h.pair = true; s.log.pairs++; got.push(summon(s, card, 1)); }
  if (count >= 3 && !h.triple) { h.triple = true; s.log.triples++; got.push(summon(s, card, 2)); }
  if (got.length) {
    s.lastSummon = { list: got, seq: (s.lastSummon?.seq ?? 0) + 1 };
    checkMerge(s);
  }
  return got;
}

function summon(s, card, star) {
  const traits = [...BASE_TRAITS, ...s.test.unlocked];
  const trait = pick(s.rng, traits);
  s.log.summons++;
  if (heroCount(s) < CAPACITY) {
    const p = cellPos({ c: 3, r: 1 });
    const cell = nearestEmpty(s, p.x, p.y + 13, 999);
    if (cell) {
      const u = addHero(s, card, trait, null, cell, star);
      if (HEROES[card].rare) { u.rare = true; u.color = HEROES[card].color; }
      return { name: HEROES[card].name, star, trait, unitId: u.id, rare: !!HEROES[card].rare };
    }
  }
  const c = receive(s, { id: s.nextId++, kind: 'job', card, trait, gear: null, star });
  return { name: HEROES[card].name, star, trait, cardId: c.id, stored: true };
}

// ── 3장 맞추기 (개선안) ──
// 같은 직업·같은 별의 보관 카드와 배치 영웅이 3개 모이면 자동으로 하나가 되어 별이 오른다.
// 배치 영웅이 있으면 그 영웅(첫 영웅)이 남아 자리·특성·장비를 유지하고, 나머지의 장비는 보관함으로 돌아간다.
// 같은 장비·같은 등급 3장은 한 등급 위 장비 1장이 된다 (전설은 제외).
const allCards = (s) => [...s.storage, ...s.waiting, ...s.materials];

// 직업별 진행도: [{ card, name, star, count }]
export function matchProgress(s) {
  if (!s.test.match) return [];
  const out = [];
  for (const card of Object.keys(HEROES)) {
    for (let star = 1; star < MATCH.maxStar; star++) {
      const n = heroes(s).filter((u) => u.kind === 'normal' && u.card === card && u.star === star).length
        + allCards(s).filter((c) => c.kind === 'job' && c.card === card && (c.star ?? 1) === star).length;
      if (n) out.push({ card, name: HEROES[card].name, star, count: n });
    }
  }
  return out;
}

function starUp(u) {
  const k = starMul(u.star + 1) / starMul(u.star);
  u.baseHp = Math.round(u.baseHp * k);
  u.atk = Math.round(u.atk * k);
  if (u.heal) u.heal = Math.round(u.heal * k);
  u.star++;
  refresh(u);
  u.hp = u.maxHp;
}

function checkMerge(s) {
  if (!s.test.match || s.phase !== 'prep') return;
  const merged = [];
  let again = true;
  while (again) {
    again = false;
    for (const card of Object.keys(HEROES)) {
      for (let star = 1; star < MATCH.maxStar; star++) {
        const hs = heroes(s).filter((u) => u.kind === 'normal' && u.card === card && u.star === star);
        const cs = allCards(s).filter((c) => c.kind === 'job' && c.card === card && (c.star ?? 1) === star);
        if (hs.length + cs.length < MATCH.need) continue;
        const [base, ...rest] = [...hs, ...cs].slice(0, MATCH.need);
        for (const p of rest) {
          if (p.side) consume(s, p);
          else { const c = removeCard(s, p.id); if (c.gear) receive(s, gearCard(s, c.gear)); }
        }
        if (base.side) starUp(base);
        else base.star = star + 1;
        merged.push({ type: 'job', name: HEROES[card].name, star: star + 1, trait: base.trait, unitId: base.side ? base.id : null, cardId: base.side ? null : base.id });
        again = true;
      }
    }
    // 같은 무기 3개 → 그 무기의 직업 카드 (기본 특성 무작위)
    for (const weapon of Object.keys(WEAPONS)) {
      const cs = allCards(s).filter((c) => c.kind === 'weapon' && c.weapon === weapon);
      if (cs.length < MATCH.need) continue;
      cs.slice(0, MATCH.need).forEach((c) => removeCard(s, c.id));
      const job = receive(s, { id: s.nextId++, kind: 'job', card: WEAPONS[weapon].card, trait: pick(s.rng, BASE_TRAITS), gear: null, star: 1 });
      merged.push({ type: 'weapon', name: `${WEAPONS[weapon].name} 3개 → ${cardLabel(job)}`, cardId: job.id });
      again = true;
    }
    for (const gear of Object.keys(GEARS)) {
      for (let grade = 0; grade < GRADES.length - 1; grade++) {
        const cs = allCards(s).filter((c) => c.kind === 'gear' && c.gear === gear && c.grade === grade);
        if (cs.length < MATCH.need) continue;
        cs.slice(1, MATCH.need).forEach((c) => removeCard(s, c.id));
        cs[0].grade++;
        merged.push({ type: 'gear', name: gearLabel(cs[0]), cardId: cs[0].id });
        again = true;
      }
    }
  }
  fillStorage(s);
  s.picks = s.picks.filter((id) => s.allies.some((u) => u.id === id));
  if (merged.length) {
    s.lastMerge = { list: merged, seq: (s.lastMerge?.seq ?? 0) + 1 };
    s.log.merges += merged.length;
  }
}

// ── 영웅 합성: 흡수·융합·돌연변이 중 한 번 추첨 ──
export function fusionKey(a, b) {
  if (a.kind !== 'normal' || b.kind !== 'normal' || a.card === b.card) return null;
  return [a.card, b.card].sort().join('');
}

export function synthOdds(a, b) {
  const key = fusionKey(a, b);
  if (!key) return { absorb: 100, fuse: 0, mutant: 0 };
  return { ...(SYNTH_ODDS[key] ?? SYNTH_ODDS.default) };
}

// 세 확률이 각각 0 이상, 합계 100, 융합 < 흡수 (동률·역전 거부)
export function validOdds(o) {
  const v = [o.absorb, o.fuse, o.mutant];
  return v.every((x) => Number.isFinite(x) && x >= 0) && v.reduce((a, b) => a + b, 0) === 100 && o.fuse < o.absorb;
}

// 영웅을 다른 영웅 위로 끌어 놓으면 합성 창을 연다. 놓은 곳의 영웅이 계승자, 끌어온 영웅이 제물.
export function openSynth(s, sacrificeId, inheritorId) {
  if (!free(s) || !s.test.synth || sacrificeId === inheritorId) return false;
  const sac = heroes(s).find((u) => u.id === sacrificeId);
  const inh = heroes(s).find((u) => u.id === inheritorId);
  if (!sac?.alive || !inh?.alive) return false;
  s.synth = { inheritor: inh.id, sacrifice: sac.id, stage: s.stage };
  s.picks = [];
  return true;
}

export function cancelSynth(s) {
  if (!s.synth) return false;
  s.synth = null;
  return true;
}

function inheritCandidates(kept, material) {
  return material.skills.map((k) => k.id).filter((id) => skillLevel(kept, id) < SKILL_MAX_LEVEL);
}

function currentPair(s) {
  const sy = s.synth;
  if (!sy || !isPrep(s) || s.pendingInherit || sy.stage !== s.stage) return null;
  const inh = heroes(s).find((u) => u.id === sy.inheritor);
  const sac = heroes(s).find((u) => u.id === sy.sacrifice);
  if (!inh?.alive || !sac?.alive || inh === sac) return null;
  return { inh, sac };
}

// 합성 창 미리보기: 결과 유형별 확률은 공개, 융합 직업은 ??로 숨긴다
export function synthPreview(s) {
  const pair = currentPair(s);
  if (!pair) return null;
  const { inh, sac } = pair;
  const cands = inheritCandidates(inh, sac).map((id) => {
    const has = skillLevel(inh, id);
    const effect = has ? `${SKILLS[id].name} Lv${has}→${has + 1}`
      : inh.skills.length < inh.slots ? `${SKILLS[id].name} Lv1 빈칸에 추가` : `${SKILLS[id].name} — 칸이 가득 차 교체 또는 포기`;
    return { id, effect };
  });
  return {
    inheritor: inh, sacrifice: sac,
    odds: synthOdds(inh, sac),
    keepTrait: inh.trait, keepGear: inh.gear, returnGear: sac.gear,
    returnOverflow: !!sac.gear && s.storage.length >= STORAGE_SIZE,
    absorb: {
      gain: { ...ABSORB_GAIN }, chance: INHERIT_CHANCE, candidates: cands,
      note: cands.length ? `후보 중 1개를 무작위로 골라 ${INHERIT_CHANCE * 100}% 확률로 계승` : '계승할 스킬 후보 없음 — 능력치만 오릅니다',
    },
  };
}

function drawOutcome(s, odds) {
  const forced = s.test.outcome;
  if (forced !== 'random' && odds[forced] > 0) return forced;
  const r = s.rng() * 100;
  if (r < odds.absorb) return 'absorb';
  if (r < odds.absorb + odds.fuse) return 'fuse';
  return 'mutant';
}

function roll(s, mode, chance) {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return s.rng() < chance;
}

// 제물 소모: 예약된 공격·회복을 버리고, 장비는 보관함으로 돌려준다(넘치면 대기 → 한도 재검사)
function consume(s, u) {
  u.alive = false;
  s.allies.splice(s.allies.indexOf(u), 1);
  s.pending = s.pending.filter((p) => p.source !== u.id && p.target !== u.id);
  if (u.gear) { receive(s, gearCard(s, u.gear)); u.gear = null; }
}

export function confirmSynth(s) {
  const pair = currentPair(s);
  if (!pair) return false;
  const { inh, sac } = pair;
  const odds = synthOdds(inh, sac);
  const outcome = drawOutcome(s, odds);
  s.log.synth.push({ inheritor: inh.name, sacrifice: sac.name, odds, outcome });
  s.synth = null;
  if (outcome === 'absorb') absorb(s, inh, sac);
  else fuse(s, inh, sac, outcome === 'mutant');
  checkMerge(s);
  return true;
}

function fuse(s, inh, sac, mutant) {
  const key = fusionKey(inh, sac);
  const def = FUSIONS[key];
  const union = [...new Set([...inh.skills, ...sac.skills].map((k) => k.id))];
  const first = pick(s.rng, union);
  const second = pick(s.rng, def.pool.filter((id) => id !== first));
  const ratio = (inh.hp / inh.maxHp + sac.hp / sac.maxHp) / 2; // 체력 비율 유지 (두 재료 평균)
  const { trait, gear, home } = inh; // 계승자의 특성·장비·자리 유지
  const at = s.allies.indexOf(inh);
  inh.gear = null;
  consume(s, inh);
  consume(s, sac); // 제물의 장비는 반환
  const u = makeUnit(s, 'ally', def, {
    card: key, hero: def.sprite, name: def.name, unique: def.unique, pool: def.pool,
    trait, gear, kind: mutant ? 'mutant' : 'fused', slots: mutant ? COMMON_SLOTS.mutant : COMMON_SLOTS.fused,
    color: def.color, from: [inh.name, sac.name],
    skills: [{ id: first, level: 1 }, { id: second, level: 1 }],
  });
  place(u, home);
  u.maxHp = 0;
  refresh(u);
  u.hp = Math.max(1, Math.round(u.maxHp * ratio));
  s.allies.splice(Math.max(1, Math.min(at, s.allies.length)), 0, u);
  s.lastResult = { type: 'fuse', unitId: u.id, name: u.name, mutant, from: u.from };
}

function absorb(s, kept, material) {
  kept.atk += ABSORB_GAIN.atk;
  kept.baseHp += ABSORB_GAIN.maxHp;
  refresh(kept);
  const cands = inheritCandidates(kept, material);
  consume(s, material);
  const result = { type: 'absorb', unitId: kept.id, name: kept.name, material: material.name, gain: { ...ABSORB_GAIN }, skill: null, success: null, outcome: 'none' };
  if (cands.length) {
    result.skill = pick(s.rng, cands);
    result.success = roll(s, s.test.inherit, INHERIT_CHANCE);
    if (result.success) {
      const has = kept.skills.find((k) => k.id === result.skill);
      if (has) { has.level++; result.outcome = 'levelUp'; result.level = has.level; }
      else if (kept.skills.length < kept.slots) { kept.skills.push({ id: result.skill, level: 1 }); result.outcome = 'added'; }
      else { s.pendingInherit = { unitId: kept.id, skill: result.skill, stage: s.stage }; result.outcome = 'choose'; }
    } else result.outcome = 'failed';
  }
  s.lastResult = result;
}

// 칸이 가득 찬 상태에서 계승 성공: 교체할 칸 번호 또는 null(포기)
export function resolveInherit(s, replaceIndex) {
  const p = s.pendingInherit;
  if (!p || !isPrep(s) || p.stage !== s.stage) return false;
  const u = heroes(s).find((x) => x.id === p.unitId);
  if (!u) { s.pendingInherit = null; return false; }
  if (replaceIndex === null) s.lastResult = { ...s.lastResult, outcome: 'gaveUp' };
  else {
    if (!Number.isInteger(replaceIndex) || !u.skills[replaceIndex]) return false;
    const old = u.skills[replaceIndex].id;
    u.skills[replaceIndex] = { id: p.skill, level: 1 };
    s.lastResult = { ...s.lastResult, outcome: 'replaced', replaced: old };
  }
  s.pendingInherit = null;
  return true;
}

// ── 적 진입 ──
// 같은 시드·스테이지면 준비 중 선택과 무관하게 같은 적 구성·진입 위치가 나온다
function buildWaves(s) {
  const r = createRng(((s.seed * 31) ^ (s.stage * 7919)) >>> 0);
  const laneKeys = Object.keys(LANES);
  const G = IMPROVED_GROWTH;
  const hpMul = s.test.match ? G.hpBase + G.hp * (s.stage - 1) : 1 + STAGE_HP_GROWTH * (s.stage - 1);
  const atkMul = s.test.match ? 1 + G.atk * (s.stage - 1) : 1;
  const extra = s.test.match ? Math.floor((s.stage - 1) / G.extraEvery) : 0;
  s.spawns = [];
  s.waveInfo = [];
  WAVES.forEach((wave, wi) => {
    const lane = pick(r, laneKeys);
    s.waveInfo.push({ at: wave.at, lane });
    const units = wi === WAVES.length - 1 ? [...wave.units, ...Array(extra).fill('goblin')] : wave.units;
    units.forEach((type, i) => {
      const [y0, y1] = LANES[lane].y;
      s.spawns.push({ at: wave.at + i * 350, type, wave: wi, x: W + 16 + (i % 2) * 10, y: Math.round(y0 + r() * (y1 - y0)), hpMul, atkMul });
    });
  });
  s.spawns.sort((a, b) => a.at - b.at);
}

function spawnEnemy(s, sp) {
  const e = ENEMY_TYPES[sp.type];
  const hp = Math.round(e.hp * sp.hpMul);
  const u = makeUnit(s, 'enemy', { ...e, hp, atk: Math.round(e.atk * (sp.atkMul ?? 1)) }, { type: sp.type, name: e.name, skills: [], trait: null, gear: null, wave: sp.wave });
  u.x = sp.x; u.y = sp.y; u.left = true;
  u.nextActionAt = s.clock + 400;
  s.enemies.push(u);
}

// ── 전투 ──
export function canStart(s) {
  return free(s) && (s.test.autoSell || cardsToClear(s) === 0);
}

export function startBattle(s) {
  if (!canStart(s)) return false;
  if (s.gold < price(s, 'normal')) s.log.cantAfford++;
  // 개선안: 대기 카드는 전투 시작 때 1G씩 자동 판매 (전투 잠금 대신)
  s.autoSold = s.test.autoSell ? s.waiting.length : 0;
  if (s.autoSold) {
    s.gold += s.autoSold * SELL_PRICE;
    s.log.autoSold += s.autoSold;
    s.log.sellGold += s.autoSold * SELL_PRICE;
    s.waiting = [];
  }
  s.picks = [];
  s.lastResult = null;
  s.lastPack = null;
  s.phase = 'battle';
  s.clock = 0;
  s.acc = 0;
  s.pending = [];
  s.enemies = [];
  s.allies.forEach((u, i) => {
    place(u, u.home); // 전투 시작 시 최종 배치 칸 저장
    u.nextActionAt = 250 + i * 120;
    u.action = 'idle'; u.actionStartMs = 0; u.moving = false; u.streak = null; u.hunterUntil = -1; u.left = false;
  });
  s.battle = { firstDeathMs: null, heroWipeMs: null, entryDoneMs: null, hadHeroes: heroCount(s) > 0 };
  return true;
}

export function advance(s, dtMs) {
  const dt = Math.min(Math.max(0, Number(dtMs) || 0), MAX_STEP_MS);
  if (s.phase === 'battle') {
    s.acc += dt;
    while (s.acc >= TICK_MS && s.phase === 'battle') { s.acc -= TICK_MS; tick(s); }
  } else if (s.phase === 'return') {
    s.phaseMs = Math.min(RETURN_MS, s.phaseMs + dt);
    const t = s.phaseMs / RETURN_MS;
    for (const u of living(s.allies)) {
      const p = cellPos(u.home);
      u.x = u.fromX + (p.x - u.fromX) * t;
      u.y = u.fromY + (p.y - u.fromY) * t;
    }
    if (s.phaseMs >= RETURN_MS) { s.phase = 'advance'; s.phaseMs = 0; }
  } else if (s.phase === 'advance') {
    s.phaseMs = Math.min(ADVANCE_MS, s.phaseMs + dt);
    if (s.phaseMs >= ADVANCE_MS) s.phase = 'doors';
  }
  return s;
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const impactDelay = (u) => (u.commander ? COMMANDER.releaseMs + COMMANDER.flightMs : ATTACK_IMPACT_MS);
const windup = (u) => (u.commander ? COMMANDER.releaseMs : ATTACK_IMPACT_MS);

function tick(s) {
  s.clock += TICK_MS;
  while (s.spawns.length && s.spawns[0].at <= s.clock) spawnEnemy(s, s.spawns.shift());
  if (!s.spawns.length && s.battle.entryDoneMs === null) s.battle.entryDoneMs = s.clock;
  const due = s.pending.filter((p) => p.at <= s.clock).sort((a, b) => a.at - b.at);
  for (const p of due) {
    resolveImpact(s, p);
    if (checkEnd(s)) return;
  }
  for (const u of [...living(s.allies), ...living(s.enemies)]) act(s, u);
  separate(living(s.allies));
  separate(living(s.enemies));
  checkEnd(s);
}

function chooseTarget(s, u) {
  const foes = living(u.side === 'ally' ? s.enemies : s.allies);
  if (u.role === 'healer' || u.role === 'paladin') {
    const limit = u.role === 'healer' ? 1 : 0.6;
    const hurt = living(s.allies).filter((a) => !a.flag && a.hp < a.maxHp * limit).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) return { target: hurt, kind: 'heal' };
  }
  if (!foes.length) return null;
  if (u.role === 'assassin') return { target: [...foes].sort((a, b) => a.hp - b.hp || dist(u, a) - dist(u, b))[0], kind: 'damage' };
  return { target: foes.reduce((best, f) => (dist(u, f) < dist(u, best) ? f : best)), kind: 'damage' };
}

function act(s, u) {
  if (u.flag) return; // 깃발은 움직이거나 공격하지 않는다
  if (u.action === 'attack' && s.clock - u.actionStartMs < windup(u)) return; // 공격 동작 중에는 멈춘다
  const t = chooseTarget(s, u);
  u.moving = false;
  if (!t) return;
  const { target, kind } = t;
  const d = dist(u, target);
  if (target !== u && Math.abs(target.x - u.x) > 2) u.left = target.x < u.x;
  if (d > u.range + 0.5) { // 부동소수 오차로 사거리 경계에서 멈추지 않게 여유를 둔다
    const step = Math.min((u.speed * TICK_MS) / 1000, d - u.range);
    u.x += ((target.x - u.x) / d) * step;
    u.y += ((target.y - u.y) / d) * step;
    if (u.side === 'ally') u.x = Math.min(W - 10, Math.max(8, u.x)); // 아군은 화면 밖으로 나가지 않는다
    u.moving = true;
    return;
  }
  if (s.clock < u.nextActionAt) return;
  const st = stats(u, s.clock);
  u.nextActionAt = s.clock + st.intervalMs;
  if (st.regen) u.hp = Math.min(u.maxHp, u.hp + st.regen);
  let amount = kind === 'heal' ? st.heal : st.atk;
  if (kind === 'damage') {
    if (u.trait === 'duelist') {
      u.streak = u.streak?.target === target.id ? { target: target.id, count: u.streak.count + 1 } : { target: target.id, count: 0 };
      amount += 2 * Math.min(u.streak.count, 5);
    }
    if (st.crit && s.rng() < st.crit) amount *= 2;
  }
  u.action = 'attack';
  u.actionStartMs = s.clock;
  s.pending.push({ at: s.clock + impactDelay(u), source: u.id, target: target.id, kind, amount });
}

// 같은 편끼리 겹치지 않게 살짝 밀어낸다
function separate(units) {
  for (let i = 0; i < units.length; i++) {
    for (let j = i + 1; j < units.length; j++) {
      const a = units[i], b = units[j];
      const dx = b.x - a.x, dy = b.y - a.y;
      const d = Math.hypot(dx, dy);
      if (d >= 14) continue;
      const push = (14 - d) / 2;
      const nx = d ? dx / d : 0, ny = d ? dy / d : 1;
      a.x -= nx * push; a.y -= ny * push;
      b.x += nx * push; b.y += ny * push;
    }
  }
  for (const u of units) u.y = Math.min(206, Math.max(104, u.y));
}

function resolveImpact(s, p) {
  s.pending.splice(s.pending.indexOf(p), 1);
  const src = findUnit(s, p.source);
  const tgt = findUnit(s, p.target);
  if (!src?.alive || !tgt?.alive) return; // 공격자 사망·소모 시 취소, 대상 사망 시 헛침
  if (p.kind === 'heal') {
    tgt.hp = Math.min(tgt.maxHp, tgt.hp + p.amount);
    return;
  }
  tgt.hp = Math.max(0, tgt.hp - Math.max(1, p.amount - stats(tgt).guard));
  if (tgt.action !== 'attack' || s.clock - tgt.actionStartMs >= windup(tgt)) {
    tgt.action = 'hit';
    tgt.actionStartMs = s.clock;
  }
  if (tgt.hp <= 0) {
    tgt.alive = false;
    tgt.diedAt = s.clock;
    s.pending = s.pending.filter((q) => q.source !== tgt.id);
    if (src.trait === 'hunter') src.hunterUntil = s.clock + 3000;
    if (tgt.side === 'ally' && !tgt.commander) {
      s.battle.firstDeathMs ??= s.clock;
      if (s.battle.heroWipeMs === null && !living(heroes(s)).length) s.battle.heroWipeMs = s.clock;
    }
  }
}

function checkEnd(s) {
  if (s.phase !== 'battle') return true;
  if (!commander(s).alive) return defeat(s, s.test.flag ? 'flag' : 'commander');
  // 깃발은 싸우지 못하므로 영웅이 모두 쓰러지면 바로 패배한다
  if (s.test.flag && !living(heroes(s)).length) return defeat(s, 'wipe');
  if (!s.spawns.length && !living(s.enemies).length) return victory(s);
  if (s.clock >= BATTLE_LIMIT_MS) return defeat(s, 'timeout');
  return false;
}

function record(s, result, reason) {
  const b = s.battle;
  const cmd = commander(s);
  s.log.battles.push({
    stage: s.stage, result, reason, timeMs: s.clock,
    commanderHp: Math.round(cmd.hp), commanderMaxHp: cmd.maxHp,
    survivors: living(heroes(s)).length, heroes: heroCount(s),
    firstDeathMs: b.firstDeathMs, heroWipeMs: b.heroWipeMs,
    commanderSoloMs: b.heroWipeMs !== null && b.hadHeroes ? s.clock - b.heroWipeMs : 0,
    entryDoneMs: b.entryDoneMs, deploys: s.log.stageDeploys, startGold: s.log.stageStartGold, endGold: s.gold,
  });
}

function victory(s) {
  s.phase = 'return';
  s.phaseMs = 0;
  s.pending = [];
  if (!s.rewarded) { s.rewarded = true; s.gold += VICTORY_GOLD; }
  record(s, 'win', null);
  // 생존자만 지정 진형으로 돌아간다. 쓰러진 영웅의 빈자리는 채우지 않는다.
  for (const u of s.allies) { u.fromX = u.x; u.fromY = u.y; u.action = 'idle'; u.moving = false; u.left = false; }
  s.doors = DOORS.map((d) => ({ ...d }));
  return true;
}

function defeat(s, reason) {
  s.phase = 'defeat';
  s.defeatReason = reason;
  s.pending = [];
  s.spawns = []; // 남은 진입 예약 취소
  record(s, 'lose', reason);
  return true;
}

export function chooseDoor(s, index) {
  if (s.phase !== 'doors' || !s.doors[index]) return false;
  s.chosenDoor = s.doors[index];
  s.phase = 'door';
  return true;
}

// 다음 스테이지: 팩 가격을 기본가로 되돌리고 골드는 이월한다.
// 쓰러진 영웅은 자기 칸에서 체력을 모두 회복해 복귀한다 [Claude 시험값]. 생존자도 전부 회복.
export function nextStage(s) {
  if (s.phase !== 'door') return false;
  s.stage++;
  s.phase = 'prep';
  s.bought = { normal: 0, premium: 0 };
  s.rewarded = false;
  s.clock = 0;
  s.enemies = [];
  s.pending = [];
  s.chosenDoor = null;
  s.doors = [];
  s.lastResult = null;
  s.log.stageStartGold = s.gold;
  s.log.stageDeploys = 0;
  s.deals = 0;
  s.swapsLeft = HAND.swaps;
  s.hand = null;
  for (const u of s.allies) {
    u.alive = true; u.hp = u.maxHp; u.diedAt = null; u.action = 'idle';
    place(u, u.home);
  }
  buildWaves(s);
  return true;
}

// 다시 시험: 패배 후 새 원정 (시작 골드부터). seed를 주면 같은 팩·적 순서로 다시.
export function restart(s, seed) {
  if (s.phase !== 'defeat' && s.phase !== 'door') return s;
  return createBattle({ seed: seed ?? Math.floor(s.rng() * 2 ** 31), scenario: s.scenario, test: s.test });
}
