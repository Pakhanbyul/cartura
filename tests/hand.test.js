// 손패 소환 (2026-12-24 디렉터 제안)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { HAND, HEROES } from '../src/battle/config.js';

const mk = (seed = 1) => B.createBattle({ seed, test: { ...B.HAND_MODE } });

test('돌리기 가격: 스테이지 안에서 돌릴 때마다 오르고, 다음 스테이지에 기본가로', () => {
  const s = mk();
  s.gold = 999;
  const paid = [];
  for (let i = 0; i < 3; i++) { paid.push(B.dealCost(s)); B.deal(s); }
  assert.deepEqual(paid, [HAND.cost, HAND.cost + HAND.step, HAND.cost + 2 * HAND.step]);
  s.allies.filter((u) => !u.flag).forEach((u) => { u.hp = 99999; u.maxHp = 99999; });
  B.startBattle(s);
  while (s.phase === 'battle') B.advance(s, 100);
  while (s.phase !== 'doors') B.advance(s, 100);
  B.chooseDoor(s, 0); B.nextStage(s);
  assert.equal(B.dealCost(s), HAND.cost);
  assert.equal(s.hand, null);
});

test('돈이 모자라면 돌리기 거절, 아무것도 바뀌지 않음', () => {
  const s = mk();
  s.gold = HAND.cost - 1;
  assert.equal(B.deal(s), null);
  assert.equal(s.gold, HAND.cost - 1);
  assert.equal(s.deals, 0);
});

test('2장 → 1성, 교체로 3장 → 2성 한 번 더, 손패마다 각각 한 번', () => {
  const s = mk();
  s.gold = 999;
  B.deal(s);
  s.hand = { cards: ['C', 'C', 'D'], swapped: false, pair: false, triple: false, n: 99, changed: null };
  const before = B.heroCount(s);
  // 직접 평가: 교체 결과를 C로 고정
  s.packRng = () => 0.5; // A23 B23 C23 → 0.5*100=50 → C
  const got = B.swapCard(s, 2);
  assert.deepEqual(s.hand.cards, ['C', 'C', 'C']);
  assert.equal(got.length, 2); // 아직 1성을 받지 않은 손패이므로 1성 + 2성
  assert.equal(got[0].star, 1);
  assert.equal(got[1].star, 2);
  assert.ok(B.heroCount(s) >= before + 1);
  assert.equal(B.canSwap(s), false);
});

test('교체는 스테이지당 1회: 다시 돌려도 생기지 않고, 다음 스테이지에 다시 생긴다', () => {
  const s = mk(2);
  s.gold = 999;
  B.deal(s);
  s.hand.triple = false;
  assert.equal(B.canSwap(s), true);
  B.swapCard(s, 0);
  assert.equal(B.canSwap(s), false);
  B.deal(s);
  s.hand.triple = false;
  assert.equal(B.canSwap(s), false);
  assert.equal(B.swapCard(s, 0), null);
  s.allies.filter((u) => !u.flag).forEach((u) => { u.hp = 99999; u.maxHp = 99999; });
  B.startBattle(s);
  while (s.phase === 'battle') B.advance(s, 100);
  while (s.phase !== 'doors') B.advance(s, 100);
  B.chooseDoor(s, 0); B.nextStage(s);
  assert.equal(s.swapsLeft, 1);
});

test('다시 돌리면 또 2장·3장 소환을 노릴 수 있다', () => {
  const s = mk(3);
  s.gold = 9999;
  let summons = 0;
  for (let i = 0; i < 20; i++) summons += B.deal(s).length;
  assert.ok(summons >= 10, `소환 ${summons}`);
  assert.equal(s.log.summons, summons);
});

test('직업 5종, 마법사는 약 8%', () => {
  const s = mk(5);
  s.gold = 1e9;
  const n = {};
  for (let i = 0; i < 3000; i++) { B.deal(s); for (const c of s.hand.cards) n[c] = (n[c] ?? 0) + 1; s.allies = s.allies.filter((u) => u.flag); s.storage = []; s.waiting = []; }
  assert.deepEqual(Object.keys(n).sort(), ['A', 'B', 'C', 'D', 'E']);
  const rate = n.E / 9000;
  assert.ok(rate > 0.06 && rate < 0.1, `마법사 ${rate}`);
  assert.ok(HEROES.E.rare);
});

test('자리가 없으면 소환된 영웅은 직업 카드로 보관함에', () => {
  const s = mk();
  s.gold = 999;
  for (let c = 1; c <= 5; c++) if (!B.occupant(s, { c, r: 0 })) s.allies.push({ ...B.heroes(s)[0], id: 900 + c, home: { c, r: 0 }, card: c % 2 ? 'B' : 'D' });
  while (B.heroCount(s) > 5) s.allies.pop();
  B.deal(s);
  s.hand = { cards: ['A', 'A', 'B'], swapped: false, pair: false, triple: false, n: 99, changed: null };
  s.packRng = () => 0.99; // E
  B.swapCard(s, 2);
  assert.equal(s.hand.pair, true);
  assert.equal(B.heroCount(s), 5);
  assert.ok([...s.storage, ...s.waiting].some((c) => c.kind === 'job'));
});
