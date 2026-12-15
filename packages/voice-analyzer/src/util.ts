// Small numeric helpers. All functions are pure and NaN-safe for finite inputs.

export const DB_FLOOR = -120;

/** Power (mean square) to dB, floored at DB_FLOOR. */
export function powerToDb(p: number): number {
  return p > 1e-12 ? Math.max(DB_FLOOR, 10 * Math.log10(p)) : DB_FLOOR;
}

/** Amplitude to dB, floored at DB_FLOOR. */
export function ampToDb(a: number): number {
  return a > 1e-6 ? Math.max(DB_FLOOR, 20 * Math.log10(a)) : DB_FLOOR;
}

/** Linear-interpolated percentile (q in 0..100) of a copy of `xs`. Empty -> NaN (callers check length). */
export function percentile(xs: ArrayLike<number>, q: number): number {
  const n = xs.length;
  if (n === 0) return NaN;
  const s = Float64Array.from(xs).sort();
  const pos = (Math.min(100, Math.max(0, q)) / 100) * (n - 1);
  const lo = Math.floor(pos);
  const hi = Math.min(n - 1, lo + 1);
  return s[lo]! + (s[hi]! - s[lo]!) * (pos - lo);
}

export const median = (xs: ArrayLike<number>) => percentile(xs, 50);

export function mean(xs: ArrayLike<number>): number {
  if (xs.length === 0) return NaN;
  let s = 0;
  for (let i = 0; i < xs.length; i++) s += xs[i]!;
  return s / xs.length;
}

/** Pearson correlation; null when either side has (near) zero variance or < 3 points. */
export function pearson(a: number[], b: number[]): number | null {
  const n = Math.min(a.length, b.length);
  if (n < 3) return null;
  const ma = mean(a), mb = mean(b);
  let sab = 0, saa = 0, sbb = 0;
  for (let i = 0; i < n; i++) {
    const da = a[i]! - ma, db = b[i]! - mb;
    sab += da * db; saa += da * da; sbb += db * db;
  }
  if (saa < 1e-9 || sbb < 1e-9) return null;
  return sab / Math.sqrt(saa * sbb);
}

/** Semitones between two frequencies. */
export const semitones = (f: number, ref: number) => 12 * Math.log2(f / ref);

export const round = (x: number, digits = 1) => {
  const k = 10 ** digits;
  return Math.round(x * k) / k;
};

/** Least-squares slope of y over x. Null with < 2 distinct x. */
export function lsSlope(x: number[], y: number[]): number | null {
  const n = Math.min(x.length, y.length);
  if (n < 2) return null;
  const mx = mean(x), my = mean(y);
  let sxy = 0, sxx = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i]! - mx) * (y[i]! - my); sxx += (x[i]! - mx) ** 2; }
  return sxx > 0 ? sxy / sxx : null;
}
