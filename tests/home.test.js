// 2차 시제품: 숲가의 라쿤
import test from 'node:test';
import assert from 'node:assert/strict';
import * as G from '../src/home/game.js';
import { DAY_START, DAY_END, JOBS, CHOP, DISHES } from '../src/home/config.js';

const mk = (seed = 1) => G.createGame({ seed });
function night(g) { let n = 0; while (g.phase === 'night' && n++ < 3000) G.advance(g, 100); }
function passDay(g, feedAll = true) {
  if (g.phase === 'day') G.endDay(g);
  if (!feedAll) g.plan = {};
  else for (const m of G.alive(g)) { g.inv.fish += G.portions(m); G.setPlan(g, m.id, 'fish'); }
  G.confirmDinner(g);
  night(g);
  if (g.phase === 'dawn') G.nextDay(g);
}

test('일마다 시간과 기력이 든다, 해가 지면 저녁', () => {
  const g = mk();
  assert.equal(g.hour, DAY_START);
  G.work(g, 'chop');
  assert.equal(g.hour, DAY_START + JOBS.chop.hours);
  assert.equal(g.stamina, 100 - JOBS.chop.stamina);
  g.stamina = 5;
  assert.equal(G.canDo(g, 'chop'), '너무 지쳤다');
  assert.equal(G.work(g, 'chop'), null);
  g.stamina = 100; g.hour = DAY_END - 1;
  assert.equal(G.canDo(g, 'chop'), '해가 저문다');
  G.work(g, 'fish');
  assert.equal(g.phase, 'dinner');
});

test('벌목하면 땅이 넓어지고 목재, 깊은 숲에서는 꿀', () => {
  const g = mk();
  const before = G.cleared(g);
  G.work(g, 'chop');
  assert.equal(G.cleared(g), before + 1);
  assert.equal(g.inv.wood, 3 + CHOP.wood);
  for (const t of g.tiles) if (t.i < CHOP.honeyFrom && t.kind === 'tree') t.kind = 'empty';
  G.work(g, 'chop');
  assert.equal(g.inv.honey, 1);
});

test('밭을 일구려면 빈 땅이 필요하고, 밭이 많을수록 밭일이 힘들다', () => {
  const g = mk();
  G.work(g, 'till'); // 시작 빈 땅 1칸 (0번은 집)
  G.work(g, 'till');
  assert.match(G.canDo(g, 'till'), /빈 땅이 없다/);
  const c1 = G.jobCost(g, 'farm').stamina;
  g.stamina = 100; g.hour = 6;
  G.work(g, 'chop'); G.work(g, 'till');
  assert.ok(G.jobCost(g, 'farm').stamina > c1);
});

test('요리: 재료를 쓰고, 먹이면 효과(버프)가 붙는다', () => {
  const g = mk();
  G.work(g, 'cook', 'grilled');
  assert.equal(g.dishes.grilled, 1);
  G.endDay(g);
  g.plan = {};
  assert.ok(G.setPlan(g, 'player', 'dish:grilled'));
  G.confirmDinner(g);
  assert.equal(G.player(g).buff.atk, DISHES.grilled.buff.atk);
});

test('굶주림: 나는 3일, 동물은 2일', () => {
  const g = mk();
  const wolf = G.animals(g)[0];
  const others = () => { for (const m of G.alive(g)) if (m.id !== wolf.id) { g.inv.fish++; G.setPlan(g, m.id, 'fish'); } };
  G.endDay(g); g.plan = {}; others(); G.confirmDinner(g); night(g); G.nextDay(g);
  assert.equal(wolf.hungry, 1);
  G.endDay(g); g.plan = {}; others(); G.confirmDinner(g);
  assert.equal(wolf.alive, false);
  const h = mk(2);
  for (let i = 0; i < 2; i++) { G.endDay(h); h.plan = {}; G.confirmDinner(h); night(h); G.nextDay(h); }
  G.endDay(h); h.plan = {};
  assert.ok(G.dinnerPreview(h).gameOver);
  G.confirmDinner(h);
  assert.equal(h.phase, 'over');
});

test('길들이기: 좋아하는 요리를 정해진 횟수만큼 줘야 식구가 된다, 다른 것은 먹기만 한다', () => {
  const g = mk(3);
  passDay(g);
  const fox = g.wilds.find((w) => w.type === 'fox');
  assert.ok(fox);
  G.endDay(g); g.plan = {};
  g.inv.berry = 5;
  G.setPlan(g, fox.id, 'berry');
  G.confirmDinner(g);
  assert.equal(fox.progress, 0);
  night(g); G.nextDay(g);
  for (let i = 0; i < 2; i++) {
    G.endDay(g); g.plan = {};
    g.dishes.grilled++;
    assert.ok(G.setPlan(g, fox.id, 'dish:grilled'));
    for (const m of G.alive(g)) { g.inv.fish++; G.setPlan(g, m.id, 'fish'); }
    G.confirmDinner(g); night(g); if (g.phase === 'dawn') G.nextDay(g);
  }
  assert.ok(G.alive(g).some((m) => m.type === 'fox'));
});

test('구조: 다친 동물은 먹이고 추운 밤에 따뜻하게 재워야 회복해 식구가 된다', () => {
  const g = mk(4);
  passDay(g); passDay(g);
  const hog = g.wilds.find((w) => w.how === 'rescue');
  assert.ok(hog);
  // 동물 집 한 채
  g.tiles.find((t) => t.kind === 'empty' && t.i > 0).kind = 'den';
  for (let i = 0; i < 2; i++) {
    G.endDay(g); g.plan = {};
    g.inv.berry += 2; G.setPlan(g, hog.id, 'berry');
    for (const m of G.alive(g)) { g.inv.fish += G.portions(m); G.setPlan(g, m.id, 'fish'); }
    G.confirmDinner(g); night(g); if (g.phase === 'dawn') G.nextDay(g);
  }
  assert.ok(G.alive(g).some((m) => m.type === 'hedgehog'));
});

test('추위: 추위에 약한 식구가 추운 밤 밖에서 자면 떨고, 이틀 연속이면 잃는다', () => {
  const g = mk(5);
  while (g.day < 4) passDay(g);
  g.members.push({ ...G.animals(g)[0], id: 'h1', type: 'hedgehog', name: '시험', kind: '고슴도치', base: { hp: 70, atk: 7, portions: 1, range: 16, speed: 45, intervalMs: 900 }, hungry: 0, hp: 70, alive: true, buff: {}, chilled: false });
  passDay(g);
  const h = g.members.find((m) => m.id === 'h1');
  assert.equal(h.chilled, true);
  passDay(g);
  assert.equal(h.alive, false);
  assert.equal(g.lost.at(-1).cause, '추위');
});

test('같은 시드는 같은 결과', () => {
  const run = (seed) => {
    const g = mk(seed);
    while (g.phase !== 'won' && g.phase !== 'over') {
      if (g.phase === 'day') { if (!G.work(g, 'fish')) G.endDay(g); }
      else if (g.phase === 'dinner') G.confirmDinner(g);
      else if (g.phase === 'night') G.advance(g, 100);
      else G.nextDay(g);
    }
    return JSON.stringify({ p: g.phase, d: g.day, inv: g.inv, lost: g.lost });
  };
  assert.equal(run(11), run(11));
});
