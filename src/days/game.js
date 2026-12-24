// 7일 버티기 — 순수 상태 기계. 화면과 분리되어 테스트에서 그대로 돌린다.
// 하루: 아침(야생 동물 등장) → 낮(행동 3번: 밭일·낚시·울타리 수리) → 저녁(음식 나누기) → 밤(자동 방어) → 새벽(결과)
import { createRng, weightedPick } from '../core/rng.js';
import {
  DAYS, ACTIONS, STARVE_DEATH, STARVE_MULT, PLAYER_TIRED_AT, START, FENCE_MAX, REPAIR, FARM, FISH,
  PLAYER, ANIMALS, START_ANIMALS, WILD, MONSTERS, nightWave, NIGHT_LIMIT_MS, SPAWN_GAP_MS,
  W, HOUSE_X, FENCE_X, FIELD, GROUND_Y, TICK_MS, MAX_STEP_MS,
} from './config.js';

export function createGame({ seed = 1 } = {}) {
  const g = {
    seed,
    rng: createRng(seed), // 낚시·밤
    day: 1,
    phase: 'day', // day | dinner | night | dawn | over | won
    actions: ACTIONS,
    food: START.food,
    seeds: START.seeds,
    fence: START.fence,
    plots: Array.from({ length: FARM.plots }, () => ({ state: 'empty', water: 0, wateredToday: false })),
    members: [],
    wild: null, // 오늘 찾아온 야생 동물 { type, name }
    feed: new Set(), // 저녁에 먹일 대상 id ('wild' 포함)
    monsters: [],
    spawns: [],
    clock: 0,
    acc: 0,
    log: [], // 오늘 있었던 일 (짧은 문장)
    night: null, // 밤 결과
    lost: [], // 잃은 동료 { name, kind, day, cause }
    nextId: 1,
    lastFish: null,
  };
  g.members.push(makeMember(g, 'player', PLAYER.name, PLAYER));
  for (const [type, name] of START_ANIMALS) g.members.push(makeMember(g, type, name, ANIMALS[type]));
  morning(g);
  return g;
}

function makeMember(g, type, name, base) {
  return {
    id: type === 'player' ? 'player' : `a${g.nextId++}`,
    type, name, kind: base.kind ?? '사람', isPlayer: type === 'player',
    base, hungry: 0, hp: base.hp, alive: true,
    x: 0, y: 0, down: false, target: null, cooldown: 0, attackAt: -1e9, left: false,
  };
}

export const player = (g) => g.members.find((m) => m.isPlayer);
export const alive = (g) => g.members.filter((m) => m.alive);
export const animals = (g) => g.members.filter((m) => !m.isPlayer && m.alive);

// 굶은 날 수에 따른 능력
export function mult(m) {
  const t = STARVE_MULT[m.isPlayer ? 'player' : 'animal'];
  return t[Math.min(m.hungry, t.length - 1)];
}
export const maxHp = (m) => Math.round(m.base.hp * mult(m));
export const atk = (m) => Math.max(1, Math.round(m.base.atk * mult(m)));
// 다음에 한 번 더 굶으면 죽는가
export const atRisk = (m) => m.hungry + 1 >= STARVE_DEATH[m.isPlayer ? 'player' : 'animal'];

function say(g, text) { g.log.push(text); }

function morning(g) {
  g.actions = player(g).hungry >= PLAYER_TIRED_AT ? ACTIONS - 1 : ACTIONS;
  g.plots.forEach((p) => { p.wateredToday = false; });
  const w = WILD[g.day];
  g.wild = w ? { type: w[0], name: w[1] } : null;
  if (g.wild) say(g, `${ANIMALS[g.wild.type].kind} 한 마리가 집 근처를 서성인다.`);
  if (g.actions < ACTIONS) say(g, '배가 고파 몸이 무겁다. 오늘은 행동이 하나 줄었다.');
}

// ── 낮 행동 ──
const canAct = (g) => g.phase === 'day' && g.actions > 0;

