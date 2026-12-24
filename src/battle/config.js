// task-4 1단계 시제품 수치: 카드팩·직업 제작·직접 배치·순차 진입·연속 자동전투.
// 모두 시험값이며 정식 밸런스가 아니다.
// [확정] 디렉터 확정 사항, [기획] docs/specs/task-4.md·docs/cartura.md 시험안, [Claude] 미정 항목을 개발이 임시로 정한 값

export const MAX_STEP_MS = 100; // 한 번의 advance가 진행할 수 있는 최대 시간 (백그라운드 복귀 대비)
export const TICK_MS = 20; // 판정 고정 간격 [Claude]
export const BATTLE_LIMIT_MS = 60000; // 전투 시간 상한, 초과 시 시험용 패배 [기획 GPT 2차 제안]

// ── 전장 (캔버스 좌표, 발밑 기준) ──
export const W = 360;
export const H = 216;
// 아군 배치 격자 7×4, 수용량 5 [기획]. 격자 크기와 수용량은 따로 둔다.
export const GRID = { cols: 7, rows: 4, x0: 22, y0: 118, dx: 24, dy: 26 };
export const CAPACITY = 5; // 지휘자는 포함하지 않는다 [기획 GPT 2차]
export const COMMANDER_CELL = { c: 0, r: 2 };

// ── 골드·카드팩 ──
export const START_GOLD = 30; // [기획]
export const VICTORY_GOLD = 10; // [Claude]
export const STORAGE_SIZE = 6; // [기획]
export const SELL_PRICE = 1; // [기획] 종류와 관계없이 1G
export const PRICE_STEP = 2; // [기획] 팩 종류별 구매마다 +2G. 다음 스테이지에서 기본가로 [확정]
// 장당 독립 추첨: 장비 45 > 무기 35 > 사람 20 [기획, 사람 20%는 확정]
export const CARD_KINDS = { gear: 45, weapon: 35, person: 20 };
export const PACKS = {
  // advancedTrait: 해금된 고급 특성이 있을 때 사람 카드가 고급 특성을 받을 확률 [Claude]
  // gearGrades: 장비 등급 가중치 (일반팩은 일반 등급만) [기획 GPT 1차]
  normal: { name: '일반팩', base: 10, size: 3, advancedTrait: 0.15, gearGrades: [100, 0, 0, 0] },
  premium: { name: '상위팩', base: 25, size: 3, advancedTrait: 0.5, gearGrades: [50, 35, 12, 3], test: true },
};

// ── 개선안 (2026-12-23 디렉터 1단계 플레이 피드백 반영, 시험 토글) [Claude] ──
// 3장 맞추기: 같은 직업·같은 별 3개(보관 카드+배치 영웅) → 자동 승급, 같은 장비·등급 3장 → 한 등급 위
// 3장 맞추기 모드의 팩 구성: 직업 카드가 직접 나온다
export const MATCH = { need: 3, maxStar: 3, starMult: 0.8, kinds: { job: 35, gear: 30, weapon: 20, person: 15 } };
export const FLAG = { name: '깃발', hp: 300 }; // 지휘자 대신 지키는 대상. 공격하지 않는다.
export const PITY_PACKS = 2; // 사람·직업 카드가 이만큼 연속으로 안 나오면 다음 팩에 1장 보장
// 손패 소환 (2026-12-24 디렉터 제안): 손패 3장을 돌려 같은 직업 2장이면 1성, 교체해서 3장이 되면 2성을 한 번 더 소환
// 돌리기 가격: 스테이지 안에서 돌릴 때마다 비싸지고(디렉터 확정 방향, 5G부터 +2G는 Claude 시험값) 다음 스테이지에 기본가로. 교체는 스테이지당 1회(디렉터: 신중하게 쓰도록). 다시 돌리면 또 2장·3장 소환을 노릴 수 있다.
export const HAND = { size: 3, freeDeals: 0, swaps: 1, // swaps: 스테이지당 교체 횟수
  cost: 5, step: 2, jobs: { A: 23, B: 23, C: 23, D: 23, E: 8 } }; // 5종, 마법사만 8%

