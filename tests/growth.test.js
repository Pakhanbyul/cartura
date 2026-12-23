// task-4 전장 성장 필수 기능: 융합·흡수, 공용 스킬, 특성·장비 처리 (docs/specs/task-4.md)
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { START_GOLD, ABSORB_GAIN, COMMON_SLOTS, FUSIONS, SKILL_MAX_LEVEL, STORAGE_SIZE } from '../src/battle/config.js';

const run = (s, ms, step = 10) => { for (let t = 0; t < ms; t += step) B.advance(s, Math.min(step, ms - t)); };
const sturdy = (s) => { for (const u of [...s.allies, ...s.enemies]) { u.hp = u.maxHp = 1e6; } return s; };
const kp = (test = {}) => B.createBattle({ seed: 5, scenario: 'knightPriest', test });
const ally = (s, name) => B.living(s.allies).find((u) => u.name === name);
const select = (s, a, b) => { B.pickAlly(s, a.id); B.pickAlly(s, b.id); };
const skillIds = (u) => u.skills.map((k) => `${k.id}${k.level}`);

// ── 선택창 ──
test('아군 두 명을 차례로 고르면 선택창이 열리고 융합 결과는 ??로 숨긴다', () => {
  const s = kp();
  const k = ally(s, '기사'), p = ally(s, '사제');
  B.pickAlly(s, k.id);
  assert.equal(s.selection, null);
  B.pickAlly(s, p.id);
  assert.deepEqual({ a: s.selection.a, b: s.selection.b }, { a: k.id, b: p.id });
  const pv = B.selectionPreview(s);
  assert.deepEqual(pv.fusion, { possible: true, result: '??' });
  assert.ok(!JSON.stringify(pv.fusion).includes('성기사'));
  assert.equal(pv.absorb.kept.id, k.id);
  assert.deepEqual(pv.absorb.gain, ABSORB_GAIN);
  assert.deepEqual(pv.absorb.candidates.map((c) => c.id), ['regen']);
});

test('선택만으로는 아무것도 소모하지 않고, 취소 후 다시 골라도 ??이다', () => {
  const s = kp();
  const k = ally(s, '기사'), p = ally(s, '사제');
  const before = JSON.stringify(s.allies);
  select(s, k, p);
  assert.equal(B.cancelSelection(s), true);
  assert.equal(JSON.stringify(s.allies), before, '취소 시 손실 없음');
  assert.equal(s.gold, START_GOLD);
  select(s, k, p);
  assert.equal(B.selectionPreview(s).fusion.result, '??');
});

test('같은 영웅을 다시 누르면 선택이 풀리고, 동일 개체로는 선택창이 열리지 않는다', () => {
  const s = kp();
  const k = ally(s, '기사');
  B.pickAlly(s, k.id);
  B.pickAlly(s, k.id);
  assert.deepEqual(s.picks, []);
  assert.equal(s.selection, null);
});

test('융합 불가 조합은 이유를 보여 주고 흡수·취소는 가능하다', () => {
  const s = B.createBattle({ seed: 2, scenario: 'fullSlots' });
  const priests = B.living(s.allies).filter((u) => u.name === '사제');
  select(s, priests[0], priests[1]);
  const pv = B.selectionPreview(s);
  assert.equal(pv.fusion.possible, false);
  assert.match(pv.fusion.reason, /같은 직업/);
  assert.equal(B.fuse(s), false);
  assert.equal(B.absorb(s), true);
});

test('선택창이나 교체 선택 중에는 전투를 시작할 수 없다', () => {
  const s = kp();
  select(s, ally(s, '기사'), ally(s, '사제'));
  assert.equal(B.startBattle(s), false);
  B.cancelSelection(s);
  assert.equal(B.startBattle(s), true);
});

