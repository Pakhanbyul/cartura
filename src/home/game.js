// 2차 시제품: 숲가의 라쿤 — 순수 상태 기계.
// 하루: 아침 6시 → 일(시간·스태미너 소모) → 저녁 8시 저녁 식사(먹이기·길들이기) → 밤(추위·습격) → 새벽 → 다음 날
import { createRng, weightedPick } from '../core/rng.js';
import {
  DAYS, DAY_START, DAY_END, STAMINA, STAMINA_HUNGRY, STARVE_DEATH, STARVE_MULT, ITEMS, START_ITEMS, DISHES, JOBS,
  FISH, FORAGE, HUNT, FARM, FARM_LOAD, CHOP, FIRE, DEN, FENCE_MAX, FENCE_REPAIR, TILES, START_TILES, PLAYER, ANIMALS,
  START_ANIMALS, WILDS, isCold, COLD_HURT, MONSTERS, nightWave, NIGHT_LIMIT_MS, SPAWN_GAP_MS, TICK_MS, MAX_STEP_MS,
  TILE_W, LANE,
} from './config.js';

export function createGame({ seed = 1 } = {}) {
  const g = {
    seed,
    rng: createRng(seed),
    day: 1,
    hour: DAY_START,
    phase: 'day', // day | dinner | night | dawn | over | won
    stamina: STAMINA,
    inv: { ...START_ITEMS },
    dishes: Object.fromEntries(Object.keys(DISHES).map((k) => [k, 0])),
    tiles: Array.from({ length: TILES }, (_, i) => makeTile(START_TILES[i] ?? 'tree', i)),
    fuel: 0,
    fence: 60,
    members: [],
    wilds: [], // 지금 찾아와 있는 야생 동물
    met: new Set(), // 이미 찾아온 야생 동물 이름
    plan: {}, // 저녁: id → 먹일 것 (재료 키 또는 'dish:키')
    monsters: [],
    spawns: [],
    clock: 0,
    acc: 0,
    log: [],
    night: null,
    lost: [],
    nextId: 1,
    last: null, // 마지막 일 결과 (연출용)
  };
  g.members.push(makeMember(g, 'player', PLAYER.name, PLAYER));
  for (const [type, name] of START_ANIMALS) g.members.push(makeMember(g, type, name, ANIMALS[type]));
  morning(g);
  return g;
}

function makeTile(kind, i) {
  return { i, kind, state: 'empty', water: 0, wateredToday: false };
}

function makeMember(g, type, name, base) {
  return {
    id: type === 'player' ? 'player' : `a${g.nextId++}`,
    type, name, kind: base.kind, isPlayer: type === 'player', base,
    hungry: 0, hp: base.hp, alive: true, buff: {}, chilled: false,
    x: 0, y: 0, down: false, cooldown: 0, attackAt: -1e9, left: false,
  };
}

const say = (g, t) => g.log.push(t);
export const player = (g) => g.members.find((m) => m.isPlayer);
export const alive = (g) => g.members.filter((m) => m.alive);
export const animals = (g) => g.members.filter((m) => !m.isPlayer && m.alive);
export const frontier = (g) => g.tiles.findIndex((t) => t.kind === 'tree');
export const cleared = (g) => { const f = frontier(g); return f < 0 ? TILES : f; };
export const fields = (g) => g.tiles.filter((t) => t.kind === 'field');
export const dens = (g) => g.tiles.filter((t) => t.kind === 'den').length;
export const hasFire = (g) => g.tiles.some((t) => t.kind === 'fire');
export const foodCount = (g) => Object.keys(ITEMS).filter((k) => ITEMS[k].food).reduce((n, k) => n + g.inv[k], 0)
  + Object.values(g.dishes).reduce((n, v) => n + v, 0);
export const fenceX = (g) => cleared(g) * TILE_W;

export function mult(m) {
  const t = STARVE_MULT[m.isPlayer ? 'player' : 'animal'];
  return t[Math.min(m.hungry, t.length - 1)];
}
export const maxHp = (m) => Math.round(m.base.hp * mult(m) * (1 + (m.buff.hp ?? 0)));
export const atk = (m) => Math.max(1, Math.round(m.base.atk * mult(m) * (1 + (m.buff.atk ?? 0)) * (m.chilled ? 0.7 : 1)));
export const atRisk = (m) => m.hungry + 1 >= STARVE_DEATH[m.isPlayer ? 'player' : 'animal'];

