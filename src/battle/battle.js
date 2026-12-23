// task-4 카드팩과 직업 제작 7초 전투 시제품의 판정 로직.
// 화면·타이머와 분리된 순수 상태 기계다. 시간은 호출자가 advance(dtMs)로 넣는다.
// 준비 턴: 카드팩 구매·개봉 → 사람+무기로 직업 제작 → 배치·장착·판매 → 보관 한도 검사 → 전투
//          전장 영웅 융합·흡수 (docs/specs/task-4.md)
import { createRng } from '../core/rng.js';
import {
  SEGMENT_MS, MAX_STEP_MS, VICTORY_GOLD, START_GOLD, ADVANCE_MS, FIELD_LIMIT,
  ATTACK_IMPACT_MS, HEROES, ENEMY_TYPES, ENEMY_WAVE, DOORS, SCENARIOS,
  STORAGE_SIZE, SELL_PRICE, PACKS, WEAPONS, TRAITS, GEARS,
  SKILLS, SKILL_MAX_LEVEL, COMMON_SLOTS, MUTATION_CHANCE, INHERIT_CHANCE, ABSORB_GAIN, FUSIONS,
} from './config.js';

// phase: prep(준비, 시간 정지) → battle(자동전투) → prep … → advance(승리 후 전진) → doors(문 선택) → door(선택 결과)
//        또는 defeat(패배)
// test: 시험 도구. mutation/inherit = 'random' | 'on' | 'off', premium = 상위팩 판매 여부
export function createBattle({ seed = 1, gold = START_GOLD, segmentMs = SEGMENT_MS, scenario = 'basic', test } = {}) {
  const sc = SCENARIOS[scenario] ? scenario : 'basic';
  const s = {
    segmentMs,
    seed,
    scenario: sc,
    test: { mutation: 'random', inherit: 'random', premium: false, ...test },
    rng: createRng(seed),
    packRng: createRng((seed ^ 0x9e3779b9) >>> 0), // 팩 전용 난수: 융합·흡수·전투 선택과 무관하게 같은 시드면 같은 팩 순서
    phase: 'prep',
    turn: 1,
    clock: 0, // 누적 전투 시간(ms). 준비 중에는 흐르지 않는다.
    segmentStart: 0,
    gold,
    rewarded: false,
    storage: [], // 보관함 (최대 STORAGE_SIZE)
    waiting: [], // 보관함 밖 대기 카드 (= 미배치 카드)
    stats: { packs: 0, opened: 0, crafted: 0, deployed: 0, sold: 0, equipped: 0, fused: 0, absorbed: 0 },
    allies: [],
    enemies: [],
    pending: [], // 공격 효과 시점(320ms)에 처리할 피해·회복
    advanceMs: 0, // 승리 후 이동 경과 시간 (전투 시간과 별도)
    doors: [],
    chosenDoor: null,
    picks: [], // 준비 중 터치로 고른 아군 id (최대 2)
    selection: null, // { a, b, turn } 융합/흡수/취소 선택창
    pendingInherit: null, // { unitId, skill, turn } 칸이 가득 차 교체·포기를 고르는 중
    lastResult: null, // 마지막 융합·흡수·제작 등의 결과 (화면 표시용)
    lastPack: null, // 마지막 개봉 카드 id 목록
    nextId: 1,
  };
  for (const a of SCENARIOS[sc].allies) {
    const u = addHero(s, a.card, a.trait);
    if (a.skills) u.skills = a.skills.map(([id, level]) => ({ id, level }));
    if (a.gear) { u.gear = a.gear; refresh(u); }
  }
  for (const c of SCENARIOS[sc].storage) s.storage.push({ id: s.nextId++, ...c });
  ENEMY_WAVE.forEach((type) => addEnemy(s, type));
  return s;
}

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
export const living = (units) => units.filter((u) => u.alive);
export const skillLevel = (u, id) => u.skills.find((k) => k.id === id)?.level ?? 0;

function makeUnit(s, side, base, extra) {
  const index = side === 'ally' ? s.allies.length : s.enemies.length;
  return {
    id: s.nextId++, side, ...extra,
    baseHp: base.hp, maxHp: base.hp, hp: base.hp, atk: base.atk, heal: base.heal ?? 0,
    intervalMs: base.intervalMs, role: base.role ?? 'melee',
    alive: true, consumed: false, diedAt: null,
    nextActionAt: s.clock + 300 + index * 140,
    action: 'idle', actionStartMs: s.clock,
  };
}