test('준비 외 입력, 사망·소모 대상은 판정에서 거부한다', () => {
  const s = kp();
  const k = ally(s, '기사'), p = ally(s, '사제'), c = ally(s, '궁수');
  B.startBattle(sturdy(s));
  assert.equal(B.pickAlly(s, k.id), false, '전투 중 선택 불가');
  run(s, 7000);
  c.alive = false;
  assert.equal(B.pickAlly(s, c.id), false, '사망 대상');
  select(s, k, p);
  p.alive = false; // 선택창이 열린 뒤 대상이 사라진 경우
  assert.equal(B.fuse(s), false);
  assert.equal(B.absorb(s), false);
});

// ── 융합 ──
test('기사+사제 융합: 성기사 1명, 공용 2/3, 실행 후 공개, 재료 소모', () => {
  const s = kp({ mutation: 'off' });
  const k = ally(s, '기사'), p = ally(s, '사제');
  select(s, k, p);
  assert.equal(B.fuse(s), true);
  assert.equal(B.fuse(s), false, '연타해도 한 번만');
  assert.ok(k.consumed && p.consumed && !k.alive && !p.alive);
  const f = ally(s, '성기사');
  assert.ok(f);
  assert.equal(f.kind, 'fused');
  assert.equal(f.skills.length, 2);
  assert.equal(f.slots, 3);
  assert.ok(['strike', 'regen'].includes(f.skills[0].id), '첫 스킬은 재료의 공용 스킬 중');
  assert.notEqual(f.skills[1].id, f.skills[0].id);
  assert.ok(FUSIONS.AB.pool.includes(f.skills[1].id), '둘째는 새 직업 목록에서');
  assert.ok(f.skills.every((x) => x.level === 1));
  assert.ok(f.heal > 0 && f.atk > 0, '공격과 회복이 가능');
  assert.equal(s.lastResult.name, '성기사');
  assert.equal(s.lastResult.mutant, false);
  assert.equal(B.living(s.allies).length, 2);
});

test('돌연변이 융합은 공용 2/4로 시작한다', () => {
  const s = kp({ mutation: 'on' });
  select(s, ally(s, '기사'), ally(s, '사제'));
  B.fuse(s);
  const f = ally(s, '성기사');
  assert.equal(f.kind, 'mutant');
  assert.equal(f.skills.length, 2);
  assert.equal(f.slots, COMMON_SLOTS.mutant);
  assert.equal(s.lastResult.mutant, true);
});

test('융합 영웅은 체력 비율을 유지하고 다시 융합할 수 없다', () => {
  const s = kp({ mutation: 'off' });
  const k = ally(s, '기사'), p = ally(s, '사제');
  k.hp = k.maxHp / 2; p.hp = p.maxHp / 2;
  select(s, k, p);
  B.fuse(s);
  const f = ally(s, '성기사');
  assert.equal(f.hp, Math.round(f.maxHp / 2));
  select(s, f, ally(s, '궁수'));
  const pv = B.selectionPreview(s);
  assert.equal(pv.fusion.possible, false);
  assert.match(pv.fusion.reason, /융합 영웅/);
});

test('융합 영웅이 전투에서 공격과 회복을 모두 한다', () => {
  const s = kp({ mutation: 'off' });
  select(s, ally(s, '기사'), ally(s, '사제'));
  B.fuse(s);
  const f = ally(s, '성기사');
  B.startBattle(s);
  run(s, 3000, 5);
  const c = ally(s, '궁수');
  c.hp = c.maxHp = 1e6; c.hp = 1; // 회복 대상 (안 죽게 최대 체력 크게)
  const hpBefore = s.enemies.reduce((t, e) => t + e.hp, 0);
  const kinds = new Set();
  for (let t = 0; t < 4000 && s.phase === 'battle'; t += 5) {
    B.advance(s, 5);
    for (const x of s.pending) if (x.source === f.id) kinds.add(x.kind);
  }
  assert.ok(s.enemies.reduce((t, e) => t + e.hp, 0) < hpBefore);
  assert.ok(kinds.has('heal'), '성기사가 다친 아군을 회복');
  assert.ok(c.hp > 1);
});

