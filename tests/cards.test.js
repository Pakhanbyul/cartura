// task-4 카드팩·보관함·직업 제작 (검증 기준 1~3, 검증 보고 시나리오)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { START_GOLD, PACKS, STORAGE_SIZE, SELL_PRICE, FIELD_LIMIT, TRAITS } from '../src/battle/config.js';

const byKind = (s, kind) => [...s.storage, ...s.waiting].filter((c) => c.kind === kind);

// ── 검증 기준 1: 카드팩 구매 ──
test('일반팩 10G에 3장, 잔액 내 반복 구매, 부족하면 막는다 (30→20→10→0)', () => {
  const s = B.createBattle({ seed: 1 });
  assert.equal(s.gold, START_GOLD);
  for (const g of [20, 10, 0]) {
    const before = s.gold;
    assert.equal(B.buyPack(s).length, PACKS.normal.size);
    assert.equal(s.gold, g);
    assert.equal(before - s.gold, PACKS.normal.price, '한 번에 한 번만 차감');
    s.storage = []; s.waiting = []; // 가격 경계만 보기 위해 보관함을 비운다
  }
  assert.equal(B.canBuy(s), false);
  assert.equal(B.buyPack(s), null);
  assert.equal(s.gold, 0);
  assert.equal(s.storage.length + s.waiting.length, 0, '실패 시 골드·카드 모두 그대로');
});

test('처음엔 일반팩만 판매한다. 상위팩은 시험 상태에서만 25G', () => {
  const s = B.createBattle({ seed: 2 });
  assert.equal(B.canBuy(s, 'premium'), false);
  assert.equal(B.buyPack(s, 'premium'), null);
  assert.equal(s.gold, START_GOLD);
  const t = B.createBattle({ seed: 2, test: { premium: true } });
  assert.equal(B.buyPack(t, 'premium').length, 3);
  assert.equal(t.gold, START_GOLD - 25);
});

test('개봉 카드는 사람(특성 하나)·무기·장비로 구별된다', () => {
  const s = B.createBattle({ seed: 3, gold: 1000 });
  for (let i = 0; i < 10; i++) {
    B.buyPack(s);
    for (const c of s.waiting.slice()) B.sell(s, c.id);
    for (const c of s.storage.slice()) {
      if (c.kind === 'person') assert.ok(TRAITS[c.trait]);
      else assert.ok(['weapon', 'gear'].includes(c.kind));
    }
    for (const c of s.storage.slice()) B.sell(s, c.id);
  }
});

test('상위팩은 좋은 특성 비율이 높다 (분포 기록)', () => {
  const rate = (type) => {
    const s = B.createBattle({ seed: 9, gold: 1e6, test: { premium: true } });
    let good = 0, persons = 0;
    for (let i = 0; i < 400; i++) {
      for (const c of B.buyPack(s, type)) {
        if (c.kind === 'person') { persons++; if (TRAITS[c.trait].good) good++; }
        B.sell(s, c.id);
      }
    }
    return good / persons;
  };
  const n = rate('normal'), p = rate('premium');
  assert.ok(n > 0.12 && n < 0.28, `normal=${n}`);
  assert.ok(p > 0.5 && p < 0.7, `premium=${p}`);
});

// ── 검증 기준 2: 직업 제작·배치·장착 ──
test('사람+무기 → 직업 카드 (특성 유지), 제작 전에 직업과 특성을 보여 준다', () => {
  const s = B.createBattle({ seed: 4, scenario: 'storage5' });
  const [person, sword] = s.storage; // 민첩한 사람, 검
  assert.deepEqual(B.craftPreview(s, person.id, sword.id), { card: 'A', job: '기사', trait: 'agile' });
  const job = B.craft(s, person.id, sword.id);
  assert.equal(job.kind, 'job');
  assert.equal(job.card, 'A');
  assert.equal(job.trait, 'agile');
  assert.equal(B.findCard(s, person.id), null);
  assert.equal(B.findCard(s, sword.id), null);
});

test('동일 재료 재사용·잘못된 조합은 거부한다', () => {
  const s = B.createBattle({ seed: 4, scenario: 'storage5' });
  const [person, sword, person2, bow, armor] = s.storage;
  assert.equal(B.craft(s, person.id, person.id), null);
  assert.equal(B.craft(s, person.id, person2.id), null, '사람+사람');
  assert.equal(B.craft(s, sword.id, person.id), null, '순서가 바뀌면 거부 (사람, 무기 순)');
  assert.equal(B.craft(s, person.id, armor.id), null, '장비는 제작 재료가 아님');
  assert.ok(B.craft(s, person.id, sword.id));
  assert.equal(B.craft(s, person.id, bow.id), null, '이미 쓴 사람');
  assert.equal(B.craft(s, person2.id, sword.id), null, '이미 쓴 무기');
});

test('배치하면 직업 카드 한 장이 영웅 한 명이 되고 특성이 능력치에 반영된다', () => {
  const s = B.createBattle({ seed: 4, scenario: 'storage5' });
  const job = B.craft(s, s.storage[0].id, s.storage[1].id); // 민첩 기사
  const n = B.fieldCount(s);
  const u = B.deploy(s, job.id);
  assert.equal(u.name, '기사');
  assert.equal(u.trait, 'agile');
  assert.equal(B.fieldCount(s), n + 1);
  assert.equal(B.findCard(s, job.id), null);
  assert.equal(B.deploy(s, job.id), null, '같은 카드 재배치 불가');
  assert.ok(B.stats(u).intervalMs < u.intervalMs, '민첩: 공격 속도 증가');
});

