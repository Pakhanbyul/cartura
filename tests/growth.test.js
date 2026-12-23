// task-4 1단계: 영웅 합성(흡수·융합·돌연변이 단일 추첨)과 계승 검증
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { HEROES, FUSIONS, SYNTH_ODDS, ABSORB_GAIN, COMMON_SLOTS, SKILL_MAX_LEVEL } from '../src/battle/config.js';

const kp = (test = {}) => B.createBattle({ seed: 1, scenario: 'knightPriest', test });
const [knightOf, priestOf, archerOf] = [0, 1, 2].map((i) => (s) => B.heroes(s)[i]);
const synth = (s, sac, inh) => { assert.equal(B.openSynth(s, sac.id, inh.id), true); return B.confirmSynth(s); };

test('모든 영웅 조합의 확률: 각각 0 이상, 합계 100, 융합 < 흡수', () => {
  const cards = [...Object.keys(HEROES), ...Object.keys(FUSIONS)];
  const unit = (card) => ({ card, kind: HEROES[card] ? 'normal' : 'fused' });
  for (const a of cards) for (const b of cards) {
    const o = B.synthOdds(unit(a), unit(b));
    assert.ok(B.validOdds(o), `${a}+${b} ${JSON.stringify(o)}`);
    assert.deepEqual(o, B.synthOdds(unit(b), unit(a)), '순서 무관');
  }
  for (const o of Object.values(SYNTH_ODDS)) assert.ok(B.validOdds(o));
  assert.equal(B.validOdds({ absorb: 45, fuse: 45, mutant: 10 }), false, '동률 거부');
  assert.equal(B.validOdds({ absorb: 30, fuse: 60, mutant: 10 }), false, '역전 거부');
  assert.equal(B.validOdds({ absorb: 70, fuse: 35, mutant: -5 }), false, '음수 거부');
  assert.equal(B.validOdds({ absorb: 60, fuse: 30, mutant: 5 }), false, '합계 100 아님');
});

test('합성 창: 결과 유형별 확률 공개, 융합 직업은 숨김, 남는 특성·장비 표시', () => {
  const s = kp();
  B.openSynth(s, priestOf(s).id, knightOf(s).id);
  const pv = B.synthPreview(s);
  assert.equal(pv.inheritor.name, '기사');
  assert.equal(pv.sacrifice.name, '사제');
  assert.deepEqual(pv.odds, { absorb: 60, fuse: 35, mutant: 5 });
  assert.equal(pv.keepTrait, 'sturdy');
  assert.equal(JSON.stringify(pv).includes('성기사'), false, '융합 결과 비공개');
});

test('같은 직업은 흡수 100%', () => {
  const s = B.createBattle({ seed: 1, scenario: 'fullSlots' });
  const [, p1, p2] = B.heroes(s);
  B.openSynth(s, p2.id, p1.id);
  assert.deepEqual(B.synthPreview(s).odds, { absorb: 100, fuse: 0, mutant: 0 });
});

test('흡수 방향: 사제를 성기사 위에 놓으면 성기사 유지, 반대면 사제 유지', () => {
  const make = () => {
    const s = kp({ outcome: 'fuse' });
    synth(s, priestOf(s), knightOf(s));
    s.test.outcome = 'absorb';
    // 사제 하나 더 배치
    const job = { id: 500, kind: 'job', card: 'B', trait: 'mighty', gear: null };
    s.storage.push(job);
    const priest = B.deploy(s, 500, { c: 1, r: 0 });
    return { s, paladin: B.heroes(s).find((u) => u.name === '성기사'), priest };
  };
  let { s, paladin, priest } = make();
  synth(s, priest, paladin);
  assert.ok(B.heroes(s).some((u) => u.name === '성기사'));
  assert.ok(!B.heroes(s).some((u) => u.id === priest.id));
  ({ s, paladin, priest } = make());
  synth(s, paladin, priest);
  assert.ok(B.heroes(s).some((u) => u.id === priest.id && u.name === '사제'));
  assert.ok(!B.heroes(s).some((u) => u.name === '성기사'));
});