// ── 흡수 ──
test('흡수 계승 성공: 사제 1회 소모, 기사 공격력 +3, 재생 Lv1 추가(2/2)', () => {
  const s = kp({ inherit: 'on' });
  const k = ally(s, '기사'), p = ally(s, '사제');
  const atk = k.atk;
  select(s, k, p);
  assert.equal(B.absorb(s), true);
  assert.equal(B.absorb(s), false, '연타해도 한 번만');
  assert.ok(p.consumed);
  assert.equal(k.atk, atk + 3);
  assert.deepEqual(skillIds(k), ['strike1', 'regen1']);
  assert.equal(s.lastResult.outcome, 'added');
  assert.equal(k.name, '기사', '직업 유지');
  assert.equal(k.unique, '방패 돌진', '고유 스킬 유지');
});

test('흡수 계승 실패: 사제 1회 소모, 기사 공격력 +3, 스킬 변화 없음', () => {
  const s = kp({ inherit: 'off' });
  const k = ally(s, '기사'), p = ally(s, '사제');
  const atk = k.atk;
  select(s, k, p);
  B.absorb(s);
  assert.ok(p.consumed);
  assert.equal(B.living(s.allies).filter((u) => u.name === '사제').length, 0);
  assert.equal(k.atk, atk + 3);
  assert.deepEqual(skillIds(k), ['strike1']);
  assert.equal(s.lastResult.outcome, 'failed');
});

test('흡수는 체력 비율을 유지하며 최대 체력이 오른다', () => {
  const s = kp({ inherit: 'off' });
  const k = ally(s, '기사');
  k.hp = k.maxHp / 2;
  select(s, k, ally(s, '사제'));
  B.absorb(s);
  assert.equal(k.baseHp, 160 + ABSORB_GAIN.maxHp);
  assert.equal(k.hp, Math.round(k.maxHp / 2));
});

test('융합 후 새 공용 스킬 흡수: 성공 3/3, 실패 2/3', () => {
  for (const [mode, n] of [['on', 3], ['off', 2]]) {
    const s = kp({ mutation: 'off', inherit: mode });
    select(s, ally(s, '기사'), ally(s, '사제'));
    B.fuse(s);
    const f = ally(s, '성기사');
    select(s, f, ally(s, '궁수')); // 궁수의 집중은 성기사에게 없는 스킬
    B.absorb(s);
    assert.equal(f.skills.length, n, mode);
    assert.equal(f.slots, 3);
  }
});

test('가득 찬 칸: 새 스킬 계승 성공 시 교체 또는 포기, 선택 중 전투 불가', () => {
  for (const choice of [0, null]) {
    const s = B.createBattle({ seed: 2, scenario: 'fullSlots', test: { inherit: 'on' } });
    const [k, p1] = B.living(s.allies);
    const atk = k.atk;
    select(s, k, p1); // 사제 [재생, 철벽3 최대] → 후보는 재생뿐
    assert.deepEqual(B.selectionPreview(s).absorb.candidates.map((c) => c.id), ['regen']);
    B.absorb(s);
    assert.equal(s.lastResult.outcome, 'choose');
    assert.ok(s.pendingInherit);
    assert.equal(B.startBattle(s), false);
    assert.equal(B.buyPack(s), null);
    assert.equal(B.resolveInherit(s, choice), true);
    assert.equal(s.pendingInherit, null);
    assert.equal(k.atk, atk + 3, '포기해도 능력치 상승 유지');
    assert.ok(p1.consumed, '포기해도 재료 소모 유지');
    if (choice === 0) assert.deepEqual(skillIds(k), ['regen1', 'guard3']);
    else assert.deepEqual(skillIds(k), ['strike1', 'guard3']);
    assert.equal(B.startBattle(s), true);
  }
});

