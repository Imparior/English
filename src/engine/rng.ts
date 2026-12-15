import type { Rnd } from './types';

/** Seeded PRNG (mulberry32): the same seed gives the same sequence. */
export function mulberry32(seed: number): Rnd {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Pick an index by weights (all >= 0). Returns -1 for an empty list. */
export function weightedIndex(weights: number[], rnd: Rnd): number {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (!weights.length) return -1;
  if (sum <= 0) return Math.floor(rnd() * weights.length);
  let r = rnd() * sum;
  for (let i = 0; i < weights.length; i++) {
    r -= weights[i] ?? 0;
    if (r < 0) return i;
  }
  return weights.length - 1;
}

/** Fisher-Yates on a copy. */
export function shuffled<T>(xs: readonly T[], rnd: Rnd): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j] as T, a[i] as T];
  }
  return a;
}
