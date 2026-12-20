import test from 'node:test';
import assert from 'node:assert/strict';
import { createRng, weightedPick } from '../src/core/rng.js';

test('같은 시드는 같은 수열을 만든다', () => {
  const a = createRng(42), b = createRng(42);
  for (let i = 0; i < 5; i++) assert.equal(a(), b());
});

test('가중치 비율이 대략 지켜진다', () => {
  const rng = createRng(7);
  const table = [{ id: 'common', weight: 90 }, { id: 'rare', weight: 10 }];
  let rare = 0;
  for (let i = 0; i < 10000; i++) if (weightedPick(table, rng) === 'rare') rare++;
  assert.ok(rare > 800 && rare < 1200, `rare=${rare}`);
});

test('가중치 합이 0이면 오류', () => {
  assert.throws(() => weightedPick([{ id: 'x', weight: 0 }], createRng(1)));
});
