// task-4 전투 시제품 수치. 모두 시험값이며 정식 밸런스가 아니다.
// 구간 길이는 이 한 곳에서만 조정한다 (docs/specs/task-4.md 검증 기준 3).
export const SEGMENT_MS = 7000; // 2026-12-22 디렉터 확정 (5초·10초 비교 후)

// 한 번의 advance 호출이 진행할 수 있는 최대 시간.
// 백그라운드 복귀 등으로 큰 경과 시간이 들어와도 여러 턴이 한꺼번에 지나가지 않게 한다.
export const MAX_STEP_MS = 100;

export const VICTORY_GOLD = 10;
export const START_GOLD = 30; // 기획서 시험용 가정: 시작 30G
export const ADVANCE_MS = 1200; // 승리 후 문까지 걷는 시간
export const FIELD_LIMIT = 5; // 시험용 필드 한도 (수치 미정, 만석 시험이 쉽도록 5)

// ── 카드팩 (기획서 시험용 가정) ──
export const STORAGE_SIZE = 6; // 보관함 칸
export const SELL_PRICE = 1; // 낱장 판매
// kinds: 카드 종류 가중치, goodTrait: 사람 카드의 좋은 특성 비율
export const PACKS = {
  normal: { name: '일반팩', price: 10, size: 3, kinds: { person: 40, weapon: 40, gear: 20 }, goodTrait: 0.2 },
  premium: { name: '상위팩', price: 25, size: 3, kinds: { person: 40, weapon: 35, gear: 25 }, goodTrait: 0.6, test: true },
};
// 무기 → 직업 (검·성물·활·단검 = 기사·사제·궁수·도적)
export const WEAPONS = {
  sword: { name: '검', card: 'A' },
  relic: { name: '성물', card: 'B' },
  bow: { name: '활', card: 'C' },
  dagger: { name: '단검', card: 'D' },
};
// 태생적 특성 (사람 카드에 하나, 직업·영웅이 된 뒤에도 유지, 공용 스킬 칸과 별도)
export const TRAITS = {
  diligent: { name: '성실', good: false, desc: '공격 +1', atk: 1 },
  hardy: { name: '튼튼', good: false, desc: '최대 체력 +10', hp: 10 },
  agile: { name: '민첩', good: true, desc: '공격 속도 +15%', speed: 0.15 },
  sturdy: { name: '강건', good: true, desc: '최대 체력 +25%', hpPct: 0.25 },
  brave: { name: '용맹', good: true, desc: '공격 +4', atk: 4 },
  gentle: { name: '자애', good: true, desc: '회복 +5', heal: 5 },
};
// 장비 (배치한 영웅이 하나 착용, 바꾸면 이전 장비는 보관함으로)
export const GEARS = {
  armor: { name: '가죽 갑옷', desc: '최대 체력 +30', hp: 30 },
  ring: { name: '힘의 반지', desc: '공격 +3', atk: 3 },
  boots: { name: '가벼운 장화', desc: '공격 속도 +10%', speed: 0.1 },
};
export const ATTACK_IMPACT_MS = 320; // assets/heroes/sprites.js 공격 효과 시점과 맞춘다

// 시험 배정: A 기사, B 사제, C 궁수, D 도적 (assets/heroes/README.md)
// unique: 고유 스킬(표시용, 계승 불가). pool: 공용 스킬 등장 목록(C-008: 직업별로 다름)
export const HEROES = {
  A: { hero: 'knight', name: '기사', hp: 160, atk: 12, intervalMs: 1000, role: 'melee', unique: '방패 돌진', pool: ['strike', 'guard', 'haste'] },
  B: { hero: 'priest', name: '사제', hp: 70, atk: 5, heal: 14, intervalMs: 1200, role: 'healer', unique: '치유의 빛', pool: ['regen', 'bless', 'guard'] },
  C: { hero: 'archer', name: '궁수', hp: 60, atk: 11, intervalMs: 850, role: 'ranged', unique: '원거리 사격', pool: ['focus', 'haste', 'strike'] },
  D: { hero: 'rogue', name: '도적', hp: 75, atk: 17, intervalMs: 1100, role: 'assassin', unique: '약점 노리기', pool: ['focus', 'haste', 'strike'] },
};

// ── 융합·흡수 첫 플레이 테스트 (기획서 '준비 턴 추가 요구사항', 수치는 시험값) ──
// 공용 스킬. 레벨당 효과, 최대 3레벨.
export const SKILL_MAX_LEVEL = 3;
export const SKILLS = {
  strike: { name: '강타', desc: '공격력 +2/레벨' },
  guard: { name: '철벽', desc: '받는 피해 -1/레벨' },
  haste: { name: '신속', desc: '공격 간격 -8%/레벨' },
  regen: { name: '재생', desc: '행동마다 체력 회복 2/레벨' },
  bless: { name: '축복', desc: '회복량 +4/레벨' },
  focus: { name: '집중', desc: '치명타 확률 10%/레벨 (피해 2배)' },
};
export const COMMON_SLOTS = { normal: 2, fused: 3, mutant: 4 }; // 최대 칸
// 일반 영웅은 소환 시 공용 스킬 1개(1/2), 융합 2개(2/3), 돌연변이 2개(2/4)