function morning(g) {
  g.hour = DAY_START;
  const p = player(g);
  g.stamina = Math.min(STAMINA + 30, STAMINA_HUNGRY[Math.min(p.hungry, 2)] + (p.buff.stamina ?? 0));
  g.tiles.forEach((t) => { t.wateredToday = false; });
  // 야생 동물: 머무를 날이 지나면 떠난다
  for (const w of g.wilds) w.daysLeft--;
  for (const w of g.wilds.filter((x) => x.daysLeft <= 0)) say(g, `${w.name}(${ANIMALS[w.type].kind})가 숲으로 떠났다.`);
  g.wilds = g.wilds.filter((w) => w.daysLeft > 0);
  checkWilds(g);
}

function checkWilds(g) {
  for (const def of WILDS) {
    if (g.met.has(def.name)) continue;
    const ok = def.appear.day ? g.day >= def.appear.day : cleared(g) >= def.appear.frontier;
    if (!ok) continue;
    g.met.add(def.name);
    g.wilds.push({ ...def, id: `w${g.nextId++}`, progress: 0, daysLeft: def.stay, fedToday: false });
    say(g, def.hint);
  }
}

// ── 일 ──
export const jobCost = (g, job) => {
  const j = JOBS[job];
  if (job !== 'farm') return j;
  const n = fields(g).length;
  return { ...j, stamina: j.stamina + FARM_LOAD.stamina * n, hours: j.hours + (n >= FARM_LOAD.extraHourFrom ? 1 : 0) };
};

export function canDo(g, job, arg) {
  const j = JOBS[job] && jobCost(g, job);
  if (!j || g.phase !== 'day') return '지금은 할 수 없다';
  if (g.hour + j.hours > DAY_END) return '해가 저문다';
  if (j.stamina > 0 && g.stamina < j.stamina) return '너무 지쳤다';
  if (j.wood && g.inv.wood < j.wood) return `목재가 ${j.wood}개 필요하다`;
  if (job === 'chop' && frontier(g) < 0) return '더 벨 나무가 없다';
  if (job === 'till' && !emptyTile(g)) return '빈 땅이 없다 (나무를 베자)';
  if (job === 'fire' && (hasFire(g) || !emptyTile(g))) return hasFire(g) ? '모닥불은 하나면 된다' : '빈 땅이 없다';
  if (job === 'fuel' && !hasFire(g)) return '모닥불이 없다';
  if (job === 'den' && !emptyTile(g)) return '빈 땅이 없다 (나무를 베자)';
  if (job === 'fence' && g.fence >= FENCE_MAX) return '울타리가 멀쩡하다';
  if (job === 'farm' && !fields(g).length) return '밭이 없다';
  if (job === 'cook') {
    const d = DISHES[arg];
    if (!d) return '무엇을 만들지 고르자';
    for (const [k, n] of Object.entries(d.need)) if (g.inv[k] < n) return `${ITEMS[k].name}이(가) 모자라다`;
  }
  if (job === 'rest' && g.stamina >= STAMINA) return '힘이 넘친다';
  return null;
}

const emptyTile = (g) => g.tiles.find((t) => t.kind === 'empty' && t.i > 0);

