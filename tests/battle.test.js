// task-4 7초 전투 판정 (검증 기준 4)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { SEGMENT_MS, MAX_STEP_MS, VICTORY_GOLD, ADVANCE_MS, START_GOLD } from '../src/battle/config.js';

const run = (s, ms, step = 10) => { for (let t = 0; t < ms; t += step) B.advance(s, Math.min(step, ms - t)); };
const runBattle = (s, maxMs = 20000) => { for (let t = 0; t < maxMs && s.phase === 'battle'; t += 10) B.advance(s, 10); };
// 시간 경계 테스트용: 구간 안에서 승패가 나지 않게 체력을 크게 둔다
const sturdy = (s) => { for (const u of [...s.allies, ...s.enemies]) { u.hp = u.maxHp = 1e6; } return s; };
const hpSnapshot = (s) => [...s.allies, ...s.enemies].map((u) => u.hp);

test('자동전투 구간은 디렉터 확정값 7,000ms', () => {
  assert.equal(SEGMENT_MS, 7000);
  assert.equal(B.createBattle().segmentMs, 7000);
});

test('준비 중에는 전투 시간·체력·공격이 멈추고 카드·골드가 남는다', () => {
  const s = B.createBattle({ seed: 3, scenario: 'storage5' });
  const before = { clock: s.clock, hp: hpSnapshot(s), gold: s.gold, cards: s.storage.length };
  run(s, 20000);
  assert.equal(s.phase, 'prep');
  assert.equal(s.clock, before.clock);
  assert.deepEqual(hpSnapshot(s), before.hp);
  assert.equal(s.gold, before.gold);
  assert.equal(s.storage.length, before.cards);
});

test('양측 생존 시 7,000ms 1ms 전에는 전투 중, 도달하면 준비로 돌아온다', () => {
  const s = B.createBattle({ seed: 7 });
  B.startBattle(sturdy(s));
  run(s, SEGMENT_MS - 1, 1);
  assert.equal(s.phase, 'battle');
  assert.equal(B.segmentRemaining(s), 1);
  B.advance(s, 1);
  assert.equal(s.phase, 'prep');
  assert.equal(s.clock, SEGMENT_MS);
  assert.equal(s.turn, 2);
});

test('구간 경계를 넘는 큰 진행도 구간 끝에서 정확히 멈춘다', () => {
  const s = B.createBattle({ seed: 7 });
  B.startBattle(sturdy(s));
  run(s, SEGMENT_MS - 30, 10);
  B.advance(s, MAX_STEP_MS);
  assert.equal(s.phase, 'prep');
  assert.equal(s.clock, SEGMENT_MS);
});

test('7초 정지 후 카드와 골드는 그대로이고 무료로 지급되지 않는다', () => {
  const s = B.createBattle({ seed: 8, scenario: 'storage5' });
  const cards = s.storage.map((c) => c.id);
  B.startBattle(sturdy(s));
  run(s, SEGMENT_MS);
  assert.equal(s.phase, 'prep');
  assert.equal(s.gold, START_GOLD);
  assert.deepEqual(s.storage.map((c) => c.id), cards);
  assert.equal(s.waiting.length, 0);
});

test('정지 후 재개하면 같은 상태에서 다음 구간이 이어진다', () => {
  const s = B.createBattle({ seed: 8 });
  B.startBattle(sturdy(s));
  run(s, SEGMENT_MS);
  const hp = hpSnapshot(s);
  run(s, 30000);
  assert.deepEqual(hpSnapshot(s), hp);
  B.startBattle(s);
  assert.equal(s.segmentStart, SEGMENT_MS);
  B.advance(s, 10);
  assert.equal(s.clock, SEGMENT_MS + 10);
});

test('전투 버튼 연타: 한 번만 시작하고 시간이 중복으로 흐르지 않는다', () => {
  const s = B.createBattle({ seed: 6 });
  assert.equal(B.startBattle(s), true);
  for (let i = 0; i < 10; i++) assert.equal(B.startBattle(s), false);
  B.advance(s, 50);
  assert.equal(s.clock, 50);
});