// 특성·장비를 반영해 최대 체력을 다시 계산한다. 체력 비율은 유지한다.
function refresh(u) {
  const ratio = u.maxHp ? u.hp / u.maxHp : 1;
  const t = TRAITS[u.trait] ?? {};
  const g = GEARS[u.gear] ?? {};
  u.maxHp = Math.round((u.baseHp + (t.hp ?? 0) + (g.hp ?? 0)) * (1 + (t.hpPct ?? 0)));
  u.hp = Math.max(1, Math.round(u.maxHp * ratio));
}

// 직업 카드 한 장 → 전장 영웅 한 명
function addHero(s, card, trait) {
  const h = HEROES[card];
  const unit = makeUnit(s, 'ally', h, {
    card, star: 1, hero: h.hero, name: h.name, unique: h.unique, pool: h.pool, trait, gear: null,
    kind: 'normal', slots: COMMON_SLOTS.normal,
    skills: [{ id: pick(s.rng, h.pool), level: 1 }], // 일반 영웅 1/2
  });
  refresh(unit);
  s.allies.push(unit);
  return unit;
}

function addEnemy(s, type) {
  const e = ENEMY_TYPES[type];
  const unit = makeUnit(s, 'enemy', e, { type, name: e.name, skills: [] });
  s.enemies.push(unit);
  return unit;
}

// 스킬·특성·장비를 반영한 실제 능력치
export function stats(u) {
  const t = TRAITS[u.trait] ?? {};
  const g = GEARS[u.gear] ?? {};
  const speed = (t.speed ?? 0) + (g.speed ?? 0) + 0.08 * skillLevel(u, 'haste');
  return {
    atk: u.atk + 2 * skillLevel(u, 'strike') + (t.atk ?? 0) + (g.atk ?? 0),
    heal: u.heal ? u.heal + 4 * skillLevel(u, 'bless') + (t.heal ?? 0) : 0,
    intervalMs: Math.round(u.intervalMs * (1 - speed)),
    guard: skillLevel(u, 'guard'),
    regen: 2 * skillLevel(u, 'regen'),
    crit: 0.1 * skillLevel(u, 'focus'),
  };
}

export function findUnit(s, id) {
  return s.allies.find((u) => u.id === id) ?? s.enemies.find((u) => u.id === id);
}

const isPrep = (s) => s.phase === 'prep';
const busy = (s) => !!(s.selection || s.pendingInherit);

// ── 카드 이름 ──
export function cardLabel(c) {
  if (c.kind === 'person') return `${TRAITS[c.trait].name}한 사람`;
  if (c.kind === 'weapon') return WEAPONS[c.weapon].name;
  if (c.kind === 'gear') return GEARS[c.gear].name;
  return `${HEROES[c.card].name} 카드`;
}

// ── 보관함 ──
export const findCard = (s, id) => s.storage.find((c) => c.id === id) ?? s.waiting.find((c) => c.id === id) ?? null;

