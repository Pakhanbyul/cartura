import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { matchHand, drawReplacement } from '../src/battle/cards.js';
import { SEGMENT_MS, MAX_STEP_MS, VICTORY_GOLD, ADVANCE_MS, HAND_SIZE } from '../src/battle/config.js';
import { createRng } from '../src/core/rng.js';

const run = (s, ms, step = 10) => { for (let t = 0; t < ms; t += step) B.advance(s, Math.min(step, ms - t)); };
const runBattle = (s, maxMs = 20000) => { for (let t = 0; t < maxMs && s.phase === 'battle'; t += 10) B.advance(s, 10); };
// 시간 경계 테스트용: 구간 안에서 승패가 나지 않게 체력을 크게 둔다
const sturdy = (s) => { for (const u of [...s.allies, ...s.enemies]) { u.hp = u.maxHp = 1e6; } return s; };
const hpSnapshot = (s) => [...s.allies, ...s.enemies].map((u) => u.hp);

// ── 검증 기준 1: 준비 단계 ──
test('준비 중에는 전투 시간·체력·공격이 멈춘다', () => {
  const s = B.createBattle({ seed: 3 });
  const before = { clock: s.clock, hp: hpSnapshot(s), pending: s.pending.length };
  run(s, 20000);
  assert.equal(s.phase, 'prep');
  assert.equal(s.clock, before.clock);
  assert.deepEqual(hpSnapshot(s), before.hp);
  assert.equal(s.pending.length, before.pending);
});

test('매 턴 A~D 중 새 카드 3장을 제시한다', () => {
  const s = B.createBattle({ seed: 5 });
  assert.equal(s.hand.length, HAND_SIZE);
  for (const c of s.hand) assert.ok('ABCD'.includes(c));
  B.startBattle(sturdy(s));
  run(s, SEGMENT_MS);
  assert.equal(s.phase, 'prep');
  assert.equal(s.turn, 2);
  assert.equal(s.hand.length, HAND_SIZE);
});

test('교체는 턴마다 1회만 가능하고 다음 턴에 다시 1회가 생긴다', () => {
  const s = B.createBattle({ seed: 9 });
  const old = s.hand[1];
  assert.equal(B.swapCard(s, 1), true);
  assert.notEqual(s.hand[1], old);
  const after = [...s.hand];
  assert.equal(B.swapCard(s, 0), false);
  assert.deepEqual(s.hand, after);
  B.startBattle(s);
  assert.equal(B.swapCard(s, 0), false, '전투 중 교체 불가');
  run(s, SEGMENT_MS);
  assert.equal(s.swapsLeft, 1);
  assert.equal(B.swapCard(s, 2), true);
});

test('잘못된 위치 교체는 거부한다', () => {
  const s = B.createBattle({ seed: 1 });
  assert.equal(B.swapCard(s, 3), false);
  assert.equal(B.swapCard(s, -1), false);
  assert.equal(s.swapsLeft, 1);
});

test('교체 카드는 기존 카드와 다르다 (시험 가정)', () => {
  const rng = createRng(11);
  for (let i = 0; i < 200; i++) for (const c of 'ABCD') assert.notEqual(drawReplacement(rng, c), c);
});

test('매칭 결과 미리보기: 2장 1명, 3장 2명, 불일치 0명', () => {
  assert.deepEqual(matchHand(['A', 'A', 'B']).summons, [{ card: 'A', star: 1 }]);
  assert.deepEqual(matchHand(['C', 'D', 'C']).summons, [{ card: 'C', star: 1 }]);
  assert.deepEqual(matchHand(['B', 'B', 'B']).summons, [{ card: 'B', star: 1 }, { card: 'B', star: 1 }]);
  assert.deepEqual(matchHand(['A', 'B', 'C']).summons, []);
  const s = B.createBattle({ seed: 2 });
  s.hand = ['D', 'D', 'A'];
  assert.deepEqual(B.preview(s), matchHand(['D', 'D', 'A']));
});

// ── 검증 기준 2: 전투 버튼 ──
test('전투 버튼 한 번으로 매칭 소환 후 자동전투를 시작한다', () => {
  const s = B.createBattle({ seed: 4 });
  s.hand = ['C', 'C', 'A'];
  const allies = s.allies.length;
  assert.equal(B.startBattle(s), true);
  assert.equal(s.phase, 'battle');
  assert.equal(s.allies.length, allies + 1);
  assert.equal(s.allies.at(-1).card, 'C');
  assert.equal(s.allies.at(-1).star, 1);
});