// 무기 → 직업 [기획] 검·성물·활·단검 = 기사·사제·궁수·도적
export const WEAPONS = {
  sword: { name: '검', card: 'A' },
  relic: { name: '성물', card: 'B' },
  bow: { name: '활', card: 'C' },
  dagger: { name: '단검', card: 'D' },
};

// 태생적 특성 [기획 docs/traits.md] 기본 3종 + 첫 비교용 해금 2종. 효과 수치 [Claude]
export const TRAITS = {
  sturdy: { name: '강건', base: true, desc: '최대 체력 +25%' },
  agile: { name: '민첩', base: true, desc: '공격 간격 -15%' },
  mighty: { name: '괴력', base: true, desc: '공격 한 번의 피해 +4' },
  hunter: { name: '사냥꾼', base: false, desc: '적 처치 후 3초간 공격 간격 -30%' },
  duelist: { name: '승부사', base: false, desc: '같은 적 연속 공격마다 피해 +2 (최대 +10), 대상 바꾸면 초기화' },
};
export const BASE_TRAITS = Object.keys(TRAITS).filter((k) => TRAITS[k].base);
export const ADVANCED_TRAITS = Object.keys(TRAITS).filter((k) => !TRAITS[k].base);

// 장비 [Claude]. 등급 0 일반 · 1 고급 · 2 희귀 · 3 전설, 효과 = 기본값 × 등급 배율
export const GRADES = ['일반', '고급', '희귀', '전설'];
export const GRADE_MULT = [1, 1.5, 2, 3];
export const GEARS = {
  armor: { name: '갑옷', stat: 'hp', base: 30, label: '최대 체력' },
  ring: { name: '반지', stat: 'atk', base: 3, label: '공격' },
  boots: { name: '장화', stat: 'speed', base: 0.1, label: '공격 속도', pct: true },
};

// 직업 [Claude] range: 사거리(px), speed: 이동 속도(px/초)
export const HEROES = {
  A: { hero: 'knight', name: '기사', hp: 160, atk: 12, intervalMs: 1000, role: 'melee', range: 20, speed: 42, unique: '방패 돌진', pool: ['strike', 'guard', 'haste'] },
  B: { hero: 'priest', name: '사제', hp: 75, atk: 5, heal: 14, intervalMs: 1200, role: 'healer', range: 90, speed: 36, unique: '치유의 빛', pool: ['regen', 'bless', 'guard'] },
  C: { hero: 'archer', name: '궁수', hp: 65, atk: 11, intervalMs: 850, role: 'ranged', range: 115, speed: 38, unique: '원거리 사격', pool: ['focus', 'haste', 'strike'] },
  D: { hero: 'rogue', name: '도적', hp: 80, atk: 17, intervalMs: 1100, role: 'assassin', range: 20, speed: 52, unique: '약점 노리기', pool: ['focus', 'haste', 'strike'] },
  // 희귀 직업 (손패 소환 전용, 등장 8%) [Claude]: 사제 그림에 푸른 기운. 무기 카드는 없다.
  E: { hero: 'priest', name: '마법사', hp: 95, atk: 24, intervalMs: 1300, role: 'ranged', range: 110, speed: 36, unique: '비전 폭발', pool: ['focus', 'strike', 'bless'], rare: true, color: '#8fd3ff' },
};
// 지휘자 [기획] 원거리 카드 투척, 직업 카드·수용량과 별도, 합성 재료 불가, 사망 시 패배(시험).
// 1단계는 기본 공격만 (고유 능력 비활성). battle-v3 시트: 210ms에 카드가 손을 떠난다. 수치 [Claude]
export const COMMANDER = {
  name: '지휘자', hp: 200, atk: 8, intervalMs: 1100, role: 'ranged', range: 110, speed: 30,
  releaseMs: 210, flightMs: 140,
};