test('중복 스킬은 칸이 가득 차도 레벨이 오른다', () => {
  const s = B.createBattle({ seed: 2, scenario: 'fullSlots', test: { inherit: 'on' } });
  const [k, , p2] = B.living(s.allies);
  select(s, k, p2); // 사제 [강타1]
  B.absorb(s);
  assert.equal(s.lastResult.outcome, 'levelUp');
  assert.deepEqual(skillIds(k), ['strike2', 'guard3']);
  assert.equal(s.pendingInherit, null);
});

test('최대 레벨 스킬은 후보에서 빠지고, 후보가 없으면 능력치만 오른다고 미리 표시한다', () => {
  const s = B.createBattle({ seed: 2, scenario: 'fullSlots', test: { inherit: 'on' } });
  const [k, , , p3] = B.living(s.allies);
  assert.equal(B.skillLevel(k, 'guard'), SKILL_MAX_LEVEL);
  select(s, k, p3); // 사제 [철벽1] → 기사 철벽 Lv3
  const pv = B.selectionPreview(s);
  assert.deepEqual(pv.absorb.candidates, []);
  assert.match(pv.absorb.note, /능력치만/);
  const atk = k.atk;
  B.absorb(s);
  assert.equal(s.lastResult.outcome, 'none');
  assert.equal(k.atk, atk + 3);
  assert.deepEqual(skillIds(k), ['strike1', 'guard3']);
});

test('소모된 영웅의 예약 공격과 그를 노린 예약 공격은 처리되지 않는다', () => {
  const s = kp({ inherit: 'off' });
  B.startBattle(sturdy(s));
  const p = ally(s, '사제');
  // 구간이 끝나는 순간 공중에 있는 예약을 만든다
  s.pending.push({ at: s.clock + 7300, source: p.id, target: s.enemies[0].id, kind: 'damage', amount: 999 });
  s.pending.push({ at: s.clock + 7300, source: s.enemies[0].id, target: p.id, kind: 'damage', amount: 999 });
  run(s, 7000);
  select(s, ally(s, '기사'), p);
  B.absorb(s);
  assert.equal(s.pending.some((x) => x.source === p.id || x.target === p.id), false);
  const hp = s.enemies[0].hp;
  B.startBattle(s);
  run(s, 400);
  assert.ok(hp - s.enemies[0].hp < 999);
});

test('이전 턴에 열린 선택은 다음 턴에 실행되지 않는다', () => {
  const s = kp();
  select(s, ally(s, '기사'), ally(s, '사제'));
  s.selection.turn = s.turn - 1; // 이전 턴 입력이 남아 있는 상황
  assert.equal(B.fuse(s), false);
  assert.equal(B.absorb(s), false);
  assert.equal(B.living(s.allies).length, 3);
});

test('융합·흡수 변화는 해당 회차에만 적용된다 (다시 시험 시 초기화)', () => {
  const s = kp({ mutation: 'off' });
  select(s, ally(s, '기사'), ally(s, '사제'));
  B.fuse(s);
  s.phase = 'defeat';
  const next = B.restart(s, 5);
  assert.deepEqual(B.living(next.allies).map((u) => u.name), ['기사', '사제', '궁수']);
});

test('돌연변이 확률 무작위 모드는 대략 10%', () => {
  let mut = 0;
  for (let seed = 1; seed <= 1000; seed++) {
    const s = B.createBattle({ seed, scenario: 'knightPriest' });
    select(s, ally(s, '기사'), ally(s, '사제'));
    B.fuse(s);
    if (s.lastResult.mutant) mut++;
  }
  assert.ok(mut > 70 && mut < 130, `mut=${mut}`);
});