test('세 장 일치는 두 명, 불일치는 추가 소환 없음', () => {
  const a = B.createBattle({ seed: 4 });
  a.hand = ['B', 'B', 'B'];
  B.startBattle(a);
  assert.equal(a.allies.length, 3);
  const b = B.createBattle({ seed: 4 });
  b.hand = ['A', 'B', 'D'];
  B.startBattle(b);
  assert.equal(b.allies.length, 1);
});

test('전투 버튼 연타: 중복 소환·중복 진행 없음', () => {
  const s = B.createBattle({ seed: 6 });
  s.hand = ['A', 'A', 'A'];
  assert.equal(B.startBattle(s), true);
  for (let i = 0; i < 10; i++) assert.equal(B.startBattle(s), false);
  assert.equal(s.allies.length, 3);
  B.advance(s, 50);
  assert.equal(s.clock, 50, '한 번의 advance는 한 번만 시간을 더한다');
});

// ── 검증 기준 3: 자동전투 구간 (SEGMENT_MS) ──
test('양측 생존 시 구간 끝 1ms 전에는 전투 중, 도달하면 준비로 돌아온다', () => {
  const s = B.createBattle({ seed: 7 });
  s.hand = ['A', 'B', 'C'];
  B.startBattle(sturdy(s));
  run(s, SEGMENT_MS - 1, 1);
  assert.equal(s.phase, 'battle');
  assert.equal(B.segmentRemaining(s), 1);
  B.advance(s, 1);
  assert.equal(s.phase, 'prep');
  assert.equal(s.clock, SEGMENT_MS);
});

test('구간 경계를 넘는 큰 진행도 구간 끝에서 정확히 멈춘다', () => {
  const s = B.createBattle({ seed: 7 });
  s.hand = ['A', 'B', 'C'];
  B.startBattle(sturdy(s));
  run(s, SEGMENT_MS - 30, 10);
  B.advance(s, MAX_STEP_MS);
  assert.equal(s.phase, 'prep');
  assert.equal(s.clock, SEGMENT_MS);
});

test('정지 후 재개하면 같은 상태에서 다음 구간이 이어진다', () => {
  const s = B.createBattle({ seed: 8 });
  s.hand = ['A', 'B', 'C'];
  B.startBattle(sturdy(s));
  run(s, SEGMENT_MS);
  const hp = hpSnapshot(s);
  run(s, 30000); // 준비 시간은 얼마든지 길어도 된다
  assert.deepEqual(hpSnapshot(s), hp);
  s.hand = ['A', 'B', 'D'];
  B.startBattle(s);
  assert.equal(s.segmentStart, SEGMENT_MS);
  B.advance(s, 10);
  assert.equal(s.clock, SEGMENT_MS + 10);
});

test('백그라운드 복귀(큰 경과 시간)에도 한 번에 최대 100ms만 진행한다', () => {
  const s = B.createBattle({ seed: 10 });
  s.hand = ['A', 'B', 'C'];
  B.startBattle(s);
  B.advance(s, 60 * 60 * 1000);
  assert.equal(s.clock, MAX_STEP_MS);
  assert.equal(s.turn, 1);
  assert.equal(s.phase, 'battle');
});

test('잘못된 경과 시간(음수·NaN)은 무시한다', () => {
  const s = B.createBattle({ seed: 10 });
  B.startBattle(s);
  B.advance(s, -500);
  B.advance(s, NaN);
  assert.equal(s.clock, 0);
});

// ── 검증 기준 4: 승리·보상·문·패배 ──
function playUntilEnd(seed) {
  const s = B.createBattle({ seed });
  for (let guard = 0; guard < 60 && s.phase === 'prep'; guard++) {
    if (!B.preview(s).summons.length) B.swapCard(s, 0);
    B.startBattle(s);
    while (s.phase === 'battle') B.advance(s, 16);
  }
  return s;
}

test('적 전멸 시 남은 시간을 기다리지 않고 즉시 승리한다', () => {
  const s = B.createBattle({ seed: 12 });
  s.hand = ['A', 'A', 'A'];
  B.startBattle(s);
  for (const e of s.enemies) e.hp = 1;
  runBattle(s);
  assert.equal(s.phase, 'advance');
  assert.ok(s.clock < SEGMENT_MS, `clock=${s.clock}`);
});