// ── 공용 스킬 (융합·흡수 첫 플레이 테스트) ──
export const SKILL_MAX_LEVEL = 3;
export const SKILLS = {
  strike: { name: '강타', desc: '공격력 +2/레벨' },
  guard: { name: '철벽', desc: '받는 피해 -1/레벨' },
  haste: { name: '신속', desc: '공격 간격 -8%/레벨' },
  regen: { name: '재생', desc: '행동마다 체력 회복 2/레벨' },
  bless: { name: '축복', desc: '회복량 +4/레벨' },
  focus: { name: '집중', desc: '치명타 확률 10%/레벨 (피해 2배)' },
};
export const COMMON_SLOTS = { normal: 2, fused: 3, mutant: 4 };
export const INHERIT_CHANCE = 0.5;
export const ABSORB_GAIN = { atk: 3, maxHp: 10 };

// 영웅 합성: 확정 시 흡수·융합·돌연변이 중 하나를 한 번만 추첨 [기획]. 융합 < 흡수 필수 [확정].
// 기사+사제 60·35·5 [기획], 다른 융합 조합도 같은 값 [Claude]. 융합 조합이 없으면 흡수 100%.
export const SYNTH_ODDS = { default: { absorb: 60, fuse: 35, mutant: 5 } };

export const FUSIONS = {
  AB: { name: '성기사', sprite: 'knight', hp: 175, atk: 14, heal: 12, intervalMs: 1000, role: 'paladin', range: 20, speed: 42, unique: '심판의 빛', pool: ['guard', 'regen', 'bless', 'strike'], color: '#ffe08a' },
  AC: { name: '석궁기사', sprite: 'knight', hp: 150, atk: 19, intervalMs: 1000, role: 'ranged', range: 105, speed: 38, unique: '관통 사격', pool: ['strike', 'focus', 'guard'], color: '#9fe3a6' },
  AD: { name: '검투사', sprite: 'rogue', hp: 165, atk: 21, intervalMs: 950, role: 'assassin', range: 20, speed: 48, unique: '처형', pool: ['strike', 'haste', 'guard'], color: '#ff9f8a' },
  BC: { name: '빛의 궁수', sprite: 'archer', hp: 95, atk: 14, heal: 10, intervalMs: 850, role: 'paladin', range: 105, speed: 38, unique: '빛의 화살', pool: ['bless', 'focus', 'haste'], color: '#fff3b0' },
  BD: { name: '그림자 사제', sprite: 'priest', hp: 105, atk: 16, heal: 10, intervalMs: 1000, role: 'paladin', range: 20, speed: 46, unique: '흡혈 기도', pool: ['regen', 'focus', 'bless'], color: '#c9a2ff' },
  CD: { name: '사냥꾼', sprite: 'archer', hp: 100, atk: 21, intervalMs: 800, role: 'assassin', range: 105, speed: 46, unique: '덫 사냥', pool: ['focus', 'haste', 'strike'], color: '#b4f08a' },
};

// ── 적 [Claude] 준비 중에는 보이지 않고, 시작 후 화면 오른쪽 밖에서 무리별로 진입한다. ──
export const ATTACK_IMPACT_MS = 320; // 영웅 시트 공격 효과 시점
export const ENEMY_TYPES = {
  goblin: { name: '고블린', hp: 80, atk: 7, intervalMs: 1000, range: 18, speed: 46 },
  ogre: { name: '오우거', hp: 200, atk: 12, intervalMs: 1600, range: 22, speed: 34 },
};
// 진입 위치: 오른쪽 안에서 상단·중앙·하단 집중 또는 전 구간 분산 [기획 GPT 2차]. y 범위(발밑)
export const LANES = {
  top: { name: '우측 상단', y: [116, 140] },
  mid: { name: '우측 중앙', y: [140, 172] },
  bottom: { name: '우측 하단', y: [170, 198] },
  spread: { name: '우측 전체', y: [116, 198] },
};
// at: 전투 시작 후 진입 시각(ms). 스테이지마다 적 체력 +15%
export const WAVES = [
  { at: 0, units: ['goblin', 'goblin'] },
  { at: 5000, units: ['goblin', 'ogre'] },
  { at: 11000, units: ['goblin', 'goblin'] },
];
export const STAGE_HP_GROWTH = 0.15;
// 개선안 모드의 적 성장: 체력 0.85배에서 스테이지마다 +45%, 공격 +12%, 스테이지마다 마지막 무리에 고블린 +1 [Claude]
export const IMPROVED_GROWTH = { hpBase: 0.85, hp: 0.45, atk: 0.12, extraEvery: 1 };
export const BATTLE_TYPE = '일반 전투';