// 밭일: 익은 칸 수확 → 자라는 칸 물주기 → 빈 칸 심기(심은 날이 첫 물주기)
export function farm(g) {
  if (!canAct(g)) return null;
  const r = { harvested: 0, food: 0, watered: 0, planted: 0 };
  for (const p of g.plots) {
    if (p.state === 'ripe' && !p.wateredToday) {
      p.state = 'empty'; p.water = 0;
      r.harvested++; r.food += FARM.food;
      g.food += FARM.food; g.seeds += FARM.seeds;
    } else if (p.state === 'growing' && !p.wateredToday) {
      p.water++; p.wateredToday = true; r.watered++;
      if (p.water >= FARM.waterings) p.state = 'ripe';
    }
  }
  for (const p of g.plots) {
    if (p.state === 'empty' && !p.wateredToday && g.seeds > 0) {
      g.seeds--; p.state = 'growing'; p.water = 1; p.wateredToday = true; r.planted++;
    }
  }
  g.actions--;
  const parts = [];
  if (r.harvested) parts.push(`${r.harvested}칸 수확 (음식 +${r.food})`);
  if (r.watered) parts.push(`${r.watered}칸 물주기`);
  if (r.planted) parts.push(`${r.planted}칸 심기`);
  say(g, parts.length ? `밭일: ${parts.join(', ')}` : '밭일: 오늘은 할 일이 없었다.');
  afterAction(g);
  return r;
}

export function fish(g) {
  if (!canAct(g)) return null;
  const id = weightedPick(FISH.map((f) => ({ id: f.id, weight: f.weight })), g.rng);
  const f = FISH.find((x) => x.id === id);
  g.food += f.food;
  g.actions--;
  g.lastFish = f;
  say(g, f.food ? `낚시: ${f.name} (음식 +${f.food})` : '낚시: 아무것도 낚지 못했다.');
  afterAction(g);
  return f;
}

export function repair(g) {
  if (!canAct(g) || g.fence >= FENCE_MAX) return null;
  const before = g.fence;
  g.fence = Math.min(FENCE_MAX, g.fence + REPAIR);
  g.actions--;
  say(g, `울타리 수리 (${before} → ${g.fence})`);
  afterAction(g);
  return g.fence;
}

// 남은 행동을 쓰지 않고 저녁으로
export function endDay(g) {
  if (g.phase !== 'day') return false;
  g.actions = 0;
  afterAction(g);
  return true;
}

function afterAction(g) {
  if (g.actions > 0) return;
  g.phase = 'dinner';
  // 기본값: 위험한 동료부터, 음식이 되는 만큼 먹이도록 미리 골라 둔다 (플레이어가 바꾼다)
  g.feed = new Set();
  const order = [...alive(g)].sort((a, b) => Number(atRisk(b)) - Number(atRisk(a)) || Number(b.isPlayer) - Number(a.isPlayer));
  for (const m of order) if (g.feed.size < g.food) g.feed.add(m.id);
}

// ── 저녁: 음식 나누기 ──
export function toggleFeed(g, id) {
  if (g.phase !== 'dinner') return false;
  const ok = id === 'wild' ? !!g.wild : alive(g).some((m) => m.id === id);
  if (!ok) return false;
  if (g.feed.has(id)) g.feed.delete(id);
  else if (g.feed.size < g.food) g.feed.add(id);
  else return false;
  return true;
}

// 이대로 먹이면 생길 일 (미리보기)
export function dinnerPreview(g) {
  const out = { dies: [], weak: [], gameOver: false, foodLeft: g.food - g.feed.size, tame: g.wild && g.feed.has('wild') };
  for (const m of alive(g)) {
    if (g.feed.has(m.id)) continue;
    if (atRisk(m)) { out.dies.push(m.name); if (m.isPlayer) out.gameOver = true; } else out.weak.push(m.name);
  }
  return out;
}