test('취소하면 아무것도 바뀌지 않고 추첨도 하지 않는다', () => {
  const s = kp();
  const before = JSON.stringify(s.allies);
  const r = s.rng; let calls = 0;
  s.rng = () => { calls++; return r(); };
  B.openSynth(s, priestOf(s).id, knightOf(s).id);
  assert.equal(B.startBattle(s), false, '선택 중 전투 시작 불가');
  assert.equal(B.buyPack(s), null);
  B.cancelSynth(s);
  assert.equal(JSON.stringify(s.allies), before);
  assert.equal(calls, 0);
  assert.equal(B.confirmSynth(s), false);
});

test('자기 자신·지휘자·영웅 합성 끔·전투 중 요청은 거부, 연타해도 한 번만', () => {
  const s = kp();
  assert.equal(B.openSynth(s, knightOf(s).id, knightOf(s).id), false);
  assert.equal(B.openSynth(s, B.commander(s).id, knightOf(s).id), false);
  s.test.synth = false;
  assert.equal(B.openSynth(s, priestOf(s).id, knightOf(s).id), false);
  s.test.synth = true;
  B.openSynth(s, priestOf(s).id, knightOf(s).id);
  assert.equal(B.confirmSynth(s), true);
  assert.equal(B.confirmSynth(s), false);
  assert.equal(s.log.synth.length, 1);
  const t = kp();
  B.startBattle(t);
  assert.equal(B.openSynth(t, priestOf(t).id, knightOf(t).id), false);
});

test('흡수: 계승자의 직업·특성·장비 유지, 능력치 확정 상승, 제물 장비 반환', () => {
  const s = B.createBattle({ seed: 2, scenario: 'gearReturn', test: { outcome: 'absorb', inherit: 'off' } });
  const [k, p] = B.heroes(s);
  const [atk, baseHp] = [k.atk, k.baseHp];
  B.sell(s, s.storage[0].id); // 반환 장비가 들어갈 칸
  synth(s, p, k);
  assert.equal(k.name, '기사');
  assert.equal(k.trait, 'mighty');
  assert.equal(k.gear.gear, 'ring');
  assert.equal(k.atk, atk + ABSORB_GAIN.atk);
  assert.equal(k.baseHp, baseHp + ABSORB_GAIN.maxHp);
  assert.ok(s.storage.some((c) => c.kind === 'gear' && c.gear === 'armor' && c.grade === 1), '제물의 고급 갑옷 반환');
  assert.equal(s.waiting.length, 0);
});

test('제물 장비 반환이 넘치면 대기 1장으로 전투가 잠기고, 판매하면 풀린다', () => {
  const s = B.createBattle({ seed: 2, scenario: 'gearReturn', test: { outcome: 'absorb' } });
  const [k, p] = B.heroes(s);
  B.openSynth(s, p.id, k.id);
  assert.equal(B.synthPreview(s).returnOverflow, true);
  B.confirmSynth(s);
  if (s.pendingInherit) B.resolveInherit(s, null);
  assert.equal(s.waiting.length, 1);
  assert.equal(B.canStart(s), false);
  B.sell(s, s.storage[0].id);
  assert.equal(B.canStart(s), true);
});

test('융합: 계승자의 특성·장비·자리 유지, 공용 2/3, 체력 비율 유지, 결과는 실행 후 공개', () => {
  const s = B.createBattle({ seed: 3, scenario: 'gearReturn', test: { outcome: 'fuse' } });
  const [k, p] = B.heroes(s);
  const home = { ...k.home };
  k.hp = Math.round(k.maxHp / 2); p.hp = Math.round(p.maxHp / 2);
  B.sell(s, s.storage[0].id);
  synth(s, p, k);
  const f = B.heroes(s).find((u) => u.kind === 'fused');
  assert.equal(f.name, '성기사');
  assert.equal(f.trait, 'mighty');
  assert.equal(f.gear.gear, 'ring');
  assert.deepEqual(f.home, home);
  assert.equal(f.slots, COMMON_SLOTS.fused);
  assert.equal(f.skills.length, 2);
  assert.ok(Math.abs(f.hp / f.maxHp - 0.5) < 0.02);
  assert.equal(s.lastResult.type, 'fuse');
});