export const RETURN_MS = 900; // 승리 후 생존자가 진형으로 돌아가는 시간
export const ADVANCE_MS = 1200; // 진형 복귀 후 문까지 걷는 시간
export const DOORS = [
  { type: 'shop', label: '상점' },
  { type: 'event', label: '이벤트' },
];

// ── 시험 도구 배치 ──
// heroes: { card, c, r, trait, gear:[종류, 등급], skills:[[스킬, 레벨]] }
const P = (trait) => ({ kind: 'person', trait, gear: null });
const Wp = (weapon) => ({ kind: 'weapon', weapon });
const G = (gear, grade = 0) => ({ kind: 'gear', gear, grade });
const knight = { card: 'A', c: 4, r: 1, trait: 'sturdy' };
export const SCENARIOS = {
  // 첫 전투는 기본 전력 + 사람과 무기 한 쌍 [기획 11부 시험안]
  basic: { name: '기본', heroes: [knight], storage: [P('agile'), Wp('bow')] },
  storage5: { name: '보관함 5/6', heroes: [knight], storage: [P('agile'), Wp('sword'), P('mighty'), Wp('bow'), G('armor')] },
  fullField: {
    name: '전장 만석',
    heroes: [knight, { card: 'A', c: 4, r: 2, trait: 'agile' }, { card: 'B', c: 2, r: 1, trait: 'mighty' }, { card: 'C', c: 1, r: 1, trait: 'agile' }, { card: 'D', c: 3, r: 3, trait: 'mighty' }],
    storage: [P('sturdy'), Wp('bow'), G('ring')],
  },
  gearReturn: {
    name: '장비 반환 초과',
    heroes: [
      { card: 'A', c: 4, r: 1, trait: 'mighty', gear: ['ring', 0], skills: [['strike', 1]] },
      { card: 'B', c: 2, r: 2, trait: 'sturdy', gear: ['armor', 1], skills: [['regen', 1]] },
    ],
    storage: [P('agile'), P('mighty'), Wp('dagger'), Wp('relic'), G('boots'), G('ring')],
  },
  knightPriest: {
    name: '기사+사제',
    heroes: [
      { card: 'A', c: 4, r: 1, trait: 'sturdy', skills: [['strike', 1]] },
      { card: 'B', c: 2, r: 1, trait: 'agile', skills: [['regen', 1]] },
      { card: 'C', c: 2, r: 3, trait: 'mighty', skills: [['focus', 1]] },
    ],
    storage: [],
  },
  fullSlots: {
    name: '슬롯 가득',
    heroes: [
      { card: 'A', c: 4, r: 1, trait: 'sturdy', skills: [['strike', 1], ['guard', 3]] },
      { card: 'B', c: 2, r: 0, trait: 'agile', skills: [['regen', 1], ['guard', 1]] }, // 새 스킬 → 교체 또는 포기
      { card: 'B', c: 2, r: 2, trait: 'agile', skills: [['strike', 1]] }, // 중복 → 레벨 업
      { card: 'B', c: 2, r: 3, trait: 'agile', skills: [['guard', 1]] }, // 최대 레벨 → 능력치만
    ],
    storage: [],
  },
  price8: { name: '잔액 8G', gold: 8, heroes: [knight, { card: 'C', c: 2, r: 1, trait: 'agile' }, { card: 'B', c: 2, r: 2, trait: 'sturdy' }], storage: [] },
};
