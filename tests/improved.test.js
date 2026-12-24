// 개선안 (2026-12-23 디렉터 1단계 플레이 피드백): 3장 맞추기, 재료 주머니, 깃발, 사람 보정, 자동 판매
import test from 'node:test';
import assert from 'node:assert/strict';
import * as B from '../src/battle/battle.js';
import { STORAGE_SIZE, PITY_PACKS } from '../src/battle/config.js';

const T = () => ({ ...B.IMPROVED });
const mk = (seed = 1) => B.createBattle({ seed, test: T() });
const job = (s, card) => ({ id: s.nextId++, kind: 'job', card, trait: 'sturdy', gear: null, star: 1 });

test('깃발: 지휘자 대신 공격하지 않는 깃발이 서고, 부러지면 패배', () => {
  const s = mk();
  const f = B.commander(s);
  assert.ok(f.flag);
  assert.equal(f.atk, 0);
  B.startBattle(s);
  f.hp = 0; f.alive = false;
  B.advance(s, 100);
  assert.equal(s.phase, 'defeat');
  assert.equal(s.defeatReason, 'flag');
});

test('깃발: 영웅이 모두 쓰러지면 패배 (깃발은 싸우지 못함)', () => {
  const s = mk();
  B.startBattle(s);
  for (const h of B.heroes(s)) { h.hp = 0; h.alive = false; }
  B.advance(s, 100);
  assert.equal(s.defeatReason, 'wipe');
});

test('재료 주머니: 무기·장비는 보관함 칸을 차지하지 않는다', () => {
  const s = mk();
  for (let i = 0; i < 8; i++) s.gold += 100, B.buyPack(s);
  assert.ok(s.storage.every((c) => c.kind !== 'weapon' && c.kind !== 'gear'));
  assert.ok(s.materials.length > 0);
  assert.ok(s.storage.length <= STORAGE_SIZE);
});

test('3장 맞추기: 같은 직업 카드 3장 → 배치 영웅이 ★2로 승급, 위치 유지', () => {
  const s = mk();
  const knight = B.heroes(s)[0];
  const home = { ...knight.home };
  const hp = knight.maxHp;
  s.storage.push(job(s, knight.card));
  s.storage.push(job(s, knight.card));
  const c = job(s, 'C'); s.storage.push(c);
  B.deploy(s, c.id); // 아무 조작이나 끝나면 검사
  assert.equal(knight.star, 2);
  assert.deepEqual(knight.home, home);
  assert.ok(knight.maxHp > hp);
  assert.equal(s.storage.filter((x) => x.card === knight.card).length, 0);
  assert.equal(s.lastMerge.list[0].star, 2);
});

test('3장 맞추기: 같은 무기 3개 → 직업 카드, 같은 장비 3개 → 한 등급 위', () => {
  const s = mk();
  s.materials = [];
  for (let i = 0; i < 3; i++) s.materials.push({ id: s.nextId++, kind: 'weapon', weapon: 'bow' });
  for (let i = 0; i < 3; i++) s.materials.push({ id: s.nextId++, kind: 'gear', gear: 'ring', grade: 0 });
  s.gold = 100; B.buyPack(s);
  assert.ok(s.storage.some((c) => c.kind === 'job' && c.card === 'C') || B.heroes(s).some((u) => u.card === 'C'));
  assert.ok(s.materials.some((c) => c.gear === 'ring' && c.grade >= 1));
});

test('사람 보정: 사람·직업 없는 팩이 연속되면 다음 팩에 보장', () => {
  for (let seed = 1; seed <= 30; seed++) {
    const s = mk(seed);
    let dry = 0;
    for (let i = 0; i < 12; i++) {
      s.gold += 100;
      const cards = B.buyPack(s);
      const has = cards.some((c) => c.kind === 'person' || c.kind === 'job');
      if (dry >= PITY_PACKS) assert.ok(has, `seed ${seed} pack ${i}`);
      dry = has ? 0 : dry + 1;
    }
  }
});

test('자동 판매: 대기 카드가 있어도 전투 시작 가능, 1G씩 판매', () => {
  const s = mk();
  while (s.storage.length < STORAGE_SIZE) s.storage.push({ id: s.nextId++, kind: 'person', trait: 'sturdy', gear: null });
  s.waiting.push({ id: s.nextId++, kind: 'person', trait: 'agile', gear: null });
  s.waiting.push({ id: s.nextId++, kind: 'person', trait: 'agile', gear: null });
  assert.ok(B.canStart(s));
  const g = s.gold;
  B.startBattle(s);
  assert.equal(s.gold, g + 2);
  assert.equal(s.waiting.length, 0);
});

test('개선안을 끄면 이전 방식 그대로 (지휘자, 보관함 잠금)', () => {
  const s = B.createBattle({ seed: 1 });
  assert.ok(!B.commander(s).flag);
  assert.equal(s.materials.length, 0);
});