export function work(g, job, arg) {
  if (canDo(g, job, arg)) return null;
  const j = jobCost(g, job);
  g.hour += j.hours;
  g.stamina = Math.max(0, Math.min(STAMINA + 30, g.stamina - j.stamina));
  if (j.wood) g.inv.wood -= j.wood;
  const r = { job, at: 0, got: {} };
  const add = (k, n) => { if (n > 0) { g.inv[k] += n; r.got[k] = (r.got[k] ?? 0) + n; } };
  const rng = g.rng;
  if (job === 'fish') {
    const id = weightedPick(FISH.map(([id, weight]) => ({ id, weight })), rng);
    add('fish', FISH.find((f) => f[0] === id)[2]);
    say(g, r.got.fish ? `낚시: 생선 ${r.got.fish}마리` : '낚시: 입질이 없었다.');
    r.at = -1; // 연못
  } else if (job === 'forage') {
    add('berry', FORAGE.berry[0] + Math.floor(rng() * (FORAGE.berry[1] - FORAGE.berry[0] + 1)));
    if (rng() < FORAGE.mushroomChance) add('mushroom', 1);
    say(g, `채집: ${Object.entries(r.got).map(([k, n]) => `${ITEMS[k].name} ${n}`).join(', ')}`);
    r.at = frontier(g);
  } else if (job === 'farm') {
    let h = 0, w = 0, p = 0;
    for (const t of fields(g)) {
      if (t.state === 'ripe' && !t.wateredToday) { t.state = 'empty'; t.water = 0; h++; add('veg', FARM.yield); add('seeds', FARM.seeds); }
      else if (t.state === 'growing' && !t.wateredToday) { t.water++; t.wateredToday = true; w++; if (t.water >= FARM.waterings) t.state = 'ripe'; }
    }
    for (const t of fields(g)) if (t.state === 'empty' && !t.wateredToday && g.inv.seeds > 0) { g.inv.seeds--; t.state = 'growing'; t.water = 1; t.wateredToday = true; p++; }
    say(g, `밭일: ${[h && `${h}칸 수확`, w && `${w}칸 물주기`, p && `${p}칸 심기`].filter(Boolean).join(', ') || '할 일이 없었다'}`);
    r.at = fields(g)[0]?.i ?? 1;
  } else if (job === 'hunt') {
    if (rng() < HUNT.success) { add('meat', HUNT.meat); say(g, `사냥: 고기 ${HUNT.meat}개`); }
    else { const p = player(g); p.hp = Math.max(1, p.hp - HUNT.hurt); say(g, '사냥: 놓쳤다. 덤불에 긁혔다.'); r.hurt = true; }
    r.at = frontier(g) + 1;
  } else if (job === 'chop') {
    const t = g.tiles[frontier(g)];
    t.kind = 'empty';
    add('wood', CHOP.wood);
    if (t.i >= CHOP.honeyFrom) add('honey', 1);
    say(g, `벌목: 목재 ${CHOP.wood}${r.got.honey ? ', 꿀 1 (깊은 숲)' : ''} · 땅이 ${cleared(g)}칸이 되었다`);
    r.at = t.i;
    checkWilds(g);
  } else if (job === 'till') {
    const t = emptyTile(g); t.kind = 'field'; t.state = 'empty'; say(g, '밭을 한 칸 일궜다.'); r.at = t.i;
  } else if (job === 'fire') {
    const t = emptyTile(g); t.kind = 'fire'; g.fuel += 2; say(g, '모닥불을 피웠다.'); r.at = t.i;
  } else if (job === 'fuel') {
    g.fuel += FIRE.perFuel; say(g, `장작을 넣었다 (연료 ${g.fuel})`); r.at = g.tiles.find((t) => t.kind === 'fire').i;
  } else if (job === 'den') {
    const t = emptyTile(g); t.kind = 'den'; say(g, `동물 집을 지었다 (추위에 약한 식구 ${DEN.slots}마리)`); r.at = t.i;
  } else if (job === 'fence') {
    g.fence = Math.min(FENCE_MAX, g.fence + FENCE_REPAIR); say(g, `울타리 수리 (${g.fence})`); r.at = cleared(g) - 0.2;
  } else if (job === 'cook') {
    const d = DISHES[arg];
    for (const [k, n] of Object.entries(d.need)) g.inv[k] -= n;
    g.dishes[arg]++;
    r.dish = arg;
    say(g, `요리: ${d.name}`);
    r.at = 0.5;
  } else if (job === 'rest') {
    say(g, '잠깐 쉬었다.');
    r.at = 0.3;
  }
  g.last = { ...r, n: (g.last?.n ?? 0) + 1 };
  if (g.hour >= DAY_END) endDay(g);
  return r;
}

// 해가 지면(또는 그만두면) 저녁
export function endDay(g) {
  if (g.phase !== 'day') return false;
  g.phase = 'dinner';
  g.hour = DAY_END;
  g.plan = {};
  autoPlan(g);
  return true;
}

// ── 저녁: 먹이기 ──
// 먹일 수 있는 것: 재료(1인분) 또는 요리(한 끼를 다 채우고 효과를 준다). 곰은 재료 2인분.
export const portions = (m) => m.base?.portions ?? ANIMALS[m.type]?.portions ?? 1;

export function options(g) {
  const out = [];
  for (const [k, d] of Object.entries(DISHES)) if (g.dishes[k] - used(g, `dish:${k}`) > 0) out.push(`dish:${k}`);
  for (const k of Object.keys(ITEMS)) if (ITEMS[k].food && g.inv[k] - used(g, k) > 0) out.push(k);
  return out;
}

