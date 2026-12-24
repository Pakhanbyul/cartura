// 2차 시제품: 숲가의 라쿤 — 설정값.
// 출처: [디렉터] 디렉터가 정한 방향, [Claude] 시험값.

export const DAYS = 10; // [Claude] 확장 흐름을 보려고 7일 → 10일
export const DAY_START = 6, DAY_END = 20; // 아침 6시 ~ 저녁 8시 [Claude]
export const STAMINA = 100;
// 굶은 날 수별 아침 스태미너 [Claude]
export const STAMINA_HUNGRY = [100, 60, 35];

// 굶주림 [디렉터]: 나는 3일, 동물은 2일 연속 굶으면 사망. 굶은 날마다 체력·공격력 하락.
export const STARVE_DEATH = { player: 3, animal: 2 };
export const STARVE_MULT = { player: [1, 0.75, 0.5], animal: [1, 0.6] };

// 재료 [Claude]
export const ITEMS = {
  fish: { name: '생선', icon: '🐟', food: true },
  veg: { name: '채소', icon: '🥕', food: true },
  berry: { name: '열매', icon: '🫐', food: true },
  meat: { name: '고기', icon: '🍖', food: true },
  mushroom: { name: '버섯', icon: '🍄', food: true },
  honey: { name: '꿀', icon: '🍯', food: false },
  wood: { name: '목재', icon: '🪵', food: false },
  seeds: { name: '씨앗', icon: '🌱', food: false },
};
export const START_ITEMS = { fish: 2, veg: 1, berry: 1, meat: 0, mushroom: 0, honey: 0, wood: 3, seeds: 3 };

// 요리 [디렉터: 요리로 만족감 → 일시 능력치] 효과는 먹은 날 밤과 다음 낮까지 [Claude]
export const DISHES = {
  grilled: { name: '생선구이', icon: '🍢', need: { fish: 1, wood: 1 }, buff: { atk: 0.25 }, desc: '밤 공격 +25%' },
  stew: { name: '채소 스튜', icon: '🥣', need: { veg: 2 }, buff: { warm: true, stamina: 20 }, desc: '추위를 견딘다 · 스태미너 +20' },
  pie: { name: '열매 파이', icon: '🥧', need: { berry: 2 }, buff: { stamina: 15, hp: 0.15 }, desc: '스태미너 +15 · 체력 +15%' },
  skewer: { name: '고기 꼬치', icon: '🍡', need: { meat: 1, veg: 1 }, buff: { atk: 0.3, hp: 0.25 }, desc: '밤 공격 +30% · 체력 +25%' },
  honeystew: { name: '꿀 버섯 스튜', icon: '🍲', need: { honey: 1, mushroom: 1 }, buff: { atk: 0.3, hp: 0.25, warm: true, stamina: 20 }, desc: '모든 효과' },
};

// 밭일은 밭이 많을수록 힘들다: 스태미너 +3/칸, 5칸부터 시간 +1 [Claude]
export const FARM_LOAD = { stamina: 3, extraHourFrom: 5 };
// 일: 걸리는 시간(시간), 드는 스태미너 [디렉터: 일을 하면 스태미너가 깎이고 일에 따라 시간이 흐른다] 수치 [Claude]
export const JOBS = {
  fish: { name: '낚시', icon: '🎣', hours: 1, stamina: 10 },
  forage: { name: '채집', icon: '🧺', hours: 1, stamina: 10 },
  farm: { name: '밭일', icon: '🌱', hours: 1, stamina: 12 },
  hunt: { name: '사냥', icon: '🏹', hours: 2, stamina: 25 },
  chop: { name: '벌목', icon: '🪓', hours: 2, stamina: 30 },
  till: { name: '밭 일구기', icon: '⛏️', hours: 2, stamina: 25 },
  fire: { name: '모닥불', icon: '🔥', hours: 1, stamina: 15, wood: 2 },
  fuel: { name: '장작 넣기', icon: '🔥', hours: 1, stamina: 5, wood: 1 },
  den: { name: '동물 집', icon: '🛖', hours: 3, stamina: 35, wood: 5 },
  fence: { name: '울타리 수리', icon: '🧱', hours: 1, stamina: 15, wood: 1 },
  cook: { name: '요리', icon: '🍳', hours: 1, stamina: 8 },
  rest: { name: '쉬기', icon: '💤', hours: 2, stamina: -30 },
};

export const FISH = [['none', 40, 0], ['fish', 50, 1], ['big', 10, 2]]; // [결과, 가중치, 생선 수]
export const FORAGE = { berry: [0, 2], mushroomChance: 0.35 };
export const HUNT = { success: 0.7, meat: 2, hurt: 15 };
export const FARM = { waterings: 2, yield: 2, seeds: 1 };
export const CHOP = { wood: 3, honeyFrom: 10 }; // 이 칸부터 깊은 숲: 꿀이 난다
export const FIRE = { perFuel: 1, perNight: 3, warmSlots: 2 }; // 장작 1 = 연료 1, 밤마다 3 소모, 곁에서 2마리까지 따뜻
export const DEN = { slots: 2 };
export const FENCE_MAX = 100, FENCE_REPAIR = 40;

