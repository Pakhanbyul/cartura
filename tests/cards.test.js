// task-4 1단계: 카드팩 가격·개봉 분포·보관함·직업 제작·배치 검증
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { CAPACITY, STORAGE_SIZE, START_GOLD, VICTORY_GOLD, BASE_TRAITS, ADVANCED_TRAITS } from '../src/battle/config.js';

const ids = (list) => list.map((c) => c.id);
const byKind = (s, kind) => [...s.storage, ...s.waiting].filter((c) => c.kind === kind);
const clearAll = (s) => { for (const c of [...s.storage, ...s.waiting]) B.sell(s, c.id); };

test('일반팩 가격은 구매마다 +2G: 30G → 10G, 12G 구매 → 8G, 다음 가격 14G', () => {
  const s = B.createBattle({ seed: 1, scenario: 'fullField' });
  clearAll(s);
  const gold = s.gold;
  assert.equal(B.price(s), 10);
  assert.ok(B.buyPack(s)); clearAll(s);
  assert.equal(B.price(s), 12);
  assert.ok(B.buyPack(s));
  assert.equal(s.gold, gold - 22 + 3, '판매 3G 포함');
  assert.equal(B.price(s), 14);
});

test('시작 30G에서 10G·12G 구매 후 8G, 다음 가격 14G (판매 없이)', () => {
  const s = B.createBattle({ seed: 2 });
  s.storage = []; s.waiting = []; // 보관함을 비워 구매가 대기에 막히지 않게 한다
  assert.equal(s.gold, START_GOLD);
  B.buyPack(s);
  s.storage = []; s.waiting = [];
  B.buyPack(s);
  assert.equal(s.gold, 8);
  assert.equal(B.price(s), 14);
  assert.equal(B.canBuy(s), false, '잔액 부족');
});

test('거절된 구매(잔액 부족·대기 중)는 차감·가격 인상·개봉이 없다', () => {
  const s = B.createBattle({ seed: 3, scenario: 'price8' });
  assert.equal(B.buyPack(s), null);
  assert.deepEqual([s.gold, B.price(s), s.storage.length], [8, 10, 0]);
  const t = B.createBattle({ seed: 3, scenario: 'storage5' });
  B.buyPack(t); // 5/6 + 3장 → 대기 2
  assert.equal(t.waiting.length, 2);
  const [g, p] = [t.gold, B.price(t)];
  assert.equal(B.buyPack(t), null);
  assert.deepEqual([t.gold, B.price(t), t.waiting.length], [g, p, 2]);
});

test('판매·재배치로 구매 횟수가 초기화되지 않는다', () => {
  const s = B.createBattle({ seed: 4 });
  B.buyPack(s);
  B.sell(s, s.storage[0].id);
  B.moveUnit(s, B.heroes(s)[0].id, { c: 0, r: 0 });
  assert.equal(B.price(s), 12);
});

test('상위팩은 시험 상태에서만 판매, 첫 가격 25G에 종류별로 따로 오른다', () => {
  const s = B.createBattle({ seed: 5, test: { premium: false } });
  assert.equal(B.canBuy(s, 'premium'), false);
  s.test.premium = true;
  s.gold = 100;
  assert.equal(B.price(s, 'premium'), 25);
  B.buyPack(s, 'premium');
  clearAll(s);
  assert.equal(B.price(s, 'premium'), 27);
  assert.equal(B.price(s, 'normal'), 10);
});

test('잔액 8G에서 승리 10G → 다음 스테이지 18G, 일반팩 다시 10G', () => {
  const s = B.createBattle({ seed: 6, scenario: 'price8' });
  s.bought.normal = 3; // 앞서 세 번 샀다고 가정
  B.startBattle(s);
  while (s.phase !== 'doors' && s.phase !== 'defeat') B.advance(s, 100);
  assert.equal(s.phase, 'doors');
  B.chooseDoor(s, 1);
  B.nextStage(s);
  assert.equal(s.gold, 8 + VICTORY_GOLD);
  assert.equal(B.price(s), 10);
});

test('장당 독립 추첨: 장비 > 무기 > 사람, 사람 약 20%', () => {
  const s = B.createBattle({ seed: 7 });
  const n = { gear: 0, weapon: 0, person: 0 };
  for (let i = 0; i < 1000; i++) {
    s.gold = 1e6; s.storage = []; s.waiting = [];
    for (const c of B.buyPack(s)) n[c.kind]++;
  }
  const total = 3000;
  assert.ok(n.gear > n.weapon && n.weapon > n.person);
  assert.ok(Math.abs(n.person / total - 0.2) < 0.03, `사람 ${n.person / total}`);
  assert.ok(Math.abs(n.gear / total - 0.45) < 0.03);
});