function cost(g, id, choice) {
  if (!choice) return 0;
  if (choice.startsWith('dish:')) return 1;
  const m = g.members.find((x) => x.id === id);
  return m ? portions(m) : 1;
}
function used(g, choice) {
  let n = 0;
  for (const [id, c] of Object.entries(g.plan)) if (c === choice) n += cost(g, id, c);
  return n;
}
const have = (g, choice) => (choice.startsWith('dish:') ? g.dishes[choice.slice(5)] : g.inv[choice]);

export function setPlan(g, id, choice) {
  if (g.phase !== 'dinner') return false;
  const target = g.members.find((m) => m.id === id && m.alive) || g.wilds.find((w) => w.id === id);
  if (!target) return false;
  const prev = g.plan[id];
  delete g.plan[id];
  if (choice) {
    const need = target.isPlayer !== undefined && target.base ? portions(target) : 1;
    const n = choice.startsWith('dish:') ? 1 : need;
    if (have(g, choice) - used(g, choice) < n) { if (prev) g.plan[id] = prev; return false; }
    g.plan[id] = choice;
  }
  return true;
}

// 기본값: 굶으면 위험한 식구부터 가진 재료로 (요리는 아껴 둔다)
function autoPlan(g) {
  const order = [...alive(g)].sort((a, b) => Number(atRisk(b)) - Number(atRisk(a)) || Number(b.isPlayer) - Number(a.isPlayer));
  for (const m of order) {
    const raw = Object.keys(ITEMS).filter((k) => ITEMS[k].food).sort((a, b) => g.inv[b] - g.inv[a]);
    for (const k of raw) if (setPlan(g, m.id, k)) break;
  }
}

export function dinnerPreview(g) {
  const out = { dies: [], weak: [], gameOver: false };
  for (const m of alive(g)) {
    if (g.plan[m.id]) continue;
    if (atRisk(m)) { out.dies.push(m.name); if (m.isPlayer) out.gameOver = true; } else out.weak.push(m.name);
  }
  return out;
}

export function confirmDinner(g) {
  if (g.phase !== 'dinner') return false;
  for (const m of alive(g)) m.buff = {};
  for (const m of alive(g)) {
    const c = g.plan[m.id];
    if (c) {
      take(g, c, cost(g, m.id, c));
      m.hungry = 0;
      if (c.startsWith('dish:')) m.buff = { ...DISHES[c.slice(5)].buff };
      m.hp = maxHp(m);
    } else {
      m.hungry++;
      if (m.hungry >= STARVE_DEATH[m.isPlayer ? 'player' : 'animal']) {
        m.alive = false;
        if (m.isPlayer) { g.phase = 'over'; say(g, '사흘을 굶었다. 더는 일어날 수 없었다.'); return true; }
        g.lost.push({ name: m.name, kind: m.kind, day: g.day, cause: '굶주림' });
        say(g, `${m.name}(${m.kind})가 굶주림을 견디지 못했다.`);
      } else {
        m.hp = Math.min(Math.max(1, m.hp), maxHp(m));
      }
    }
  }
  // 야생 동물
  for (const w of [...g.wilds]) {
    const c = g.plan[w.id];
    w.fedToday = !!c;
    if (c) take(g, c, 1);
    const kind = ANIMALS[w.type].kind;
    if (w.how === 'dish') {
      if (c === `dish:${w.dish}`) {
        w.progress++;
        say(g, `${w.name}(${kind})가 ${DISHES[w.dish].name}을 맛있게 먹었다. (${w.progress}/${w.times})`);
        if (w.progress >= w.times) tame(g, w);
      } else if (c) say(g, `${w.name}(${kind})는 먹기만 하고 숲으로 물러났다. 원하는 게 아닌 듯하다.`);
    } else if (w.how === 'rescue') {
      if (!c) { leave(g, w, `${w.name}(${kind})는 기운 없이 숲으로 사라졌다.`); continue; }
      w.progress++;
      say(g, `${w.name}(${kind})에게 먹을 것을 주었다. (${w.progress}/${w.days})`);
    }
  }
  g.plan = {};
  startNight(g);
  return true;
}

function take(g, c, n) {
  if (c.startsWith('dish:')) g.dishes[c.slice(5)] -= 1;
  else g.inv[c] -= n;
}

