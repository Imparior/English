// Frame-level energy contours. Frame i is centred at sample i * hop (centre-aligned, zero-padded at the edges).
import { powerToDb } from './util';

export function frameCount(n: number, hop: number): number {
  return n === 0 ? 0 : Math.floor((n - 1) / hop) + 1;
}

/** Rectangular-window mean-square energy in dB per frame (mean over the in-buffer part of the window). */
export function energyDb(x: Float32Array, hop: number, win: number): Float64Array {
  const nf = frameCount(x.length, hop);
  const out = new Float64Array(nf);
  // Prefix sums of x^2 for O(1) windows.
  const cs = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) cs[i + 1] = cs[i]! + x[i]! * x[i]!;
  const h = Math.floor(win / 2);
  for (let f = 0; f < nf; f++) {
    const c = f * hop;
    const a = Math.max(0, c - h), b = Math.min(x.length, c + h);
    out[f] = b > a ? powerToDb((cs[b]! - cs[a]!) / (b - a)) : powerToDb(0);
  }
  return out;
}

/** Hann-weighted mean-square energy in dB per frame (smoother; used for syllable nuclei). */
export function hannEnergyDb(x: Float32Array, hop: number, win: number): Float64Array {
  const nf = frameCount(x.length, hop);
  const out = new Float64Array(nf);
  const w = new Float64Array(win);
  for (let k = 0; k < win; k++) w[k] = 0.5 - 0.5 * Math.cos((2 * Math.PI * (k + 0.5)) / win);
  const h = Math.floor(win / 2);
  for (let f = 0; f < nf; f++) {
    const c = f * hop;
    let acc = 0, ws = 0;
    for (let k = 0; k < win; k++) {
      const i = c - h + k;
      if (i < 0 || i >= x.length) continue;
      acc += w[k]! * x[i]! * x[i]!;
      ws += w[k]!;
    }
    out[f] = ws > 0 ? powerToDb(acc / ws) : powerToDb(0);
  }
  return out;
}
