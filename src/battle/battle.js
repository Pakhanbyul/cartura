// task-4 5초 반자동 턴제 전투 시제품의 판정 로직.
// 화면·타이머와 분리된 순수 상태 기계다. 시간은 호출자가 advance(dtMs)로 넣는다.
import { createRng } from '../core/rng.js';
import { drawHand, drawReplacement, matchHand } from './cards.js';
import {
  SEGMENT_MS, MAX_STEP_MS, SWAPS_PER_TURN, VICTORY_GOLD, ADVANCE_MS, FIELD_LIMIT,
  ATTACK_IMPACT_MS, HEROES, ENEMY_TYPES, ENEMY_WAVE, STARTING_ALLIES, DOORS,
} from './config.js';

// phase: prep(준비, 시간 정지) → battle(자동전투) → prep … → advance(승리 후 전진) → doors(문 선택) → door(선택 결과)
//        또는 defeat(패배)
export function createBattle({ seed = 1, gold = 0, segmentMs = SEGMENT_MS } = {}) {
  const s = {
    segmentMs, // 자동전투 구간 길이. 기본값은 config.js SEGMENT_MS
    rng: createRng(seed),
    phase: 'prep',
    turn: 1,
    clock: 0, // 누적 전투 시간(ms). 준비 중에는 흐르지 않는다.
    segmentStart: 0,
    gold,
    rewarded: false,
    hand: [],
    swapsLeft: SWAPS_PER_TURN,
    allies: [],
    enemies: [],
    pending: [], // 공격 효과 시점(320ms)에 처리할 피해·회복
    advanceMs: 0, // 승리 후 이동 경과 시간 (전투 시간과 별도)
    doors: [],
    chosenDoor: null,
    nextId: 1,
    log: [],
  };
  for (const card of STARTING_ALLIES) addAlly(s, card, 1);
  ENEMY_WAVE.forEach((type) => addEnemy(s, type));
  s.hand = drawHand(s.rng);
  return s;
}

function makeUnit(s, side, stats, extra) {
  const index = side === 'ally' ? s.allies.length : s.enemies.length;
  return {
    id: s.nextId++, side, ...extra,
    maxHp: stats.hp, hp: stats.hp, atk: stats.atk, heal: stats.heal ?? 0,
    intervalMs: stats.intervalMs, role: stats.role ?? 'melee',
    alive: true, diedAt: null,
    nextActionAt: s.clock + 300 + index * 140,
    action: 'idle', actionStartMs: s.clock,
  };
}

function addAlly(s, card, star) {
  if (s.allies.filter((u) => u.alive).length >= FIELD_LIMIT) return null;
  const h = HEROES[card];
  const unit = makeUnit(s, 'ally', h, { card, star, hero: h.hero, name: h.name });
  s.allies.push(unit);
  return unit;
}

function addEnemy(s, type) {
  const e = ENEMY_TYPES[type];
  const unit = makeUnit(s, 'enemy', e, { type, name: e.name });
  s.enemies.push(unit);
  return unit;
}

export const living = (units) => units.filter((u) => u.alive);

export function preview(s) {
  return matchHand(s.hand);
}

export function swapCard(s, index) {
  if (s.phase !== 'prep' || s.swapsLeft <= 0) return false;
  if (!Number.isInteger(index) || index < 0 || index >= s.hand.length) return false;
  s.hand[index] = drawReplacement(s.rng, s.hand[index]);
  s.swapsLeft--;
  return true;
}

// 전투 버튼: 매칭 소환 + 자동전투 시작. 준비 단계가 아니면 아무것도 하지 않는다(연타 방지).
export function startBattle(s) {
  if (s.phase !== 'prep') return false;
  const result = matchHand(s.hand);
  const summoned = [];
  for (const { card, star } of result.summons) {
    const u = addAlly(s, card, star);
    if (u) summoned.push(u);
  }
  s.lastSummon = { result, summoned: summoned.map((u) => u.id) };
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
  u.nextActionAt = s.clock + u.intervalMs;
  const foes = living(u.side === 'ally' ? s.enemies : s.allies);
  if (!foes.length) return;
  let target;
  let kind = 'damage';
  let amount = u.atk;
  if (u.role === 'healer') {
    const hurt = living(s.allies).filter((a) => a.hp < a.maxHp).sort((a, b) => a.hp / a.maxHp - b.hp / b.maxHp)[0];
    if (hurt) { target = hurt; kind = 'heal'; amount = u.heal; }
  }
  if (!target) {
    target = u.role === 'assassin' ? [...foes].sort((a, b) => a.hp - b.hp)[0] : foes[0];
  }
  u.action = 'attack';
  u.actionStartMs = s.clock;
  s.pending.push({ at: s.clock + ATTACK_IMPACT_MS, source: u.id, target: target.id, kind, amount });
}

function findUnit(s, id) {
  return s.allies.find((u) => u.id === id) ?? s.enemies.find((u) => u.id === id);
}

function resolveImpact(s, p) {
  s.pending.splice(s.pending.indexOf(p), 1);
  const src = findUnit(s, p.source);
  const tgt = findUnit(s, p.target);
  if (!src?.alive || !tgt?.alive) return; // 공격자 사망 시 취소, 대상 사망 시 헛침
  if (p.kind === 'heal') {
    tgt.hp = Math.min(tgt.maxHp, tgt.hp + p.amount);
    return;
  }
  tgt.hp = Math.max(0, tgt.hp - p.amount);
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

function endSegment(s) {
  s.phase = 'prep';
  s.turn++;
  s.hand = drawHand(s.rng);
  s.swapsLeft = SWAPS_PER_TURN;
}

// 시험용: 구간 길이 변경. 진행 중인 구간이 바뀌지 않도록 준비 단계에서만 허용한다.
export function setSegmentMs(s, ms) {
  if (s.phase !== 'prep' || !(Number.isFinite(ms) && ms >= 1000 && ms <= 60000)) return false;
  s.segmentMs = ms;
  return true;
}

export function chooseDoor(s, index) {
  if (s.phase !== 'doors' || !s.doors[index]) return false;
  s.chosenDoor = s.doors[index];
  s.phase = 'door';
  return true;
}

// 다시 시험: 패배 또는 문 선택 후 새 전투. 골드는 유지한다(시제품 표시용).
export function restart(s, seed) {
  if (s.phase !== 'defeat' && s.phase !== 'door') return s;
  return createBattle({ seed: seed ?? Math.floor(s.rng() * 2 ** 31), gold: s.gold, segmentMs: s.segmentMs });
}