export function confirmDinner(g) {
  if (g.phase !== 'dinner') return false;
  g.food -= g.feed.size;
  for (const m of alive(g)) {
    if (g.feed.has(m.id)) {
      m.hungry = 0;
      m.hp = maxHp(m); // 먹고 쉬면 회복한다
    } else {
      m.hungry++;
      if (m.hungry >= STARVE_DEATH[m.isPlayer ? 'player' : 'animal']) {
        m.alive = false;
        if (m.isPlayer) {
          g.phase = 'over';
          g.overReason = 'starve';
          say(g, '사흘을 굶었다. 더는 일어날 수 없었다.');
          return true;
        }
        g.lost.push({ name: m.name, kind: m.kind, day: g.day, cause: 'starve' });
        say(g, `${m.name}(${m.kind})가 굶주림을 견디지 못했다.`);
      } else {
        m.hp = Math.min(Math.max(1, m.hp), maxHp(m));
        say(g, `${m.name}${m.isPlayer ? '' : `(${m.kind})`}는 오늘 굶었다.`);
      }
    }
  }
  if (g.wild) {
    if (g.feed.has('wild')) {
      const w = makeMember(g, g.wild.type, g.wild.name, ANIMALS[g.wild.type]);
      g.members.push(w);
      say(g, `${w.name}(${w.kind})가 음식을 받아먹고 곁에 남았다.`);
    } else say(g, `${ANIMALS[g.wild.type].kind}는 숲으로 돌아갔다.`);
    g.wild = null;
  }
  g.feed = new Set();
  startNight(g);
  return true;
}

// ── 밤: 자동 방어 ──
function startNight(g) {
  g.phase = 'night';
  g.clock = 0;
  g.acc = 0;
  g.monsters = [];
  g.night = { killed: 0, stolen: 0, trampled: 0, fenceBroken: false, downs: [] };
  const wave = nightWave(g.day);
  const list = [];
  for (const [type, n] of Object.entries(wave)) for (let i = 0; i < n; i++) list.push(type);
  // 같은 시드·같은 날이면 같은 순서
  const r = createRng((g.seed * 131 + g.day * 977) >>> 0);
  for (let i = list.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [list[i], list[j]] = [list[j], list[i]]; }
  g.spawns = list.map((type, i) => ({ type, at: 800 + i * SPAWN_GAP_MS, y: GROUND_Y[0] + r() * (GROUND_Y[1] - GROUND_Y[0]) }));
  // 동료는 울타리 앞에 선다
  const team = alive(g);
  team.forEach((m, i) => {
    m.down = m.hp <= 0;
    m.x = FENCE_X + 18 + (m.base.range > 40 ? 0 : 22);
    m.y = GROUND_Y[0] + ((i + 0.5) / team.length) * (GROUND_Y[1] - GROUND_Y[0]);
    m.homeY = m.y;
    m.cooldown = 300 + i * 120;
    m.target = null;
  });
}

