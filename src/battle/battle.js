// task-4 7초 반자동 턴제 전투 시제품의 판정 로직.
// 화면·타이머와 분리된 순수 상태 기계다. 시간은 호출자가 advance(dtMs)로 넣는다.
// 준비 턴 조작: 개별 교체, 골드 전체 재추첨, 전장 영웅 융합·흡수 (docs/specs/task-4.md)
import { createRng } from '../core/rng.js';
import { drawHand, drawReplacement, matchHand } from './cards.js';
import {
  SEGMENT_MS, MAX_STEP_MS, SWAPS_PER_TURN, VICTORY_GOLD, START_GOLD, REROLL_COST, ADVANCE_MS, FIELD_LIMIT,
  ATTACK_IMPACT_MS, HEROES, ENEMY_TYPES, ENEMY_WAVE, DOORS, SCENARIOS,
  SKILLS, SKILL_MAX_LEVEL, COMMON_SLOTS, MUTATION_CHANCE, INHERIT_CHANCE, ABSORB_GAIN, FUSIONS,
} from './config.js';

// phase: prep(준비, 시간 정지) → battle(자동전투) → prep … → advance(승리 후 전진) → doors(문 선택) → door(선택 결과)
//        또는 defeat(패배)
// test: 시험 도구. mutation/inherit = 'random' | 'on' | 'off'
export function createBattle({ seed = 1, gold = START_GOLD, segmentMs = SEGMENT_MS, scenario = 'basic', test } = {}) {
  const s = {
    segmentMs,
    seed,
    scenario: SCENARIOS[scenario] ? scenario : 'basic',
    test: { mutation: 'random', inherit: 'random', ...test },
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
    picks: [], // 준비 중 터치로 고른 아군 id (최대 2)
    selection: null, // { a, b, turn } 융합/흡수/취소 선택창
    pendingInherit: null, // { unitId, skill, turn } 슬롯이 가득 차 교체·포기를 고르는 중
    lastResult: null, // 마지막 융합·흡수 결과 (화면 표시용)
    nextId: 1,
  };
  for (const a of SCENARIOS[s.scenario].allies) {
    const u = addAlly(s, a.card, 1);
    if (a.skills) u.skills = a.skills.map(([id, level]) => ({ id, level }));
  }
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
    alive: true, consumed: false, diedAt: null,
    nextActionAt: s.clock + 300 + index * 140,
    action: 'idle', actionStartMs: s.clock,
  };
}

function addAlly(s, card, star) {
  if (living(s.allies).length >= FIELD_LIMIT) return null;
  const h = HEROES[card];
  const unit = makeUnit(s, 'ally', h, {
    card, star, hero: h.hero, name: h.name, unique: h.unique, pool: h.pool,
    kind: 'normal', slots: COMMON_SLOTS.normal,
    skills: [{ id: pick(s.rng, h.pool), level: 1 }], // 일반 영웅 1/2
  });
  s.allies.push(unit);
  return unit;
}

function addEnemy(s, type) {
  const e = ENEMY_TYPES[type];
  const unit = makeUnit(s, 'enemy', e, { type, name: e.name, skills: [] });
  s.enemies.push(unit);
  return unit;
}

const pick = (rng, list) => list[Math.floor(rng() * list.length) % list.length];
export const living = (units) => units.filter((u) => u.alive);
export const skillLevel = (u, id) => u.skills.find((k) => k.id === id)?.level ?? 0;

