// Frame-level energy contours. Frame i is centred at sample i * hop (centre-aligned, zero-padded at the edges).
import { powerToDb } from './util';

export function frameCount(n: number, hop: number): number {
  return n === 0 ? 0 : Math.floor((n - 1) / hop) + 1;
}

const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));

/**
 * Rectangular-window mean-square energy in dB per frame (mean over the in-buffer part of the window).
 * Window edges sit on a grid of gcd(hop, win/2) samples, so prefix sums are kept per grid block (a few
 * hundred KB for a 10-minute take) instead of per sample (tens of MB) and stay exact on digital silence.
 */
export function energyDb(x: Float32Array, hop: number, win: number): Float64Array {
  const nf = frameCount(x.length, hop);
  const out = new Float64Array(nf);
  const h = Math.floor(win / 2);
  const g = Math.max(1, gcd(hop, h));
  const nb = Math.ceil(x.length / g);
  const cs = new Float64Array(nb + 1); // cs[k] = sum of x^2 over samples [0, k * g)
  for (let k = 0; k < nb; k++) {
    let acc = 0;
    const end = Math.min(x.length, (k + 1) * g);
    for (let i = k * g; i < end; i++) acc += x[i]! * x[i]!;
    cs[k + 1] = cs[k]! + acc;
  }
  const at = (i: number) => (i >= x.length ? cs[nb]! : cs[i / g]!); // i is a multiple of g, or x.length
  for (let f = 0; f < nf; f++) {
    const c = f * hop;
    const a = Math.max(0, c - h), b = Math.min(x.length, c + h);
    out[f] = b > a ? powerToDb((at(b) - at(a)) / (b - a)) : powerToDb(0);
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