// ── 특성·장비 (시험용 가정) ──
test('일반 영웅은 공용 스킬 1/2로 배치된다', () => {
  const s = B.createBattle({ seed: 4, scenario: 'storage5' });
  const job = B.craft(s, s.storage[0].id, s.storage[1].id);
  const u = B.deploy(s, job.id);
  assert.equal(u.skills.length, 1);
  assert.equal(u.slots, COMMON_SLOTS.normal);
  assert.ok(u.pool.includes(u.skills[0].id));
});

test('선택창에 남을 특성과 돌려받을 장비를 표시한다', () => {
  const s = B.createBattle({ seed: 2, scenario: 'gearReturn' });
  const [k, p] = B.living(s.allies);
  select(s, k, p);
  const pv = B.selectionPreview(s);
  assert.equal(pv.keepTrait, 'brave');
  assert.equal(pv.keepGear, 'ring');
  assert.equal(pv.returnGear, 'armor');
  assert.equal(pv.returnOverflow, true, '보관함 6/6이라 반환 장비가 넘친다');
});

test('융합: 첫 영웅의 특성·장비 유지, 둘째 장비는 반환되어 보관 한도를 다시 검사한다', () => {
  const s = B.createBattle({ seed: 2, scenario: 'gearReturn', test: { mutation: 'off' } });
  const [k, p] = B.living(s.allies);
  select(s, k, p);
  assert.equal(B.fuse(s), true);
  const f = ally(s, '성기사');
  assert.equal(f.trait, 'brave');
  assert.equal(f.gear, 'ring');
  assert.equal(s.storage.length, STORAGE_SIZE);
  assert.deepEqual(s.waiting.map((c) => c.gear), ['armor'], '넘친 장비는 대기');
  assert.equal(B.cardsToClear(s), 1);
  assert.equal(B.startBattle(s), false, '정리 전 전투 잠금');
  assert.equal(B.sell(s, s.storage[0].id), true);
  assert.equal(B.cardsToClear(s), 0, '판매하면 대기 장비가 자동으로 들어가고 잠금 해제');
  assert.equal(B.startBattle(s), true);
});

test('흡수: 첫 영웅의 특성·장비 유지, 둘째 장비 반환, 영구 카드는 건드리지 않는다', () => {
  const s = B.createBattle({ seed: 2, scenario: 'gearReturn', test: { inherit: 'on' } });
  const [k, p] = B.living(s.allies);
  B.sell(s, s.storage[0].id); // 5/6로 만들어 반환 장비가 보관함에 들어가게
  select(s, k, p);
  B.absorb(s);
  assert.equal(k.trait, 'brave');
  assert.equal(k.gear, 'ring');
  assert.equal(s.storage.length, STORAGE_SIZE);
  assert.equal(s.waiting.length, 0);
  assert.ok(s.storage.some((c) => c.kind === 'gear' && c.gear === 'armor'));
  assert.deepEqual(skillIds(k), ['strike1', 'regen1']);
});

test('같은 팩 순서에서 두 영웅 유지·융합·흡수 결과를 각각 비교할 수 있다', () => {
  const runWith = (choice) => {
    const s = B.createBattle({ seed: 33, scenario: 'knightPriest', test: { mutation: 'off', inherit: 'off' } });
    if (choice !== 'keep') {
      select(s, ally(s, '기사'), ally(s, '사제'));
      choice === 'fuse' ? B.fuse(s) : B.absorb(s);
    }
    const pack = B.buyPack(s).map(B.cardLabel);
    return { pack, field: B.living(s.allies).map((u) => u.name) };
  };
  const keep = runWith('keep'), fuse = runWith('fuse'), abs = runWith('absorb');
  assert.deepEqual(keep.field, ['기사', '사제', '궁수']);
  assert.deepEqual(fuse.field, ['성기사', '궁수']);
  assert.deepEqual(abs.field, ['기사', '궁수']);
  assert.deepEqual(fuse.pack, keep.pack, '융합해도 팩 순서 동일');
  assert.deepEqual(abs.pack, keep.pack, '흡수해도 팩 순서 동일');
});