test('해금 전에는 기본 3종만, 해금 후 고급 특성이 후보에 들어가고 상위팩이 더 자주 준다', () => {
  const traits = (unlocked, type) => {
    const s = B.createBattle({ seed: 8, test: { unlocked, premium: true } });
    const out = [];
    for (let i = 0; i < 1500; i++) {
      s.gold = 1e6; s.storage = []; s.waiting = [];
      for (const c of B.buyPack(s, type)) if (c.kind === 'person') out.push(c.trait);
    }
    return out;
  };
  for (const type of ['normal', 'premium']) {
    assert.ok(traits([], type).every((t) => BASE_TRAITS.includes(t)), `${type} 잠긴 특성 미등장`);
  }
  const adv = (list) => list.filter((t) => ADVANCED_TRAITS.includes(t)).length / list.length;
  const normal = adv(traits(ADVANCED_TRAITS, 'normal'));
  const premium = adv(traits(ADVANCED_TRAITS, 'premium'));
  assert.ok(normal > 0.08 && normal < 0.22, `일반 ${normal}`);
  assert.ok(premium > 0.4 && premium < 0.6, `상위 ${premium}`);
});

test('해금해도 같은 시드의 카드 종류 순서는 같다 (비교 시험)', () => {
  const kinds = (unlocked) => {
    const s = B.createBattle({ seed: 9, test: { unlocked } });
    s.gold = 1e6;
    const out = [];
    for (let i = 0; i < 20; i++) { s.storage = []; s.waiting = []; out.push(...B.buyPack(s).map((c) => c.kind)); }
    return out;
  };
  assert.deepEqual(kinds([]), kinds(ADVANCED_TRAITS));
});

test('일반팩 장비는 일반 등급, 상위팩은 상위 등급이 나올 수 있다', () => {
  const grades = (type) => {
    const s = B.createBattle({ seed: 10, test: { premium: true } });
    const out = [];
    for (let i = 0; i < 500; i++) { s.gold = 1e6; s.storage = []; s.waiting = []; for (const c of B.buyPack(s, type)) if (c.kind === 'gear') out.push(c.grade); }
    return out;
  };
  assert.ok(grades('normal').every((g) => g === 0));
  assert.ok(grades('premium').some((g) => g > 0));
});

test('사람+무기 → 직업 카드: 양방향 가능, 특성 유지, 재료 재사용 불가', () => {
  for (const reverse of [false, true]) {
    const s = B.createBattle({ seed: 11, scenario: 'storage5' });
    const [p, w] = s.storage; // 민첩한 사람, 검
    const pv = reverse ? B.combinePreview(s, w.id, p.id) : B.combinePreview(s, p.id, w.id);
    assert.equal(pv.result, '민첩한 기사 카드');
    const job = reverse ? B.combine(s, w.id, p.id) : B.combine(s, p.id, w.id);
    assert.equal(job.kind, 'job');
    assert.equal(job.trait, 'agile');
    assert.equal(B.combine(s, p.id, w.id), null, '이미 쓴 재료');
    assert.equal(B.findCard(s, p.id), null);
  }
});

test('1단계 미지원 조합과 자기 자신은 거부하고 아무것도 소모하지 않는다', () => {
  const s = B.createBattle({ seed: 12, scenario: 'storage5' });
  const [p, w, p2, w2] = s.storage;
  assert.equal(B.combinePreview(s, p.id, p.id).ok, false);
  assert.equal(B.combinePreview(s, w.id, w2.id).ok, false);
  assert.equal(B.combinePreview(s, p.id, p2.id).ok, false);
  assert.equal(B.combine(s, w.id, w2.id), null);
  assert.equal(s.storage.length, 5);
});

test('사람+장비 → 장비를 지닌 사람 → 직업 카드 → 배치하면 영웅 장비 칸으로 (중복 적용 없음)', () => {
  const s = B.createBattle({ seed: 13, scenario: 'storage5' });
  const [p, w, , , armor] = s.storage;
  const holder = B.combine(s, armor.id, p.id);
  assert.deepEqual(holder.gear, { gear: 'armor', grade: 0 });
  assert.equal(s.storage.length, 4);
  const job = B.combine(s, w.id, p.id);
  assert.deepEqual(job.gear, { gear: 'armor', grade: 0 });
  const u = B.deploy(s, job.id, { c: 3, r: 0 });
  assert.deepEqual(u.gear, { gear: 'armor', grade: 0 });
  assert.equal(u.maxHp, 160 + 30, '갑옷 한 번만');
  assert.equal(byKind(s, 'gear').length, 0);
});

test('장비를 지닌 사람에게 다른 장비를 주면 기존 장비는 보관함으로', () => {
  const s = B.createBattle({ seed: 14, scenario: 'gearReturn' });
  const [p] = s.storage;
  const [boots, ring] = byKind(s, 'gear');
  B.combine(s, boots.id, p.id);
  B.combine(s, ring.id, p.id);
  assert.equal(B.findCard(s, p.id).gear.gear, 'ring');
  assert.ok(byKind(s, 'gear').some((g) => g.gear === 'boots'));
});