test('승리 골드는 한 번만 지급된다', () => {
  const s = B.createBattle({ seed: 12, gold: 5 });
  s.hand = ['D', 'D', 'D'];
  B.startBattle(s);
  for (const e of s.enemies) e.hp = 1;
  runBattle(s);
  assert.equal(s.gold, 5 + VICTORY_GOLD);
  run(s, 10000, 50);
  assert.equal(B.startBattle(s), false);
  B.chooseDoor(s, 0);
  B.chooseDoor(s, 1);
  run(s, 1000);
  assert.equal(s.gold, 5 + VICTORY_GOLD);
});

test('승리 후 확인창 없이 전진하고, 도착하면 상점·이벤트 문을 고른다', () => {
  const s = B.createBattle({ seed: 13 });
  s.hand = ['A', 'A', 'A'];
  B.startBattle(s);
  for (const e of s.enemies) e.hp = 1;
  runBattle(s);
  assert.equal(s.phase, 'advance');
  assert.deepEqual(s.doors.map((d) => d.type), ['shop', 'event']);
  const clock = s.clock;
  assert.equal(B.chooseDoor(s, 0), false, '전진 중에는 선택 불가');
  run(s, ADVANCE_MS);
  assert.equal(s.phase, 'doors');
  assert.equal(s.clock, clock, '전진 시간은 전투 시간과 별도');
  assert.equal(B.chooseDoor(s, 5), false);
  assert.equal(B.chooseDoor(s, 1), true);
  assert.equal(s.phase, 'door');
  assert.equal(s.chosenDoor.type, 'event');
  assert.equal(B.chooseDoor(s, 0), false, '한 번만 선택');
});

test('아군 전멸 시 패배하고 다시 시험할 수 있다', () => {
  const s = B.createBattle({ seed: 14, gold: 30 });
  s.hand = ['A', 'B', 'C'];
  B.startBattle(s);
  for (const a of s.allies) a.hp = 1;
  run(s, SEGMENT_MS, 10);
  assert.equal(s.phase, 'defeat');
  assert.equal(s.gold, 30, '패배 시 골드 지급 없음');
  const next = B.restart(s, 99);
  assert.equal(next.phase, 'prep');
  assert.equal(next.turn, 1);
  assert.equal(next.gold, 30);
  assert.ok(B.living(next.enemies).length > 0);
});

test('진행 중인 전투는 다시 시험으로 초기화되지 않는다', () => {
  const s = B.createBattle({ seed: 15 });
  assert.equal(B.restart(s), s);
});

test('같은 시드는 같은 전투 결과를 낸다', () => {
  const a = playUntilEnd(21), b = playUntilEnd(21);
  assert.equal(a.phase, b.phase);
  assert.equal(a.turn, b.turn);
  assert.equal(a.clock, b.clock);
});

test('여러 시드로 끝까지 진행해도 전투가 끝나고 골드는 최대 1회 지급', () => {
  for (let seed = 1; seed <= 40; seed++) {
    const s = playUntilEnd(seed);
    assert.ok(['advance', 'defeat'].includes(s.phase), `seed=${seed} phase=${s.phase}`);
    assert.equal(s.gold, s.phase === 'advance' ? VICTORY_GOLD : 0);
  }
});

test('공격자가 효과 시점 전에 쓰러지면 피해가 취소된다', () => {
  const s = B.createBattle({ seed: 16 });
  s.hand = ['A', 'B', 'D'];
  B.startBattle(s);
  const knight = s.allies[0];
  run(s, knight.nextActionAt + 1, 1); // 기사 공격 시작 직후
  const p = s.pending.find((x) => x.source === knight.id);
  assert.ok(p);
  const target = s.enemies.find((e) => e.id === p.target);
  const hp = target.hp;
  knight.alive = false;
  run(s, 400, 1);
  assert.equal(target.hp, hp, '기사 피해가 들어가지 않음');
});

test('구간 길이는 준비 중에만 바꿀 수 있고 다시 시험해도 유지된다', () => {
  const s = B.createBattle({ seed: 30 });
  assert.equal(s.segmentMs, SEGMENT_MS);
  assert.equal(B.setSegmentMs(s, 6000), true);
  assert.equal(B.setSegmentMs(s, 0), false);
  B.startBattle(sturdy(s));
  assert.equal(B.setSegmentMs(s, 10000), false, '전투 중 변경 불가');
  run(s, 5999, 1);
  assert.equal(s.phase, 'battle');
  B.advance(s, 1);
  assert.equal(s.phase, 'prep');
  s.phase = 'defeat';
  assert.equal(B.restart(s, 1).segmentMs, 6000);
});
