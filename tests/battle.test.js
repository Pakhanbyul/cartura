// task-4 1단계: 직접 배치·순차 진입·연속 자동전투 검증
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { BATTLE_LIMIT_MS, MAX_STEP_MS, VICTORY_GOLD, START_GOLD, WAVES } from '../src/battle/config.js';

const run = (s, ms) => { for (let t = 0; t < ms && s.phase === 'battle'; t += 100) B.advance(s, 100); return s; };
const toEnd = (s) => { while (s.phase === 'battle') B.advance(s, 100); return s; };
const toDoors = (s) => { toEnd(s); while (['return', 'advance'].includes(s.phase)) B.advance(s, 100); return s; };
// 아무도 피해를 주지 못하게 만들어 시간만 흐르게 한다
const pacify = (s) => { for (const u of s.allies) { u.atk = 0; u.heal = 0; } };
const totalUnits = WAVES.reduce((a, w) => a + w.units.length, 0);

test('준비 중에는 시간·체력·공격이 멈추고 적이 보이지 않는다', () => {
  const s = B.createBattle({ seed: 3 });
  const hp = s.allies.map((u) => u.hp);
  for (let i = 0; i < 50; i++) B.advance(s, 100);
  assert.equal(s.phase, 'prep');
  assert.equal(s.clock, 0);
  assert.deepEqual(s.allies.map((u) => u.hp), hp);
  assert.equal(s.enemies.length, 0, '준비 중 적 비공개');
  assert.equal(s.spawns.length, totalUnits);
  assert.equal(s.pending.length, 0);
});

test('7초가 지나도 멈추지 않고 승패까지 연속 진행한다 (7초 정지 회귀)', () => {
  const s = B.createBattle({ seed: 3, scenario: 'knightPriest' });
  B.startBattle(s);
  run(s, 7200);
  assert.equal(s.phase, 'battle');
  assert.ok(s.clock >= 7200);
  toEnd(s);
  assert.notEqual(s.phase, 'prep');
});

test('전투 시작 연타는 한 번만 처리하고, 백그라운드 복귀는 100ms까지만 진행', () => {
  const s = B.createBattle({ seed: 3 });
  assert.equal(B.startBattle(s), true);
  assert.equal(B.startBattle(s), false);
  B.advance(s, 1_000_000);
  assert.equal(s.clock, MAX_STEP_MS);
  B.advance(s, NaN); B.advance(s, -500); B.advance(s, 'x');
  assert.equal(s.clock, MAX_STEP_MS);
});

test('전투 중에는 구매·합성·장착·투입·재배치를 막는다', () => {
  const s = B.createBattle({ seed: 3, scenario: 'storage5' });
  const [p, w, , , g] = s.storage;
  B.startBattle(s);
  const gold = s.gold;
  assert.equal(B.buyPack(s), null);
  assert.equal(B.sell(s, p.id), false);
  assert.equal(B.combine(s, p.id, w.id), null);
  const knight = B.heroes(s)[0];
  assert.equal(B.equip(s, g.id, knight.id), false);
  assert.equal(B.moveUnit(s, knight.id, { c: 1, r: 0 }), false);
  assert.equal(B.swapUnits(s, knight.id, B.commander(s).id), false);
  assert.equal(B.tapUnit(s, knight.id), false);
  assert.equal(s.gold, gold);
  assert.equal(s.storage.length, 5);
});

test('배치한 칸에서 출발한다', () => {
  const s = B.createBattle({ seed: 3 });
  const k = B.heroes(s)[0];
  assert.equal(B.moveUnit(s, k.id, { c: 1, r: 3 }), true);
  B.startBattle(s);
  const p = B.cellPos({ c: 1, r: 3 });
  assert.deepEqual([k.x, k.y], [p.x, p.y]);
});

test('적은 화면 밖에서 여러 무리로 차례로 진입한다', () => {
  const s = B.createBattle({ seed: 3, scenario: 'fullField' });
  B.startBattle(s);
  B.advance(s, 40);
  assert.ok(s.enemies.length >= 1 && s.enemies.length < totalUnits);
  assert.ok(s.enemies.every((e) => e.x > 360), '오른쪽 화면 밖에서 출발');
  assert.ok(new Set(s.spawns.map((x) => x.wave)).size >= 2, '후속 무리 예약');
});

test('진입 전·중간 공백에는 승리하지 않는다', () => {
  const s = B.createBattle({ seed: 3, scenario: 'fullField' });
  B.startBattle(s);
  run(s, 1000);
  for (const e of s.enemies) { e.alive = false; e.diedAt = s.clock; } // 첫 무리 전멸
  run(s, 1000);
  assert.ok(s.clock < WAVES[1].at);
  assert.equal(s.phase, 'battle', '후속 진입이 남아 있으면 계속');
  assert.equal(s.gold, START_GOLD);
});