test('격자 배치: 빈칸만, 수용량 5명 초과 시 카드 보존, 지휘자는 수용량 밖', () => {
  const s = B.createBattle({ seed: 15, scenario: 'fullField' });
  assert.equal(B.heroCount(s), CAPACITY);
  assert.equal(s.allies.length, CAPACITY + 1);
  const [p, w] = s.storage;
  const job = B.combine(s, p.id, w.id);
  assert.equal(B.deploy(s, job.id, { c: 6, r: 3 }), null);
  assert.ok(B.findCard(s, job.id), '카드 보존');
  // 기존 5명은 재배치 가능
  assert.equal(B.moveUnit(s, B.heroes(s)[0].id, { c: 6, r: 3 }), true);
  const t = B.createBattle({ seed: 15, scenario: 'storage5' });
  const j2 = B.combine(t, t.storage[0].id, t.storage[1].id);
  const occupied = B.heroes(t)[0].home;
  assert.equal(B.deploy(t, j2.id, occupied), null, '찬 칸 거부');
  assert.equal(B.deploy(t, j2.id, { c: 9, r: 0 }), null, '격자 밖 거부');
  assert.ok(B.deploy(t, j2.id, { c: 2, r: 2 }));
});

test('빈 곳 드롭은 가장 가까운 빈칸, 영역 밖은 null', () => {
  const s = B.createBattle({ seed: 16 });
  const p = B.cellPos({ c: 3, r: 2 });
  assert.deepEqual(B.nearestEmpty(s, p.x + 3, p.y - 4), { c: 3, r: 2 });
  const k = B.heroes(s)[0];
  const q = B.cellPos(k.home);
  assert.notDeepEqual(B.nearestEmpty(s, q.x, q.y), k.home, '찬 칸은 건너뛴다');
  assert.equal(B.nearestEmpty(s, 330, 150), null);
  assert.equal(B.nearestEmpty(s, 60, 20), null);
});

test('탭 두 번으로 위치 교환 (만석에서도), 같은 유닛 다시 탭은 해제', () => {
  const s = B.createBattle({ seed: 17, scenario: 'fullField' });
  const [a, b] = B.heroes(s);
  const [ha, hb] = [{ ...a.home }, { ...b.home }];
  B.tapUnit(s, a.id); B.tapUnit(s, a.id);
  assert.deepEqual(s.picks, []);
  B.tapUnit(s, a.id); B.tapUnit(s, b.id);
  assert.deepEqual([a.home, b.home], [hb, ha]);
  const gold = s.gold, cards = ids(s.storage);
  B.swapUnits(s, B.commander(s).id, a.id);
  assert.deepEqual([s.gold, ids(s.storage)], [gold, cards], '위치 변경 시 카드·골드 보존');
});

test('검증 보고: 5/6에서 3장 개봉 → 대기 2 → 제작 → 대기 1 → 배치 → 대기 0, 6/6에서 전투', () => {
  const s = B.createBattle({ seed: 18, scenario: 'storage5' });
  B.buyPack(s);
  assert.deepEqual([s.storage.length, s.waiting.length, B.cardsToClear(s), B.canStart(s)], [STORAGE_SIZE, 2, 2, false]);
  assert.equal(B.startBattle(s), false);
  assert.equal(s.phase, 'prep');
  const job = B.combine(s, s.storage[0].id, s.storage[1].id);
  assert.equal(s.waiting.length, 1);
  assert.ok(B.deploy(s, job.id));
  assert.deepEqual([s.storage.length, s.waiting.length, B.canStart(s)], [STORAGE_SIZE, 0, true]);
  assert.equal(B.startBattle(s), true);
});

test('5/6·6/6 대기 없음은 전투 가능, 자동 판매 없음', () => {
  const s = B.createBattle({ seed: 19, scenario: 'storage5' });
  assert.equal(B.canStart(s), true);
  s.storage.push({ id: 999, kind: 'weapon', weapon: 'bow' });
  assert.equal(B.canStart(s), true);
  assert.equal(s.storage.length, 6);
});

test('영웅 장비 교체: 기존 장비는 보관함으로 돌아오고 카드 수는 그대로', () => {
  const s = B.createBattle({ seed: 20, scenario: 'gearReturn' });
  const knight = B.heroes(s)[0];
  const boots = byKind(s, 'gear').find((g) => g.gear === 'boots');
  const total = s.storage.length + s.waiting.length;
  assert.equal(B.equip(s, boots.id, knight.id), true);
  assert.equal(knight.gear.gear, 'boots');
  assert.ok(byKind(s, 'gear').some((g) => g.gear === 'ring'), '반지 반환');
  assert.equal(s.storage.length + s.waiting.length, total);
  assert.equal(B.equip(s, boots.id, knight.id), false, '이미 쓴 장비 카드');
  assert.equal(B.equip(s, byKind(s, 'gear')[0].id, B.commander(s).id), false, '지휘자는 장착 대상 아님');
});

test('무기만 남고 골드 0이어도 판매로 정리해 전투를 진행할 수 있다', () => {
  const s = B.createBattle({ seed: 21, scenario: 'storage5', gold: 0 });
  for (let i = 0; i < 3; i++) s.waiting.push({ id: 900 + i, kind: 'weapon', weapon: 'bow' });
  s.storage.push({ id: 950, kind: 'weapon', weapon: 'bow' });
  assert.equal(B.canStart(s), false);
  while (s.waiting.length) B.sell(s, s.waiting[0].id);
  assert.equal(B.canStart(s), true);
});