export const MUTATION_CHANCE = 0.1;
export const INHERIT_CHANCE = 0.5;
export const ABSORB_GAIN = { atk: 3, maxHp: 10 }; // 흡수 시 반드시 오르는 능력치 (체력 비율 유지)

// 서로 다른 기본 직업 두 명의 융합 결과. 키는 카드 두 장을 정렬한 것.
// sprite: 그릴 때 쓰는 기본 도트 (융합 직업 전용 도트가 없어 오라로 구분)
export const FUSIONS = {
  AB: { name: '성기사', sprite: 'knight', hp: 175, atk: 14, heal: 12, intervalMs: 1000, role: 'paladin', unique: '심판의 빛', pool: ['guard', 'regen', 'bless', 'strike'], color: '#ffe08a' },
  AC: { name: '석궁기사', sprite: 'knight', hp: 150, atk: 19, intervalMs: 1000, role: 'ranged', unique: '관통 사격', pool: ['strike', 'focus', 'guard'], color: '#9fe3a6' },
  AD: { name: '검투사', sprite: 'rogue', hp: 165, atk: 21, intervalMs: 950, role: 'assassin', unique: '처형', pool: ['strike', 'haste', 'guard'], color: '#ff9f8a' },
  BC: { name: '빛의 궁수', sprite: 'archer', hp: 95, atk: 14, heal: 10, intervalMs: 850, role: 'paladin', unique: '빛의 화살', pool: ['bless', 'focus', 'haste'], color: '#fff3b0' },
  BD: { name: '그림자 사제', sprite: 'priest', hp: 105, atk: 16, heal: 10, intervalMs: 1000, role: 'paladin', unique: '흡혈 기도', pool: ['regen', 'focus', 'bless'], color: '#c9a2ff' },
  CD: { name: '사냥꾼', sprite: 'archer', hp: 100, atk: 21, intervalMs: 800, role: 'assassin', unique: '덫 사냥', pool: ['focus', 'haste', 'strike'], color: '#b4f08a' },
};

// 임시 적 무리
export const ENEMY_TYPES = {
  goblin: { name: '고블린', hp: 90, atk: 7, intervalMs: 1000 },
  ogre: { name: '오우거', hp: 260, atk: 13, intervalMs: 1600 },
};
export const ENEMY_WAVE = ['goblin', 'goblin', 'ogre'];

// 시험 도구: 같은 전장을 재현하는 배치. 기본 아군은 시험 편의상 두는 것(정식 규칙 아님).
// allies: { card, trait, gear, skills: [[스킬, 레벨]] }, storage: 보관함에 미리 넣는 카드
const P = (trait) => ({ kind: 'person', trait });
const Wp = (weapon) => ({ kind: 'weapon', weapon });
const G = (gear) => ({ kind: 'gear', gear });
export const SCENARIOS = {
  basic: { name: '기본', allies: [{ card: 'A', trait: 'hardy' }], storage: [] },
  storage5: {
    name: '보관함 5/6',
    allies: [{ card: 'A', trait: 'hardy' }],
    storage: [P('agile'), Wp('sword'), P('diligent'), Wp('bow'), G('armor')],
  },
  gearReturn: {
    name: '장비 반환 초과',
    allies: [
      { card: 'A', trait: 'brave', gear: 'ring', skills: [['strike', 1]] },
      { card: 'B', trait: 'gentle', gear: 'armor', skills: [['regen', 1]] },
    ],
    storage: [P('hardy'), P('diligent'), Wp('dagger'), Wp('relic'), G('boots'), G('ring')],
  },
  knightPriest: {
    name: '기사+사제',
    allies: [
      { card: 'A', trait: 'sturdy', skills: [['strike', 1]] },
      { card: 'B', trait: 'gentle', skills: [['regen', 1]] },
      { card: 'C', trait: 'agile', skills: [['focus', 1]] },
    ],
    storage: [],
  },
  fullSlots: {
    name: '슬롯 가득',
    allies: [
      { card: 'A', trait: 'hardy', skills: [['strike', 1], ['guard', 3]] },
      { card: 'B', trait: 'diligent', skills: [['regen', 1], ['guard', 1]] }, // 새 스킬 → 교체 또는 포기
      { card: 'B', trait: 'diligent', skills: [['strike', 1]] }, // 중복 → 강타 레벨 업
      { card: 'B', trait: 'diligent', skills: [['guard', 1]] }, // 최대 레벨 → 후보 없음, 능력치만
    ],
    storage: [],
  },
};

export const DOORS = [
  { type: 'shop', label: '상점' },
  { type: 'event', label: '이벤트' },
];
