// task-4 전투 시제품 수치. 모두 시험값이며 정식 밸런스가 아니다.
// 구간 길이는 이 한 곳에서만 조정한다 (docs/specs/task-4.md 검증 기준 3).
export const SEGMENT_MS = 7000; // 디렉터 체감: 5초 짧음, 10초 루즈 → 7초 시험
export const SEGMENT_CHOICES = [5000, 6000, 7000, 8000, 10000]; // 화면에서 비교용

// 한 번의 advance 호출이 진행할 수 있는 최대 시간.
// 백그라운드 복귀 등으로 큰 경과 시간이 들어와도 여러 턴이 한꺼번에 지나가지 않게 한다.
export const MAX_STEP_MS = 100;

export const CARDS = ['A', 'B', 'C', 'D'];
export const HAND_SIZE = 3; // C-004 기본 3장
export const SWAPS_PER_TURN = 1; // C-004 턴마다 1장 교체

export const VICTORY_GOLD = 10;
export const ADVANCE_MS = 1200; // 승리 후 문까지 걷는 시간
export const FIELD_LIMIT = 8; // 시험용 필드 한도 (C-006 한도 수치는 미정)
export const ATTACK_IMPACT_MS = 320; // assets/heroes/sprites.js 공격 효과 시점과 맞춘다

// 시험 배정: A 기사, B 사제, C 궁수, D 도적 (assets/heroes/README.md)
export const HEROES = {
  A: { hero: 'knight', name: '기사', hp: 160, atk: 12, intervalMs: 1000, role: 'melee' },
  B: { hero: 'priest', name: '사제', hp: 70, atk: 5, heal: 14, intervalMs: 1200, role: 'healer' },
  C: { hero: 'archer', name: '궁수', hp: 60, atk: 11, intervalMs: 850, role: 'ranged' },
  D: { hero: 'rogue', name: '도적', hp: 75, atk: 17, intervalMs: 1100, role: 'assassin' },
};

// 임시 적 무리
export const ENEMY_TYPES = {
  goblin: { name: '고블린', hp: 90, atk: 7, intervalMs: 1000 },
  ogre: { name: '오우거', hp: 260, atk: 13, intervalMs: 1600 },
};
export const ENEMY_WAVE = ['goblin', 'goblin', 'ogre'];

// 시험 편의상 두는 기본 아군 (정식 규칙 아님)
export const STARTING_ALLIES = ['A'];

export const DOORS = [
  { type: 'shop', label: '상점' },
  { type: 'event', label: '이벤트' },
];