test('돌연변이는 추첨 결과 중 하나: 공용 2/4, 별도 재추첨 없음', () => {
  const s = kp({ outcome: 'mutant' });
  synth(s, priestOf(s), knightOf(s));
  const m = B.heroes(s).find((u) => u.kind === 'mutant');
  assert.equal(m.slots, COMMON_SLOTS.mutant);
  assert.equal(m.skills.length, 2);
  assert.equal(s.log.synth[0].outcome, 'mutant');
});

test('한 번의 추첨 분포는 약 60/35/5', () => {
  const n = { absorb: 0, fuse: 0, mutant: 0 };
  for (let seed = 1; seed <= 1500; seed++) {
    const s = B.createBattle({ seed, scenario: 'knightPriest', test: { inherit: 'off' } });
    synth(s, priestOf(s), knightOf(s));
    n[s.log.synth[0].outcome]++;
  }
  assert.ok(Math.abs(n.absorb / 1500 - 0.6) < 0.05, JSON.stringify(n));
  assert.ok(Math.abs(n.fuse / 1500 - 0.35) < 0.05, JSON.stringify(n));
  assert.ok(n.mutant > 30 && n.mutant < 130, JSON.stringify(n));
});

test('흡수 계승: 가득 차면 교체 또는 포기, 중복은 레벨 업, 최대 레벨은 능력치만', () => {
  const s = B.createBattle({ seed: 4, scenario: 'fullSlots', test: { inherit: 'on', outcome: 'absorb' } });
  const [k, newSkill, dup, maxed] = B.heroes(s);
  synth(s, newSkill, k); // 재생 → 칸 가득
  assert.ok(s.pendingInherit);
  assert.equal(B.startBattle(s), false, '교체 선택 중 전투 불가');
  B.resolveInherit(s, 0);
  assert.equal(k.skills[0].id, 'regen');
  synth(s, dup, k); // 강타 없음 → 다시 교체 대상일 수 있어 포기
  if (s.pendingInherit) B.resolveInherit(s, null);
  const guard = k.skills.find((x) => x.id === 'guard');
  assert.equal(guard.level, SKILL_MAX_LEVEL);
  const atk = k.atk;
  synth(s, maxed, k);
  assert.equal(s.lastResult.outcome, 'none');
  assert.equal(k.atk, atk + ABSORB_GAIN.atk);
});

test('중복 스킬 계승은 빈칸과 관계없이 레벨 업', () => {
  const s = B.createBattle({ seed: 5, scenario: 'fullSlots', test: { inherit: 'on', outcome: 'absorb' } });
  const [k] = B.heroes(s);
  k.skills = [{ id: 'strike', level: 1 }];
  const dup = B.heroes(s)[2]; // 강타 Lv1
  synth(s, dup, k);
  assert.equal(k.skills.length, 1);
  assert.equal(k.skills[0].level, 2);
});

test('같은 팩 순서에서 두 영웅 유지·융합·흡수 비교', () => {
  const play = (choice) => {
    const s = B.createBattle({ seed: 77, scenario: 'knightPriest', test: { outcome: choice === 'keep' ? 'random' : choice } });
    if (choice !== 'keep') synth(s, priestOf(s), knightOf(s));
    const packs = [];
    for (let i = 0; i < 3; i++) { s.storage = []; s.waiting = []; s.gold = 100; packs.push(B.buyPack(s).map(B.cardLabel)); }
    return { field: B.heroes(s).map((u) => u.name), packs };
  };
  const keep = play('keep'), fuse = play('fuse'), absorb = play('absorb');
  assert.deepEqual(keep.field, ['기사', '사제', '궁수']);
  assert.deepEqual(fuse.field.sort(), ['궁수', '성기사']);
  assert.deepEqual(absorb.field, ['기사', '궁수']);
  assert.deepEqual(keep.packs, fuse.packs);
  assert.deepEqual(keep.packs, absorb.packs);
});