test('백그라운드 복귀(큰 경과 시간)에도 한 번에 최대 100ms만 진행한다', () => {
  const s = B.createBattle({ seed: 10 });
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

test('전투 중에는 준비 조작이 모두 거부된다', () => {
  const s = B.createBattle({ seed: 11, scenario: 'storage5' });
  B.startBattle(s);
  const [p, w] = s.storage;
  assert.equal(B.buyPack(s), null);
  assert.equal(B.craft(s, p.id, w.id), null);
  assert.equal(B.sell(s, p.id), false);
  assert.equal(B.pickAlly(s, s.allies[0].id), false);
  assert.equal(s.gold, START_GOLD);
});

test('적 전멸 시 남은 시간을 기다리지 않고 즉시 승리, 골드 1회', () => {
  const s = B.createBattle({ seed: 12, scenario: 'knightPriest' });
  B.startBattle(s);
  for (const e of s.enemies) e.hp = 1;
  runBattle(s);
  assert.equal(s.phase, 'advance');
  assert.ok(s.clock < SEGMENT_MS, `clock=${s.clock}`);
  assert.equal(s.gold, START_GOLD + VICTORY_GOLD);
  run(s, 10000, 50);
  B.chooseDoor(s, 0);
  B.chooseDoor(s, 1);
  run(s, 1000);
  assert.equal(s.gold, START_GOLD + VICTORY_GOLD);
});

test('승리 후 확인창 없이 전진하고, 도착하면 상점·이벤트 문을 고른다', () => {
  const s = B.createBattle({ seed: 13, scenario: 'knightPriest' });
  B.startBattle(s);
  for (const e of s.enemies) e.hp = 1;
  runBattle(s);
  assert.deepEqual(s.doors.map((d) => d.type), ['shop', 'event']);
  const clock = s.clock;
  assert.equal(B.chooseDoor(s, 0), false, '전진 중에는 선택 불가');
  run(s, ADVANCE_MS);
  assert.equal(s.phase, 'doors');
  assert.equal(s.clock, clock, '전진 시간은 전투 시간과 별도');
  assert.equal(B.chooseDoor(s, 5), false);
  assert.equal(B.chooseDoor(s, 1), true);
  assert.equal(s.chosenDoor.type, 'event');
  assert.equal(B.chooseDoor(s, 0), false, '한 번만 선택');
});

test('아군 전멸 시 패배하고 다시 시험할 수 있다', () => {
  const s = B.createBattle({ seed: 14 });
  B.startBattle(s);
  for (const a of s.allies) a.hp = 1;
  runBattle(s);
  assert.equal(s.phase, 'defeat');
  assert.equal(s.gold, START_GOLD, '패배 시 골드 지급 없음');
  const next = B.restart(s, 99);
  assert.equal(next.phase, 'prep');
  assert.equal(next.turn, 1);
  assert.equal(next.gold, START_GOLD);
  assert.ok(B.living(next.enemies).length > 0);
  const live = B.createBattle();
  assert.equal(B.restart(live), live, '진행 중인 전투는 다시 시험으로 초기화되지 않는다');
});

test('같은 시드는 같은 팩 순서와 같은 전투 결과를 낸다', () => {
  const play = () => {
    const s = B.createBattle({ seed: 21 });
    const cards = [...B.buyPack(s), ...B.buyPack(s)].map(B.cardLabel);
    while (s.phase === 'prep' || s.phase === 'battle') {
      if (s.phase === 'prep') { if (!B.startBattle(s)) break; }
      B.advance(s, 16);
      if (s.turn > 30) break;
    }
    return { cards, phase: s.phase, clock: s.clock };
  };
  assert.deepEqual(play(), play());
});

test('공격자가 효과 시점 전에 쓰러지면 피해가 취소된다', () => {
  const s = B.createBattle({ seed: 16 });
  B.startBattle(s);
  const knight = s.allies[0];
  run(s, knight.nextActionAt + 1, 1);
  const p = s.pending.find((x) => x.source === knight.id);
  assert.ok(p);
  const target = s.enemies.find((e) => e.id === p.target);
  const hp = target.hp;
  knight.alive = false;
  run(s, 400, 1);
  assert.equal(target.hp, hp);
});