function tame(g, w) {
  const m = makeMember(g, w.type, w.name, ANIMALS[w.type]);
  g.members.push(m);
  g.wilds = g.wilds.filter((x) => x !== w);
  say(g, `${w.name}(${ANIMALS[w.type].kind})가 식구가 되었다!`);
  g.tamed = (g.tamed ?? 0) + 1;
}
function leave(g, w, text) { g.wilds = g.wilds.filter((x) => x !== w); say(g, text); }

// ── 밤 ──
function startNight(g) {
  g.phase = 'night';
  g.clock = 0; g.acc = 0; g.monsters = [];
  g.night = { killed: 0, stolen: 0, trampled: 0, fenceBroken: false, downs: [], cold: [], frozen: [] };
  const wave = nightWave(g.day, cleared(g));
  const list = [];
  for (const [type, n] of Object.entries(wave)) for (let i = 0; i < n; i++) list.push(type);
  const r = createRng((g.seed * 131 + g.day * 977) >>> 0);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  const fx = fenceX(g);
  g.spawns = list.map((type, i) => ({ type, at: 700 + i * SPAWN_GAP_MS, y: LANE[0] + r() * (LANE[1] - LANE[0]), x: fx + 6 * TILE_W }));
  const team = alive(g);
  team.forEach((m, i) => {
    m.down = m.hp <= 0;
    m.x = fx - 20 - (m.base.range > 40 ? 30 : 0);
    m.y = LANE[0] + ((i + 0.5) / team.length) * (LANE[1] - LANE[0]);
    m.homeY = m.y;
    m.cooldown = 300 + i * 120;
  });
}

export function advance(g, dt) {
  if (g.phase !== 'night') return;
  g.acc += Math.min(Math.max(dt, 0), MAX_STEP_MS);
  while (g.acc >= TICK_MS && g.phase === 'night') { g.acc -= TICK_MS; tick(g, TICK_MS); }
}

const dist = (a, b) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.5);

function tick(g, dt) {
  g.clock += dt;
  while (g.spawns.length && g.spawns[0].at <= g.clock) {
    const sp = g.spawns.shift();
    const b = MONSTERS[sp.type];
    g.monsters.push({ id: g.nextId++, type: sp.type, base: b, hp: b.hp, maxHp: b.hp, x: sp.x, y: sp.y, cooldown: 0, attackAt: -1e9, state: 'come', trampled: false, alive: true });
  }
  const fx = fenceX(g);
  const team = alive(g).filter((m) => !m.down);
  for (const m of team) {
    let t = null, best = Infinity;
    for (const e of g.monsters) if (e.alive && e.state !== 'flee') { const d = dist(m, e); if (d < best) { best = d; t = e; } }
    m.cooldown -= dt;
    if (!t) { m.y += Math.sign(m.homeY - m.y) * Math.min(Math.abs(m.homeY - m.y), m.base.speed * dt / 1000); continue; }
    m.left = t.x < m.x;
    if (best > m.base.range + 0.5) {
      const step = m.base.speed * dt / 1000;
      m.x += ((t.x - m.x) / best) * step;
      m.y += ((t.y - m.y) / best) * step;
    } else if (m.cooldown <= 0) {
      m.cooldown = m.base.intervalMs; m.attackAt = g.clock;
      t.hp -= atk(m);
      if (t.hp <= 0) { t.alive = false; g.night.killed++; }
    }
  }
  for (const e of g.monsters) {
    if (!e.alive) continue;
    const step = e.base.speed * dt / 1000;
    e.cooldown -= dt;
    if (e.state === 'flee') { e.x += step * 1.8; if (e.x > fx + 8 * TILE_W) e.alive = false; continue; }
    let t = null, best = Infinity;
    for (const m of team) { const d = dist(m, e); if (d < best) { best = d; t = m; } }
    if (t && best <= 70) {
      if (best > e.base.range + 0.5) { e.x += ((t.x - e.x) / best) * step; e.y += ((t.y - e.y) / best) * step; }
      else if (e.cooldown <= 0) {
        e.cooldown = e.base.intervalMs; e.attackAt = g.clock;
        t.hp -= e.base.atk;
        if (t.hp <= 0) { t.hp = 0; t.down = true; g.night.downs.push(t.name); }
      }
      continue;
    }
    if (g.fence > 0 && e.x > fx + 4) {
      if (e.x > fx + 6) e.x -= step;
      else if (e.cooldown <= 0) {
        e.cooldown = e.base.intervalMs; e.attackAt = g.clock;
        g.fence = Math.max(0, g.fence - e.base.atk);
        if (!g.fence) g.night.fenceBroken = true;
      }
      continue;
    }
    e.x -= step;
    const tile = g.tiles[Math.floor(e.x / TILE_W)];
    if (!e.trampled && tile && tile.kind === 'field' && tile.state !== 'empty') { tile.state = 'empty'; tile.water = 0; e.trampled = true; g.night.trampled++; }
    if (e.x <= TILE_W * 0.6) {
      const foods = Object.keys(ITEMS).filter((k) => ITEMS[k].food && g.inv[k] > 0);
      if (foods.length) { g.inv[foods[Math.floor(g.rng() * foods.length)]]--; g.night.stolen++; }
      e.state = 'flee';
    }
  }
  for (let i = 0; i < team.length; i++) for (let j = i + 1; j < team.length; j++) {
    const a = team[i], b = team[j], d = Math.abs(a.y - b.y) + Math.abs(a.x - b.x) * 0.5;
    if (d < 10) { const s = a.y < b.y ? -1 : 1; a.y += s * 0.4; b.y -= s * 0.4; }
  }
  for (const m of team) m.y = Math.min(LANE[1], Math.max(LANE[0], m.y));
  if ((!g.monsters.some((e) => e.alive) && !g.spawns.length) || g.clock >= NIGHT_LIMIT_MS) dawn(g);
}