test('마지막 적 처치 시 골드 1회 → 생존자 진형 복귀 → 전진 → 문 선택 → 다음 스테이지', () => {
  const s = B.createBattle({ seed: 5, scenario: 'fullField' });
  const homes = B.heroes(s).map((u) => ({ ...u.home }));
  B.startBattle(s);
  toEnd(s);
  assert.equal(s.phase, 'return');
  assert.equal(s.gold, START_GOLD + VICTORY_GOLD);
  assert.equal(s.spawns.length, 0);
  toDoors(s);
  assert.equal(s.gold, START_GOLD + VICTORY_GOLD, '한 번만 지급');
  B.heroes(s).forEach((u, i) => {
    assert.deepEqual(u.home, homes[i]);
    if (u.alive) assert.deepEqual([Math.round(u.x), Math.round(u.y)], Object.values(B.cellPos(u.home)), '생존자 복귀');
  });
  assert.equal(B.chooseDoor(s, 0), true);
  assert.equal(B.nextStage(s), true);
  assert.equal(s.stage, 2);
  assert.equal(s.phase, 'prep');
});

test('쓰러진 영웅의 빈자리는 다른 영웅이 채우지 않는다', () => {
  const s = B.createBattle({ seed: 5, scenario: 'fullField' });
  B.startBattle(s);
  const victim = B.heroes(s)[0];
  victim.hp = 0; victim.alive = false; victim.diedAt = 0;
  toDoors(s);
  for (const u of B.living(B.heroes(s))) assert.notDeepEqual(u.home, victim.home);
  assert.equal(B.occupant(s, victim.home), victim);
});

test('영웅이 전멸해도 지휘자가 살아 있으면 전투가 이어지고, 지휘자 사망 시 패배·진입 예약 취소', () => {
  const s = B.createBattle({ seed: 3 });
  B.startBattle(s);
  run(s, 200);
  const k = B.heroes(s)[0];
  k.hp = 0; k.alive = false; k.diedAt = s.clock;
  run(s, 300);
  assert.equal(s.phase, 'battle');
  B.commander(s).hp = 1;
  toEnd(s);
  assert.equal(s.phase, 'defeat');
  assert.equal(s.defeatReason, 'commander');
  assert.equal(s.spawns.length, 0);
  assert.equal(s.log.battles.at(-1).reason, 'commander');
});

test('전투 시간 상한 60초에 시험용 패배 (준비·백그라운드 시간 제외)', () => {
  const s = B.createBattle({ seed: 3 });
  for (let i = 0; i < 100; i++) B.advance(s, 100); // 준비 중 시간은 세지 않는다
  B.startBattle(s);
  pacify(s);
  const cmd = B.commander(s);
  cmd.maxHp = cmd.hp = 1e9;
  run(s, BATTLE_LIMIT_MS - 200);
  assert.equal(s.phase, 'battle');
  toEnd(s);
  assert.equal(s.phase, 'defeat');
  assert.equal(s.defeatReason, 'timeout');
  assert.equal(s.clock, BATTLE_LIMIT_MS);
});

test('같은 시드·스테이지면 준비 중 선택과 무관하게 같은 적 구성과 진입 위치', () => {
  const a = B.createBattle({ seed: 9, scenario: 'storage5' });
  const b = B.createBattle({ seed: 9, scenario: 'storage5' });
  B.buyPack(b);
  B.moveUnit(b, B.heroes(b)[0].id, { c: 0, r: 0 });
  assert.deepEqual(a.spawns, b.spawns);
  assert.deepEqual(a.waveInfo, b.waveInfo);
});

test('공격자가 죽으면 예약된 공격은 취소된다', () => {
  const s = B.createBattle({ seed: 3, scenario: 'fullField' });
  B.startBattle(s);
  while (!s.pending.some((p) => s.enemies.some((e) => e.id === p.source)) && s.phase === 'battle') B.advance(s, 20);
  const p = s.pending.find((q) => s.enemies.some((e) => e.id === q.source));
  const target = B.findUnit(s, p.target);
  const hp = target.hp;
  const src = B.findUnit(s, p.source);
  src.alive = false; src.hp = 0;
  while (s.clock < p.at) B.advance(s, 20);
  assert.ok(target.hp >= hp);
});

test('패배 후 다시 시험은 시작 골드부터, 진행 중에는 재시작 불가', () => {
  const s = B.createBattle({ seed: 3 });
  assert.equal(B.restart(s), s);
  B.startBattle(s);
  B.commander(s).hp = 1;
  toEnd(s);
  const t = B.restart(s);
  assert.notEqual(t, s);
  assert.equal(t.gold, START_GOLD);
  assert.equal(t.phase, 'prep');
});