// 스킬을 반영한 실제 능력치
export function stats(u) {
  return {
    atk: u.atk + 2 * skillLevel(u, 'strike'),
    heal: u.heal + 4 * skillLevel(u, 'bless'),
    intervalMs: Math.round(u.intervalMs * (1 - 0.08 * skillLevel(u, 'haste'))),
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

// ── 카드 ──
export function preview(s) {
  return matchHand(s.hand);
}

export function swapCard(s, index) {
  if (!isPrep(s) || busy(s) || s.swapsLeft <= 0) return false;
  if (!Number.isInteger(index) || index < 0 || index >= s.hand.length) return false;
  s.hand[index] = drawReplacement(s.rng, s.hand[index]);
  s.swapsLeft--;
  return true;
}

// 전체 재추첨: 비용 1회 차감, 모든 슬롯 새로 추첨. 개별 교체 잔여 횟수와 턴은 유지.
export function canReroll(s) {
  return isPrep(s) && !busy(s) && s.gold >= REROLL_COST;
}
export function reroll(s) {
  if (!canReroll(s)) return false;
  s.gold -= REROLL_COST;
  s.hand = drawHand(s.rng, s.hand.length);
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

// 흡수 계승 후보: 재료의 공용 스킬 중 대상이 이미 최대 레벨인 것은 제외
function inheritCandidates(kept, material) {
  return material.skills.map((k) => k.id).filter((id) => skillLevel(kept, id) < SKILL_MAX_LEVEL);
}

// 선택창 미리보기. 융합 결과는 항상 ?? (실행 후 공개)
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
  return {
    a, b,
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
}

export function fuse(s) {
  const pair = currentSelection(s);
  if (!pair) return false;
  const { a, b } = pair;
  const f = fusionCheck(a, b);
  if (!f.ok) return false;
  const def = FUSIONS[f.key];
  const mutant = roll(s, s.test.mutation, MUTATION_CHANCE);
  // 두 재료의 공용 스킬을 중복 없이 모아 하나, 새 직업 목록에서 첫 스킬을 빼고 하나 (둘 다 1레벨)
  const union = [...new Set([...a.skills, ...b.skills].map((k) => k.id))];
  const first = pick(s.rng, union);
  const second = pick(s.rng, def.pool.filter((id) => id !== first));
  const ratio = (a.hp / a.maxHp + b.hp / b.maxHp) / 2; // 체력 비율 유지 (두 재료 평균)
  consume(s, a);
  consume(s, b);
  const u = makeUnit(s, 'ally', def, {
    card: f.key, star: 1, hero: def.sprite, name: def.name, unique: def.unique, pool: def.pool,
    kind: mutant ? 'mutant' : 'fused', slots: mutant ? COMMON_SLOTS.mutant : COMMON_SLOTS.fused,
    color: def.color, from: [a.name, b.name],
    skills: [{ id: first, level: 1 }, { id: second, level: 1 }],
  });
  u.hp = Math.max(1, Math.round(u.maxHp * ratio));
  u.nextActionAt = s.clock + 300;
  s.allies.splice(s.allies.indexOf(a), 0, u);
  s.selection = null;
  s.lastResult = { type: 'fuse', unitId: u.id, name: u.name, mutant, from: u.from };
  return true;
}

export function absorb(s) {
  const pair = currentSelection(s);
  if (!pair) return false;
  const { a: kept, b: material } = pair;
  const ratio = kept.hp / kept.maxHp;
  kept.atk += ABSORB_GAIN.atk;
  kept.maxHp += ABSORB_GAIN.maxHp;
  kept.hp = Math.max(1, Math.round(kept.maxHp * ratio));
  const cands = inheritCandidates(kept, material);
  consume(s, material);
  s.selection = null;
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
// 전투 버튼: 매칭 소환 + 자동전투 시작. 준비 단계가 아니거나 선택창이 열려 있으면 거부(연타 방지).
export function startBattle(s) {
  if (!isPrep(s) || busy(s)) return false;
  const result = matchHand(s.hand);
  const summoned = [];
  for (const { card, star } of result.summons) {
    const u = addAlly(s, card, star);
    if (u) summoned.push(u);
  }
  s.picks = [];
  s.lastResult = null;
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

function endSegment(s) {
  s.phase = 'prep';
  s.turn++;
  s.hand = drawHand(s.rng);
  s.swapsLeft = SWAPS_PER_TURN;
}

export function chooseDoor(s, index) {
  if (s.phase !== 'doors' || !s.doors[index]) return false;
  s.chosenDoor = s.doors[index];
  s.phase = 'door';
  return true;
}

// 다시 시험: 패배 또는 문 선택 후 새 전투. 시작 골드(15G)부터 다시 시험한다.
export function restart(s, seed) {
  if (s.phase !== 'defeat' && s.phase !== 'door') return s;
  return createBattle({ seed: seed ?? Math.floor(s.rng() * 2 ** 31), segmentMs: s.segmentMs, scenario: s.scenario, test: s.test });
}
