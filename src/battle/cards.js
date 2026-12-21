import { CARDS, HAND_SIZE } from './config.js';

export function drawCard(rng) {
  return CARDS[Math.floor(rng() * CARDS.length) % CARDS.length];
}

export function drawHand(rng, size = HAND_SIZE) {
  return Array.from({ length: size }, () => drawCard(rng));
}

// 교체 시 같은 카드가 다시 나오지 않게 한다 (시험 가정 — 기획서 4부에서 미정).
export function drawReplacement(rng, current) {
  const pool = CARDS.filter((c) => c !== current);
  return pool[Math.floor(rng() * pool.length) % pool.length];
}

// 3장 매칭 결과. 두 장 일치 = 1성 1명 (C-005), 세 장 일치 = 1성 2명 (시험 가정), 불일치 = 소환 없음.
export function matchHand(hand) {
  const counts = new Map();
  for (const c of hand) counts.set(c, (counts.get(c) ?? 0) + 1);
  let best = null;
  for (const [card, count] of counts) {
    if (count >= 2 && (!best || count > best.count)) best = { card, count };
  }
  if (!best) return { card: null, count: 1, summons: [] };
  const qty = best.count >= 3 ? 2 : 1;
  return { card: best.card, count: best.count, summons: Array.from({ length: qty }, () => ({ card: best.card, star: 1 })) };
}