test('필드 만석이면 배치를 거부하고 카드를 보존한다', () => {
  const s = B.createBattle({ seed: 5, scenario: 'storage5' });
  while (B.fieldCount(s) < FIELD_LIMIT) s.allies.push({ ...s.allies[0], id: 9000 + s.allies.length });
  const job = B.craft(s, s.storage[0].id, s.storage[1].id);
  assert.equal(B.deploy(s, job.id), null);
  assert.ok(B.findCard(s, job.id), '카드 소실 없음');
  assert.equal(B.sell(s, job.id), true, '전장 만석에서도 판매로 정리 가능');
});

test('장비 착용: 능력치 반영, 기존 장비는 보관함으로 반환', () => {
  const s = B.createBattle({ seed: 6, scenario: 'storage5' });
  const u = s.allies[0];
  const armor = s.storage[4];
  const hp = u.maxHp;
  assert.equal(B.equip(s, armor.id, u.id), true);
  assert.equal(u.gear, 'armor');
  assert.equal(u.maxHp, hp + 30);
  assert.equal(B.findCard(s, armor.id), null);
  assert.equal(B.equip(s, armor.id, u.id), false, '같은 장비 재사용 불가');
  assert.equal(B.equip(s, s.storage[0].id, u.id), false, '사람 카드는 장착 불가');
  // 다른 장비로 교체하면 갑옷이 돌아온다
  s.storage.push({ id: 777, kind: 'gear', gear: 'ring' });
  assert.equal(B.equip(s, 777, u.id), true);
  assert.equal(u.gear, 'ring');
  assert.equal(u.maxHp, hp);
  assert.ok([...s.storage, ...s.waiting].some((c) => c.gear === 'armor'));
});

// ── 검증 기준 3: 보관 한도 ──
test('보고 시나리오: 5/6 개봉 → 대기 2 → 제작 → 대기 1 → 배치 → 대기 0, 6/6에서 전투 재개', () => {
  const s = B.createBattle({ seed: 7, scenario: 'storage5' });
  assert.equal(s.storage.length, 5);
  B.buyPack(s);
  assert.equal(s.storage.length, STORAGE_SIZE);
  assert.equal(s.waiting.length, 2);
  assert.equal(B.cardsToClear(s), 2);
  assert.equal(B.canStart(s), false);
  assert.equal(B.startBattle(s), false, '실제 전투 진입도 막는다');
  assert.equal(B.canBuy(s), false, '대기 중 추가 구매 잠시 막음');
  const job = B.craft(s, s.storage[0].id, s.storage[1].id);
  assert.equal(s.waiting.length, 1);
  assert.equal(B.cardsToClear(s), 1);
  assert.equal(B.startBattle(s), false);
  B.deploy(s, job.id);
  assert.equal(s.storage.length, STORAGE_SIZE);
  assert.equal(s.waiting.length, 0);
  assert.equal(B.cardsToClear(s), 0);
  assert.equal(B.startBattle(s), true, '6/6, 대기 0장 → 전투 가능');
});

test('5/6·대기 없음과 6/6·대기 없음은 전투 가능, 자동 판매 없음', () => {
  const s = B.createBattle({ seed: 8, scenario: 'storage5' });
  assert.equal(B.canStart(s), true);
  s.storage.push({ id: 500, kind: 'gear', gear: 'boots' });
  assert.equal(s.storage.length, 6);
  assert.equal(B.canStart(s), true);
  const gold = s.gold;
  run(s);
  function run() { B.startBattle(s); for (let i = 0; i < 800 && s.phase === 'battle'; i++) B.advance(s, 10); }
  assert.equal(s.storage.length, 6, '카드가 사라지지 않음');
  assert.ok(s.gold >= gold);
});

test('대기 카드 직접 판매로 잠금 해제, 판매·장착 후 다시 검사', () => {
  const s = B.createBattle({ seed: 7, scenario: 'storage5' });
  B.buyPack(s);
  const g = s.gold;
  B.sell(s, s.waiting[0].id);
  assert.equal(s.gold, g + SELL_PRICE);
  assert.equal(B.cardsToClear(s), 1);
  B.equip(s, s.storage.find((c) => c.kind === 'gear').id, s.allies[0].id); // 장착으로 1칸 확보
  assert.equal(B.cardsToClear(s), 0);
  assert.equal(B.canStart(s), true);
});

test('무기만 나와도 판매로 정리하고 골드 없이도 진행할 수 있다', () => {
  const s = B.createBattle({ seed: 1, gold: 0 });
  for (let i = 0; i < 7; i++) s.waiting.push({ id: 600 + i, kind: 'weapon', weapon: 'bow' });
  for (let i = 0; i < 6; i++) s.storage.push(s.waiting.shift());
  assert.equal(B.startBattle(s), false);
  B.sell(s, s.waiting[0].id);
  assert.equal(B.startBattle(s), true);
});