function removeCard(s, id) {
  for (const list of [s.storage, s.waiting]) {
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
  if (s.storage.length < STORAGE_SIZE) s.storage.push(card);
  else s.waiting.push(card);
}

// 보관함이 가득 차고 대기 카드가 남아 있으면 전투 진입 잠금. 정리해야 할 장수를 돌려준다.
export function cardsToClear(s) {
  return s.storage.length >= STORAGE_SIZE ? s.waiting.length : 0;
}

// ── 카드팩 ──
export function canBuy(s, type = 'normal') {
  const p = PACKS[type];
  if (!p || (p.test && !s.test.premium)) return false;
  return isPrep(s) && !busy(s) && s.waiting.length === 0 && s.gold >= p.price;
}

function weighted(rng, table) {
  const total = Object.values(table).reduce((a, b) => a + b, 0);
  let r = rng() * total;
  for (const [k, w] of Object.entries(table)) { r -= w; if (r < 0) return k; }
  return Object.keys(table).at(-1);
}

function drawPackCard(s, pack) {
  const r = s.packRng;
  const kind = weighted(r, pack.kinds);
  const id = s.nextId++;
  if (kind === 'person') {
    const good = r() < pack.goodTrait;
    const list = Object.keys(TRAITS).filter((k) => TRAITS[k].good === good);
    return { id, kind, trait: pick(r, list) };
  }
  if (kind === 'weapon') return { id, kind, weapon: pick(r, Object.keys(WEAPONS)) };
  return { id, kind, gear: pick(r, Object.keys(GEARS)) };
}

// 한 번의 구매 = 한 번 차감 + 한 번 개봉. 실패하면 골드와 카드 모두 그대로.
export function buyPack(s, type = 'normal') {
  if (!canBuy(s, type)) return null;
  const pack = PACKS[type];
  s.gold -= pack.price;
  const cards = Array.from({ length: pack.size }, () => drawPackCard(s, pack));
  for (const c of cards) receive(s, c);
  s.stats.packs++;
  s.stats.opened += cards.length;
  s.lastPack = cards.map((c) => c.id);
  s.lastResult = { type: 'pack', pack: pack.name, cards: cards.map(cardLabel) };
  return cards;
}

export function sell(s, cardId) {
  if (!isPrep(s) || busy(s)) return false;
  const c = removeCard(s, cardId);
  if (!c) return false;
  s.gold += SELL_PRICE;
  s.stats.sold++;
  fillStorage(s);
  s.lastResult = { type: 'sell', card: cardLabel(c), gold: SELL_PRICE };
  return true;
}

// 사람 + 무기 → 직업 카드 (특성 유지)
export function craftPreview(s, personId, weaponId) {
  const p = findCard(s, personId), w = findCard(s, weaponId);
  if (!p || !w || p === w || p.kind !== 'person' || w.kind !== 'weapon') return null;
  const card = WEAPONS[w.weapon].card;
  return { card, job: HEROES[card].name, trait: p.trait };
}

export function craft(s, personId, weaponId) {
  if (!isPrep(s) || busy(s)) return null;
  const pv = craftPreview(s, personId, weaponId);
  if (!pv) return null;
  removeCard(s, personId);
  removeCard(s, weaponId);
  const job = { id: s.nextId++, kind: 'job', card: pv.card, trait: pv.trait };
  receive(s, job);
  fillStorage(s);
  s.stats.crafted++;
  s.lastResult = { type: 'craft', card: cardLabel(job), trait: pv.trait };
  return job;
}

export const fieldCount = (s) => living(s.allies).length;

// 직업 카드 배치: 필드 한도를 먼저 검사하고, 가득 차면 카드를 그대로 둔다
export function deploy(s, jobId) {
  if (!isPrep(s) || busy(s)) return null;
  const c = findCard(s, jobId);
  if (!c || c.kind !== 'job') return null;
  if (fieldCount(s) >= FIELD_LIMIT) return null;
  removeCard(s, jobId);
  const u = addHero(s, c.card, c.trait);
  fillStorage(s);
  s.stats.deployed++;
  s.lastResult = { type: 'deploy', name: u.name, trait: u.trait };
  return u;
}

// 장비 착용. 이미 장비가 있으면 이전 장비는 보관함으로 돌아간다(넘치면 대기).
export function equip(s, gearId, heroId) {
  if (!isPrep(s) || busy(s)) return false;
  const g = findCard(s, gearId);
  const u = s.allies.find((x) => x.id === heroId);
  if (!g || g.kind !== 'gear' || !u?.alive) return false;
  removeCard(s, gearId);
  const old = u.gear;
  u.gear = g.gear;
  refresh(u);
  if (old) receive(s, { id: s.nextId++, kind: 'gear', gear: old });
  fillStorage(s);
  s.stats.equipped++;
  s.lastResult = { type: 'equip', name: u.name, gear: g.gear, returned: old };
  return true;
}

// ── 융합·흡수 ──
function validPair(s, aId, bId) {
  if (aId === bId) return null;
  const a = s.allies.find((u) => u.id === aId);
  const b = s.allies.find((u) => u.id === bId);
  if (!a?.alive || !b?.alive) return null;
  return { a, b };
}

// 전장에서 아군을 터치. 두 번째 아군을 고르면 선택창이 열린다. 같은 영웅을 다시 누르면 선택 해제.
export function pickAlly(s, id) {
  if (!isPrep(s) || busy(s)) return false;
  const u = s.allies.find((x) => x.id === id);
  if (!u?.alive) return false;
  if (s.picks[0] === id) { s.picks = []; return true; }
  s.picks.push(id);
  if (s.picks.length === 2) {
    s.selection = { a: s.picks[0], b: s.picks[1], turn: s.turn };
    s.picks = [];
  }
  return true;
}

export function cancelSelection(s) {
  if (!s.selection) return false;
  s.selection = null;
  return true;
}

export function fusionCheck(a, b) {
  if (a.kind !== 'normal' || b.kind !== 'normal') return { ok: false, reason: '융합 영웅은 다시 융합할 수 없습니다' };
  if (a.card === b.card) return { ok: false, reason: '같은 직업끼리는 융합할 수 없습니다 (같은 영웅 3명 합성은 별도 규칙)' };
  return { ok: true, key: [a.card, b.card].sort().join('') };
}

function inheritCandidates(kept, material) {
  return material.skills.map((k) => k.id).filter((id) => skillLevel(kept, id) < SKILL_MAX_LEVEL);
}

// 선택창 미리보기. 융합 결과는 항상 ?? (실행 후 공개). 남을 특성과 돌려받을 장비를 함께 보여 준다.
export function selectionPreview(s) {
  const sel = s.selection;
  if (!sel) return null;
  const pair = validPair(s, sel.a, sel.b);
  if (!pair) return null;
  const { a, b } = pair;
  const f = fusionCheck(a, b);
  const cands = inheritCandidates(a, b).map((id) => {
    const has = skillLevel(a, id);
    const effect = has ? `${SKILLS[id].name} Lv${has}→${has + 1}`
      : a.skills.length < a.slots ? `${SKILLS[id].name} Lv1 빈칸에 추가` : `${SKILLS[id].name} — 칸이 가득 차 교체 또는 포기`;
    return { id, effect };
  });
  const overflow = b.gear && s.storage.length >= STORAGE_SIZE;
  return {
    a, b,
    keepTrait: a.trait,
    keepGear: a.gear,
    returnGear: b.gear,
    returnOverflow: !!overflow,
    fusion: f.ok ? { possible: true, result: '??' } : { possible: false, reason: f.reason },
    absorb: {
      kept: a, material: b, gain: { ...ABSORB_GAIN },
      chance: INHERIT_CHANCE, candidates: cands,
      note: cands.length ? `후보 중 1개를 무작위로 골라 ${INHERIT_CHANCE * 100}% 확률로 계승` : '계승할 스킬 후보 없음 — 능력치만 오릅니다',
    },
  };
}

function roll(s, mode, chance) {
  if (mode === 'on') return true;
  if (mode === 'off') return false;
  return s.rng() < chance;
}

function currentSelection(s) {
  if (!isPrep(s) || s.pendingInherit || !s.selection || s.selection.turn !== s.turn) return null;
  return validPair(s, s.selection.a, s.selection.b);
}

function consume(s, u) {
  u.alive = false;
  u.consumed = true;
  // 예약된 공격·회복 중 이 영웅이 주거나 받는 것은 버린다
  s.pending = s.pending.filter((p) => p.source !== u.id && p.target !== u.id);
  // 장비는 보관함으로 돌려준다 (넘치면 대기 → 보관 한도 재검사)
  if (u.gear) {
    receive(s, { id: s.nextId++, kind: 'gear', gear: u.gear });
    u.gear = null;
  }
}

export function fuse(s) {
  const pair = currentSelection(s);
  if (!pair) return false;
  const { a, b } = pair;
  const f = fusionCheck(a, b);
  if (!f.ok) return false;
  const def = FUSIONS[f.key];
  const mutant = roll(s, s.test.mutation, MUTATION_CHANCE);
  const union = [...new Set([...a.skills, ...b.skills].map((k) => k.id))];
  const first = pick(s.rng, union);
  const second = pick(s.rng, def.pool.filter((id) => id !== first));
  const ratio = (a.hp / a.maxHp + b.hp / b.maxHp) / 2; // 체력 비율 유지 (두 재료 평균)
  const trait = a.trait, gear = a.gear; // 첫 영웅의 특성과 장비 유지
  a.gear = null;
  consume(s, a);
  consume(s, b); // 둘째의 장비는 반환
  const u = makeUnit(s, 'ally', def, {
    card: f.key, star: 1, hero: def.sprite, name: def.name, unique: def.unique, pool: def.pool,
    trait, gear, kind: mutant ? 'mutant' : 'fused', slots: mutant ? COMMON_SLOTS.mutant : COMMON_SLOTS.fused,
    color: def.color, from: [a.name, b.name],
    skills: [{ id: first, level: 1 }, { id: second, level: 1 }],
  });
  u.maxHp = 0; // refresh가 새로 계산
  refresh(u);
  u.hp = Math.max(1, Math.round(u.maxHp * ratio));
  u.nextActionAt = s.clock + 300;
  s.allies.splice(s.allies.indexOf(a), 0, u);
  s.selection = null;
  s.stats.fused++;
  s.lastResult = { type: 'fuse', unitId: u.id, name: u.name, mutant, from: u.from };
  return true;
}

export function absorb(s) {
  const pair = currentSelection(s);
  if (!pair) return false;
  const { a: kept, b: material } = pair;
  kept.atk += ABSORB_GAIN.atk;
  kept.baseHp += ABSORB_GAIN.maxHp;
  refresh(kept); // 체력 비율 유지
  const cands = inheritCandidates(kept, material);
  consume(s, material);
  s.selection = null;
  s.stats.absorbed++;
  const result = { type: 'absorb', unitId: kept.id, name: kept.name, material: material.name, gain: { ...ABSORB_GAIN }, skill: null, success: null, outcome: 'none' };
  if (cands.length) {
    result.skill = pick(s.rng, cands);
    result.success = roll(s, s.test.inherit, INHERIT_CHANCE);
    if (result.success) {
      const has = kept.skills.find((k) => k.id === result.skill);
      if (has) { has.level++; result.outcome = 'levelUp'; result.level = has.level; }
      else if (kept.skills.length < kept.slots) { kept.skills.push({ id: result.skill, level: 1 }); result.outcome = 'added'; }
      else { s.pendingInherit = { unitId: kept.id, skill: result.skill, turn: s.turn }; result.outcome = 'choose'; }
    } else result.outcome = 'failed';
  }
  s.lastResult = result;
  return true;
}

// 칸이 가득 찬 상태에서 계승 성공: 교체할 칸 번호 또는 null(포기)
export function resolveInherit(s, replaceIndex) {
  const p = s.pendingInherit;
  if (!p || !isPrep(s) || p.turn !== s.turn) return false;
  const u = s.allies.find((x) => x.id === p.unitId);
  if (!u?.alive) { s.pendingInherit = null; return false; }
  if (replaceIndex === null) {
    s.lastResult = { ...s.lastResult, outcome: 'gaveUp' };
  } else {
    if (!Number.isInteger(replaceIndex) || !u.skills[replaceIndex]) return false;
    const old = u.skills[replaceIndex].id;
    u.skills[replaceIndex] = { id: p.skill, level: 1 };
    s.lastResult = { ...s.lastResult, outcome: 'replaced', replaced: old };
  }
  s.pendingInherit = null;
  return true;
}

// ── 전투 ──
export function canStart(s) {
  return isPrep(s) && !busy(s) && cardsToClear(s) === 0;
}

// 전투 버튼: 정리가 끝났는지 검사하고 전투만 진행한다. 영웅은 준비 중 배치로 이미 전장에 있다.
export function startBattle(s) {
  if (!canStart(s)) return false;
  s.picks = [];
  s.lastResult = null;
  s.lastPack = null;
  s.phase = 'battle';
  s.segmentStart = s.clock;
  return true;
}

export function segmentRemaining(s) {
  if (s.phase !== 'battle') return s.segmentMs;
  return s.segmentMs - (s.clock - s.segmentStart);
}

export function advance(s, dtMs) {
  const dt = Math.min(Math.max(0, Number(dtMs) || 0), MAX_STEP_MS);
  if (s.phase === 'battle') stepBattle(s, dt);
  else if (s.phase === 'advance') {
    s.advanceMs = Math.min(ADVANCE_MS, s.advanceMs + dt);
    if (s.advanceMs >= ADVANCE_MS) s.phase = 'doors';
  }
  return s;
}

function stepBattle(s, dt) {
  const segmentEnd = s.segmentStart + s.segmentMs;
  const target = Math.min(s.clock + dt, segmentEnd);
  for (;;) {
    const ev = nextEvent(s, target);
    if (!ev) break;
    s.clock = ev.at;
    if (ev.kind === 'impact') resolveImpact(s, ev.item);
    else beginAction(s, ev.item);
    if (checkEnd(s)) return;
  }
  s.clock = target;
  if (s.clock >= segmentEnd) endSegment(s);
}

function nextEvent(s, limit) {
  let best = null;
  for (const p of s.pending) {
    if (p.at <= limit && (!best || p.at < best.at)) best = { at: p.at, kind: 'impact', item: p };
  }
  for (const u of [...s.allies, ...s.enemies]) {
    if (u.alive && u.nextActionAt <= limit && (!best || u.nextActionAt < best.at)) {
      best = { at: u.nextActionAt, kind: 'action', item: u };
    }
  }
  return best;
}

function beginAction(s, u) {
  const st = stats(u);
  u.nextActionAt = s.clock + st.intervalMs;
  if (st.regen) u.hp = Math.min(u.maxHp, u.hp + st.regen);
  const foes = living(u.side === 'ally' ? s.enemies : s.allies);
  if (!foes.length) return;
  let target;
  let kind = 'damage';
  let amount = st.atk;
  // 사제는 다친 아군이 있으면 회복. 성기사류(paladin)는 체력 60% 미만 아군이 있을 때만 회복하고 아니면 공격.
  if (u.role === 'healer' || u.role === 'paladin') {
    const limit = u.role === 'healer' ? 1 : 0.6;
    const hurt = living(s.allies).filter((a) => a.hp < a.maxHp * limit).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) { target = hurt; kind = 'heal'; amount = st.heal; }
  }
  if (!target) {
    target = u.role === 'assassin' ? [...foes].sort((a, b) => a.hp - b.hp)[0] : foes[0];
    if (st.crit && s.rng() < st.crit) amount *= 2;
  }
  u.action = 'attack';
  u.actionStartMs = s.clock;
  s.pending.push({ at: s.clock + ATTACK_IMPACT_MS, source: u.id, target: target.id, kind, amount });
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
  if (tgt.action !== 'attack' || s.clock - tgt.actionStartMs >= ATTACK_IMPACT_MS) {
    tgt.action = 'hit';
    tgt.actionStartMs = s.clock;
  }
  if (tgt.hp <= 0) {
    tgt.alive = false;
    tgt.diedAt = s.clock;
  }
}