// 새벽: 추위 판정, 다친 식구 일으키기
function dawn(g) {
  g.phase = 'dawn';
  g.monsters = []; g.spawns = [];
  const n = g.night;
  for (const m of alive(g)) if (m.down || m.hp <= 0) { m.hp = 1; m.down = false; }
  // 추위: 추위에 약한 식구(구조 중인 동물 포함)를 따뜻한 곳에 재운다. 동물 집 → 모닥불 곁 순서
  const cold = isCold(g.day);
  const fireOn = hasFire(g) && g.fuel >= FIRE.perNight;
  if (hasFire(g)) g.fuel = Math.max(0, g.fuel - FIRE.perNight);
  let slots = dens(g) * 2 + (fireOn ? FIRE.warmSlots : 0);
  const weak = [...alive(g).filter((m) => ANIMALS[m.type]?.cold && !m.buff.warm), ...g.wilds.filter((w) => w.how === 'rescue')];
  for (const m of weak) {
    if (slots > 0) { slots--; m.chilled = false; continue; }
    if (!cold) continue;
    if (m.how === 'rescue') { leave(g, m, `${m.name}는 추운 밤을 견디지 못하고 사라졌다.`); n.frozen.push(m.name); continue; }
    if (m.chilled) {
      m.alive = false;
      g.lost.push({ name: m.name, kind: m.kind, day: g.day, cause: '추위' });
      n.frozen.push(m.name);
      say(g, `${m.name}(${m.kind})가 추위를 견디지 못했다.`);
    } else {
      m.chilled = true;
      m.hp = Math.max(1, Math.round(m.hp * COLD_HURT));
      n.cold.push(m.name);
    }
  }
  for (const m of alive(g)) if (!weak.includes(m)) m.chilled = false;
  // 구조 동물: 다 돌봤으면 식구로
  for (const w of [...g.wilds]) if (w.how === 'rescue' && w.progress >= w.days) tame(g, w);
  const parts = [`그림자 ${n.killed}마리를 쫓아냈다.`];
  if (n.fenceBroken) parts.push('울타리가 부서졌다.');
  if (n.trampled) parts.push(`밭 ${n.trampled}칸이 짓밟혔다.`);
  if (n.stolen) parts.push(`음식 ${n.stolen}개를 빼앗겼다.`);
  if (n.downs.length) parts.push(`${[...new Set(n.downs)].join(', ')}가 쓰러졌다가 새벽에 일어났다.`);
  if (n.cold.length) parts.push(`${n.cold.join(', ')}가 추위에 떨었다. 오늘 밤도 춥게 자면 위험하다.`);
  if (n.frozen.length) parts.push(`${n.frozen.join(', ')}를 추위에 잃었다.`);
  if (cold && !n.cold.length && !n.frozen.length && weak.length) parts.push('추운 밤이었지만 모두 따뜻하게 잤다.');
  n.summary = parts;
}

export function nextDay(g) {
  if (g.phase !== 'dawn') return false;
  if (g.day >= DAYS) { g.phase = 'won'; return true; }
  g.day++;
  g.phase = 'day';
  g.log = [];
  g.night = null;
  morning(g);
  return true;
}
