// 7일 버티기 시제품 설정. 출처: [디렉터] 디렉터가 정한 규칙, [Claude] 시험값.

export const DAYS = 7; // [디렉터] 7일 버티기
export const ACTIONS = 3; // 하루 행동 수 [Claude]

// 굶주림 [디렉터]: 나는 3일, 동물은 2일 연속 굶으면 사망. 굶은 날마다 체력·공격력 하락.
export const STARVE_DEATH = { player: 3, animal: 2 };
// 굶은 날 수별 능력 배율 [Claude]
export const STARVE_MULT = { player: [1, 0.75, 0.5], animal: [1, 0.6] };
// 내가 이틀째 굶으면 몸이 무거워 행동이 하나 줄어든다 [Claude]
export const PLAYER_TIRED_AT = 2;

export const START = { food: 3, seeds: 4, fence: 60 }; // [Claude]
export const FENCE_MAX = 100;
export const REPAIR = 40;

// 밭 [Claude]: 4칸. 밭일 한 번에 빈 칸 심기(씨앗 1) + 자라는 칸 물주기 + 익은 칸 수확.
// 심은 날이 첫 물주기, 물을 두 번 받으면 다음 날 밭일에 수확: 칸마다 음식 1, 씨앗 1.
export const FARM = { plots: 4, waterings: 2, food: 1, seeds: 1 };

// 낚시 [Claude]: 한 번에 0~3. 황금 잉어는 3인분.
export const FISH = [
  { id: 'none', name: '아무것도', food: 0, weight: 40 },
  { id: 'small', name: '작은 물고기', food: 1, weight: 45 },
  { id: 'big', name: '큰 물고기', food: 2, weight: 12 },
  { id: 'gold', name: '황금 잉어', food: 3, weight: 3 },
];

// 동료 [Claude]
export const PLAYER = { name: '나', hp: 100, atk: 8, intervalMs: 900, range: 80, speed: 40, color: '#e8d6b0' };
export const ANIMALS = {
  wolf: { kind: '늑대', hp: 70, atk: 9, intervalMs: 800, range: 16, speed: 56, color: '#9aa3ad' },
  boar: { kind: '멧돼지', hp: 100, atk: 6, intervalMs: 1000, range: 16, speed: 42, color: '#a0754f' },
  fox: { kind: '여우', hp: 50, atk: 7, intervalMs: 650, range: 16, speed: 64, color: '#e08a43' },
  owl: { kind: '부엉이', hp: 40, atk: 6, intervalMs: 900, range: 90, speed: 50, color: '#c9b48a' },
};
export const START_ANIMALS = [['wolf', '잿빛'], ['boar', '도토리']];
// 길들이기 [Claude]: 이 날 아침 야생 동물이 집 근처에 온다. 저녁에 음식 1개를 주면 다음 날부터 동료.
export const WILD = { 2: ['fox', '노을'], 4: ['owl', '솜털'] };

// 밤 [Claude]: 날마다 수가 늘어난다. 집에 닿으면 음식 1개를 훔쳐 달아나고, 밭을 지나가면 칸을 망친다.
export const MONSTERS = {
  shade: { name: '그림자', hp: 36, atk: 6, intervalMs: 1000, range: 14, speed: 30 },
  brute: { name: '큰 그림자', hp: 90, atk: 10, intervalMs: 1400, range: 16, speed: 22 },
};
export const nightWave = (day) => ({ shade: 1 + day, brute: Math.floor((day + 1) / 3) });
export const NIGHT_LIMIT_MS = 60000;
export const SPAWN_GAP_MS = 1400;

// 장면 (가로 360 × 세로 200)
export const W = 360, H = 200;
export const HOUSE_X = 40, FENCE_X = 150, FIELD = { x0: 70, x1: 130 }, GROUND_Y = [110, 180];
export const TICK_MS = 20, MAX_STEP_MS = 100;