export function advance(g, dt) {
  if (g.phase !== 'night') return;
  g.acc += Math.min(Math.max(dt, 0), MAX_STEP_MS);
  while (g.acc >= TICK_MS && g.phase === 'night') {
    g.acc -= TICK_MS;
    tick(g, TICK_MS);
  }
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

function tick(g, dt) {
  g.clock += dt;
  while (g.spawns.length && g.spawns[0].at <= g.clock) {
    const sp = g.spawns.shift();
    const b = MONSTERS[sp.type];
    g.monsters.push({ id: g.nextId++, type: sp.type, name: b.name, base: b, hp: b.hp, maxHp: b.hp, x: W + 10, y: sp.y, cooldown: 0, attackAt: -1e9, state: 'come', trampled: false, alive: true });
  }
  const team = alive(g).filter((m) => !m.down);
  // 동료: 가까운 적을 쫓아 공격
  for (const m of team) {
    const foes = g.monsters.filter((e) => e.alive && e.state !== 'flee');
    let t = null, best = Infinity;
    for (const e of foes) { const d = dist(m, e); if (d < best) { best = d; t = e; } }
    m.cooldown -= dt;
    if (!t) { m.y += Math.sign(m.homeY - m.y) * Math.min(Math.abs(m.homeY - m.y), m.base.speed * dt / 1000); continue; }
    m.left = t.x < m.x;
    if (best > m.base.range + 0.5) {
      const step = m.base.speed * dt / 1000;
      m.x += ((t.x - m.x) / best) * step;
      m.y += ((t.y - m.y) / best) * step;
      m.x = Math.max(FENCE_X + 8, m.x); // 울타리 안으로는 물러나지 않는다
    } else if (m.cooldown <= 0) {
      m.cooldown = m.base.intervalMs;
      m.attackAt = g.clock;
      t.hp -= atk(m);
      if (t.hp <= 0) { t.alive = false; g.night.killed++; }
    }
  }
  // 적: 앞을 막는 동료와 싸우고, 없으면 울타리 → 밭 → 집
  for (const e of g.monsters) {
    if (!e.alive) continue;
    const step = e.base.speed * dt / 1000;
    e.cooldown -= dt;
    if (e.state === 'flee') {
      e.x += step * 1.6;
      if (e.x > W + 20) e.alive = false;
      continue;
    }
    let t = null, best = Infinity;
    for (const m of team) { const d = dist(m, e); if (d < best) { best = d; t = m; } }
    if (t && best <= 60) {
      if (best > e.base.range + 0.5) {
        e.x += ((t.x - e.x) / best) * step;
        e.y += ((t.y - e.y) / best) * step;
      } else if (e.cooldown <= 0) {
        e.cooldown = e.base.intervalMs;
        e.attackAt = g.clock;
        t.hp -= e.base.atk;
        if (t.hp <= 0) {
          t.hp = 0; t.down = true;
          g.night.downs.push(t.name);
        }
      }
      continue;
    }
    if (g.fence > 0 && e.x > FENCE_X + 6) {
      if (e.x > FENCE_X + 8) e.x -= step;
      else if (e.cooldown <= 0) {
        e.cooldown = e.base.intervalMs;
        e.attackAt = g.clock;
        g.fence = Math.max(0, g.fence - e.base.atk);
        if (g.fence === 0) g.night.fenceBroken = true;
      }
      continue;
    }
    e.x -= step;
    if (!e.trampled && e.x < FIELD.x1 && e.x > FIELD.x0) {
      e.trampled = true;
      const p = g.plots.find((q) => q.state !== 'empty');
      if (p) { p.state = 'empty'; p.water = 0; g.night.trampled++; }
    }
    if (e.x <= HOUSE_X + 10) {
      if (g.food > 0) { g.food--; g.night.stolen++; }
      e.state = 'flee';
    }
  }
  separate(team);
  const active = g.monsters.some((e) => e.alive);
  if ((!active && !g.spawns.length) || g.clock >= NIGHT_LIMIT_MS) dawn(g);
}

function separate(list) {
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      const a = list[i], b = list[j];
      const d = dist(a, b);
      if (d > 0 && d < 14) {
        const push = (14 - d) / 2;
        a.y -= ((b.y - a.y) / d) * push; b.y += ((b.y - a.y) / d) * push;
      }
    }
  }
  for (const m of list) m.y = Math.min(GROUND_Y[1], Math.max(GROUND_Y[0], m.y));
}

function dawn(g) {
  g.phase = 'dawn';
  g.monsters = [];
  g.spawns = [];
  for (const m of alive(g)) if (m.down || m.hp <= 0) { m.hp = 1; m.down = false; }
  const n = g.night;
  const parts = [`그림자 ${n.killed}마리를 쫓아냈다.`];
  if (n.fenceBroken) parts.push('울타리가 부서졌다.');
  if (n.trampled) parts.push(`밭 ${n.trampled}칸이 짓밟혔다.`);
  if (n.stolen) parts.push(`음식 ${n.stolen}개를 빼앗겼다.`);
  if (n.downs.length) parts.push(`${[...new Set(n.downs)].join(', ')}가 쓰러졌다가 새벽에 겨우 일어났다.`);
  n.summary = parts;
}

// 새벽 → 다음 날 아침 (7일째 밤을 넘기면 끝)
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
