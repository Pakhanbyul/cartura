// 7일 버티기 시제품
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/days/game.js';
import { STARVE_DEATH, DAYS, FARM } from '../src/days/config.js';

const toDinner = (g) => G.endDay(g);
const feedOnly = (g, ids) => { g.feed = new Set(ids); };
function finishNight(g) { let n = 0; while (g.phase === 'night' && n++ < 2000) G.advance(g, 100); }
function nextDay(g, ids) {
  toDinner(g);
  feedOnly(g, ids ?? G.alive(g).map((m) => m.id));
  g.food = Math.max(g.food, g.feed.size);
  G.confirmDinner(g);
  finishNight(g);
  if (g.phase === 'dawn') G.nextDay(g);
}

test('나는 3일 연속 굶으면 사망, 굶은 날마다 체력·공격력 하락', () => {
  const g = G.createGame({ seed: 1 });
  const me = G.player(g);
  const others = () => G.animals(g).map((m) => m.id);
  const base = { hp: G.maxHp(me), atk: G.atk(me) };
  nextDay(g, others());
  assert.equal(me.hungry, 1);
  assert.ok(G.maxHp(me) < base.hp && G.atk(me) < base.atk);
  nextDay(g, others());
  assert.equal(me.hungry, 2);
  assert.equal(g.actions, 2); // 이틀째 굶으면 행동 하나 줄어듦
  toDinner(g); feedOnly(g, others()); g.food = 9;
  assert.ok(G.dinnerPreview(g).gameOver);
  G.confirmDinner(g);
  assert.equal(g.phase, 'over');
  assert.equal(STARVE_DEATH.player, 3);
});

test('동물은 2일 연속 굶으면 사망, 하루 굶으면 약해진다', () => {
  const g = G.createGame({ seed: 2 });
  const wolf = G.animals(g)[0];
  const atk0 = G.atk(wolf), hp0 = G.maxHp(wolf);
  const without = () => G.alive(g).filter((m) => m.id !== wolf.id).map((m) => m.id);
  nextDay(g, without());
  assert.equal(wolf.hungry, 1);
  assert.ok(G.atk(wolf) < atk0 && G.maxHp(wolf) < hp0);
  toDinner(g); feedOnly(g, without()); g.food = 9;
  assert.deepEqual(G.dinnerPreview(g).dies, [wolf.name]);
  G.confirmDinner(g);
  assert.equal(wolf.alive, false);
  assert.equal(g.lost[0].name, wolf.name);
});

test('먹이면 굶은 날이 0으로 돌아가고 체력이 회복된다', () => {
  const g = G.createGame({ seed: 3 });
  const wolf = G.animals(g)[0];
  nextDay(g, G.alive(g).filter((m) => m.id !== wolf.id).map((m) => m.id));
  nextDay(g);
  assert.equal(wolf.hungry, 0);
  assert.equal(G.maxHp(wolf), wolf.base.hp);
});

test('음식이 모자라면 더 먹일 수 없고, 먹인 만큼만 줄어든다', () => {
  const g = G.createGame({ seed: 4 });
  toDinner(g);
  g.food = 1; g.feed = new Set();
  assert.ok(G.toggleFeed(g, 'player'));
  assert.equal(G.toggleFeed(g, G.animals(g)[0].id), false);
  G.confirmDinner(g);
  assert.equal(g.food, 0);
});

test('밭: 심은 날 + 다음 날 물주기로 익고, 그다음 날 수확 (같은 날 두 번 밭일로 앞당길 수 없음)', () => {
  const g = G.createGame({ seed: 5 });
  G.farm(g);
  assert.ok(g.plots.every((p) => p.state === 'growing'));
  G.farm(g); // 같은 날 두 번째: 변화 없음
  assert.ok(g.plots.every((p) => p.water === 1));
  nextDay(g);
  G.farm(g);
  assert.ok(g.plots.every((p) => p.state === 'ripe' || p.state === 'empty'));
  const food = g.food;
  G.farm(g);
  assert.equal(g.food, food); // 익은 날 바로 수확은 안 됨
  nextDay(g);
  const before = g.food;
  const r = G.farm(g);
  assert.equal(g.food, before + r.harvested * FARM.food);
});

test('야생 동물에게 음식을 주면 동료가 된다', () => {
  const g = G.createGame({ seed: 6 });
  nextDay(g);
  assert.ok(g.wild);
  toDinner(g);
  g.food = 9;
  g.feed = new Set([...G.alive(g).map((m) => m.id), 'wild']);
  const n = G.alive(g).length;
  G.confirmDinner(g);
  assert.equal(G.alive(g).length, n + 1);
});

test('울타리가 부서지면 그림자가 밭을 밟고 집에서 음식을 훔친다', () => {
  const g = G.createGame({ seed: 7 });
  G.farm(g);
  toDinner(g);
  g.fence = 0;
  g.food = 20;
  g.feed = new Set(); // 아무도 먹이지 않아도 이날은 죽지 않음
  for (const m of G.alive(g)) m.hp = 1; // 지킬 힘이 없다
  G.confirmDinner(g);
  for (const m of G.alive(g)) { m.hp = 0; m.down = true; }
  finishNight(g);
  assert.equal(g.phase, 'dawn');
  assert.ok(g.night.stolen > 0);
  assert.ok(g.night.trampled > 0);
  assert.ok(G.alive(g).every((m) => m.hp >= 1)); // 밤에 쓰러져도 죽지는 않는다
});

test('7일째 밤을 넘기면 끝, 같은 시드는 같은 결과', () => {
  const run = (seed) => {
    const g = G.createGame({ seed });
    while (g.phase !== 'won' && g.phase !== 'over') {
      if (g.phase === 'day') G.fish(g);
      else if (g.phase === 'dinner') G.confirmDinner(g);
      else if (g.phase === 'night') G.advance(g, 100);
      else G.nextDay(g);
    }
    return { phase: g.phase, day: g.day, food: g.food, lost: g.lost.map((l) => l.name).join() };
  };
  const a = run(9);
  assert.deepEqual(a, run(9));
  assert.ok(a.phase === 'won' ? a.day === DAYS : true);
});