function checkEnd(s) {
  if (!living(s.enemies).length) {
    victory(s);
    return true;
  }
  if (!living(s.allies).length) {
    s.phase = 'defeat';
    s.pending = [];
    return true;
  }
  return false;
}

function victory(s) {
  s.phase = 'advance';
  s.pending = [];
  if (!s.rewarded) {
    s.rewarded = true;
    s.gold += VICTORY_GOLD;
  }
  s.advanceMs = 0;
  s.doors = DOORS.map((d) => ({ ...d }));
}

// 7초 정지: 턴만 넘어간다. 카드·골드는 그대로이며 무료로 지급하지 않는다.
function endSegment(s) {
  s.phase = 'prep';
  s.turn++;
}

export function chooseDoor(s, index) {
  if (s.phase !== 'doors' || !s.doors[index]) return false;
  s.chosenDoor = s.doors[index];
  s.phase = 'door';
  return true;
}

// 다시 시험: 패배 또는 문 선택 후 새 전투 (시작 골드부터). sameSeed면 같은 팩 순서로 다시.
export function restart(s, seed) {
  if (s.phase !== 'defeat' && s.phase !== 'door') return s;
  return createBattle({ seed: seed ?? Math.floor(s.rng() * 2 ** 31), segmentMs: s.segmentMs, scenario: s.scenario, test: s.test });
}