// 땅: 옆에서 본 띠. 0번 칸은 집, 그 오른쪽은 마당, 숲은 오른쪽으로 이어진다 [디렉터: 밭을 넓히려면 나무를 베야 한다]
export const TILES = 22;
export const START_TILES = ['house', 'empty', 'field', 'field', 'empty']; // 나머지는 나무

// 동료
export const PLAYER = { name: '라쿤', kind: '라쿤', hp: 100, atk: 9, intervalMs: 850, range: 70, speed: 60, portions: 1 }; // [디렉터: 주인공 라쿤]
export const ANIMALS = {
  wolf: { kind: '늑대', hp: 80, atk: 10, intervalMs: 800, range: 18, speed: 70, portions: 1, cold: false, color: '#9aa3ad' },
  fox: { kind: '여우', hp: 55, atk: 9, intervalMs: 650, range: 18, speed: 80, portions: 1, cold: false, color: '#e08a43' },
  hedgehog: { kind: '고슴도치', hp: 70, atk: 7, intervalMs: 900, range: 16, speed: 45, portions: 1, cold: true, color: '#8a6a52' },
  owl: { kind: '부엉이', hp: 45, atk: 8, intervalMs: 900, range: 100, speed: 60, portions: 1, cold: true, color: '#c9b48a' },
  bear: { kind: '곰', hp: 180, atk: 18, intervalMs: 1200, range: 20, speed: 50, portions: 2, cold: false, color: '#6b4a32' },
};
export const START_ANIMALS = [['wolf', '잿빛']];

// 길들이기 [디렉터: 쉽게 다 얻지 않게 — 원하는 요리를 갖다주거나 구해 주는 이벤트] 조건·수치 [Claude]
// type 'dish': 좋아하는 요리를 저녁에 times번 주면 곁에 남는다. 다른 것을 주면 먹기만 한다.
// type 'rescue': 다친 채 발견된다. days일 동안 저녁마다 먹이고, 추운 밤에 따뜻하게 재우면 회복해 곁에 남는다.
export const WILDS = [
  { type: 'fox', name: '노을', how: 'dish', dish: 'grilled', times: 2, appear: { day: 2 }, stay: 4, hint: '연못가를 기웃거린다. 생선 냄새를 좋아하는 듯하다.' },
  { type: 'hedgehog', name: '밤송이', how: 'rescue', days: 2, appear: { day: 3 }, stay: 3, hint: '숲 끝에 다친 고슴도치가 웅크리고 있다. 몸이 차갑다.' },
  { type: 'owl', name: '솜털', how: 'dish', dish: 'skewer', times: 1, appear: { day: 5 }, stay: 3, hint: '해 질 녘 나뭇가지에서 고기 굽는 연기를 바라본다.' },
  { type: 'bear', name: '꿀단지', how: 'dish', dish: 'honeystew', times: 2, appear: { frontier: 11 }, stay: 5, hint: '깊은 숲에서 커다란 곰이 꿀 냄새를 맡고 서성인다.' },
];

// 밤 [Claude]: 기온, 습격. 땅이 넓을수록 습격이 커진다 [디렉터: 넓힐수록 지킬 곳이 넓어진다는 제안 수용]
export const TEMPS = ['포근함', '포근함', '선선함', '추움', '추움', '추움', '매서움', '추움', '매서움', '매서움'];
export const isCold = (day) => ['추움', '매서움'].includes(TEMPS[Math.min(day, TEMPS.length) - 1]);
export const COLD_HURT = 0.5; // 추운 밤 밖에서 잔 추위에 약한 동물: 체력 절반, 이틀 연속이면 사망
export const MONSTERS = {
  shade: { name: '그림자', hp: 40, atk: 7, intervalMs: 1000, range: 16, speed: 34 },
  brute: { name: '큰 그림자', hp: 100, atk: 11, intervalMs: 1400, range: 20, speed: 24 },
};
export const nightWave = (day, cleared) => ({ shade: 1 + Math.floor(day * 0.7) + Math.floor(cleared / 3), brute: day >= 3 ? Math.floor((day - 1) / 3) : 0 });
export const NIGHT_LIMIT_MS = 60000, SPAWN_GAP_MS = 1300;
export const TICK_MS = 20, MAX_STEP_MS = 100;

// 장면 좌표 (게임 단위). 칸 너비 TILE_W, 땅 높이 범위 LANE
export const TILE_W = 60;
export const LANE = [0, 46]; // 깊이 (화면에서 위아래)
