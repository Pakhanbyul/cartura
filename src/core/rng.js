// 시드 고정 난수 생성기 (mulberry32). 카드 소환·밸런스 시뮬레이션을 재현 가능하게 만든다.
export function createRng(seed = 1) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// 가중치 표에서 하나를 뽑는다. table: [{ id, weight }]
export function weightedPick(table, rng) {
  const total = table.reduce((s, e) => s + e.weight, 0);
  if (!(total > 0)) throw new Error('가중치 합이 0 이하입니다');
  let r = rng() * total;
  for (const e of table) {
    r -= e.weight;
    if (r < 0) return e.id;
  }
  return table[table.length - 1].id;
}
