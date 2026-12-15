// F0 tracking with YIN (de Cheveigne & Kawahara 2002) plus an octave-error guard.
import { median } from './util';

export const MIN_F0 = 60;
export const MAX_F0 = 600;
const YIN_THRESHOLD = 0.15; // absolute threshold for the first dip (YIN step 4)
const VOICED_MAX = 0.3; // frames whose best d'(tau) is above this are unvoiced

export interface PitchTrack {
  /** F0 in Hz per frame, 0 = unvoiced. */
  f0: Float64Array;
  /** 1 - d'(tau*) clamped to 0..1 (0 for frames not analysed). */
  conf: Float64Array;
}

/**
 * YIN per frame. Frame f is centred at sample f * hop; integration window `win` samples.
 * `analyse[f]` false skips the frame (unvoiced, conf 0) - used to skip silence.
 *
 * Speed (audit L8): the difference function over every lag is the cost. It is evaluated on a 2x decimated copy
 * of the signal (a quarter of the multiply-adds: half the lags times half the window), the YIN decision runs
 * there, and the lag is then refined on the full-rate signal over +-3 lags with parabolic interpolation, so
 * the reported F0 keeps full-rate precision. Signals below 12 kHz are tracked directly.
 */
export function yin(x: Float32Array, sr: number, hop: number, win: number, nFrames: number, analyse: (f: number) => boolean): PitchTrack {
  const f0 = new Float64Array(nFrames);
  const conf = new Float64Array(nFrames);
  if (nFrames === 0) return { f0, conf };
  const dec = sr >= 12000 && win >= 64;
  const coarse = dec ? decimate2(x) : x;
  const r = dec ? 2 : 1; // full-rate lags per coarse lag
  const csr = sr / r;
  const cwin = Math.floor(win / r);
  const tauMin = Math.max(2, Math.floor(csr / MAX_F0));
  const tauMax = Math.ceil(csr / MIN_F0);
  const buf = new Float64Array(cwin + tauMax + 1);
  const d = new Float64Array(tauMax + 2);
  const dn = new Float64Array(tauMax + 2);
  const half = Math.floor(cwin / 2);
  // Full-rate refinement buffers.
  const fTauMin = Math.max(2, Math.floor(sr / MAX_F0));
  const fTauMax = Math.ceil(sr / MIN_F0);
  const fHalf = Math.floor(win / 2);
  const fBuf = dec ? new Float64Array(win + 2 * REFINE + 2 + fTauMax + 2) : null;
  const dd = new Float64Array(2 * REFINE + 3);
  for (let f = 0; f < nFrames; f++) {
    if (!analyse(f)) continue;
    const s = Math.round((f * hop) / r) - half;
    for (let k = 0; k < buf.length; k++) {
      const i = s + k;
      buf[k] = i >= 0 && i < coarse.length ? coarse[i]! : 0;
    }
    // Step 2: difference function.
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let acc = 0;
      for (let j = 0; j < cwin; j++) { const v = buf[j]! - buf[j + tau]!; acc += v * v; }
      d[tau] = acc;
    }
    // Step 3: cumulative mean normalised difference.
    dn[0] = 1;
    let run = 0;
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      run += d[tau]!;
      dn[tau] = run > 1e-12 ? (d[tau]! * tau) / run : 1;
    }
    // Step 4: absolute threshold, then walk down to the local minimum.
    let best = -1;
    for (let tau = tauMin; tau <= tauMax; tau++) {
      if (dn[tau]! < YIN_THRESHOLD) {
        while (tau + 1 <= tauMax && dn[tau + 1]! < dn[tau]!) tau++;
        best = tau;
        break;
      }
    }
    if (best < 0) {
      // No dip under the threshold: global minimum in range.
      best = tauMin;
      for (let tau = tauMin + 1; tau <= tauMax; tau++) if (dn[tau]! < dn[best]!) best = tau;
    }
    const dmin = dn[best]!;
    conf[f] = Math.min(1, Math.max(0, 1 - dmin));
    // A minimum on the search boundary is not a period inside the F0 range.
    if (dmin > VOICED_MAX || best <= tauMin || best >= tauMax) continue;
    let period: number;
    if (!dec) {
      // Step 5: parabolic interpolation on the raw difference function.
      const a = d[best - 1]!, b = d[best]!, c = d[best + 1]!;
      period = best + parabolic(a, b, c);
    } else {
      // Refine on the full-rate signal around the coarse lag (with the coarse sub-lag offset).
      const a = d[best - 1]!, b = d[best]!, c = d[best + 1]!;
      const centre = Math.round(r * (best + parabolic(a, b, c)));
      const lo = Math.max(1, centre - REFINE), hi = Math.min(fTauMax + 1, centre + REFINE);
      const fs = f * hop - fHalf;
      for (let k = 0; k < win + hi + 1; k++) {
        const i = fs + k;
        fBuf![k] = i >= 0 && i < x.length ? x[i]! : 0;
      }
      let bt = lo, bd = Infinity;
      for (let tau = lo - 1; tau <= hi + 1; tau++) {
        let acc = 0;
        for (let j = 0; j < win; j++) { const v = fBuf![j]! - fBuf![j + tau]!; acc += v * v; }
        dd[tau - (lo - 1)] = acc;
        if (tau >= lo && tau <= hi && acc < bd) { bd = acc; bt = tau; }
      }
      const o = bt - (lo - 1);
      period = bt + parabolic(dd[o - 1]!, dd[o]!, dd[o + 1]!);
      if (bt <= fTauMin || bt >= fTauMax) continue;
    }
    const hz = sr / period;
    if (hz >= MIN_F0 * 0.97 && hz <= MAX_F0 * 1.03) f0[f] = hz;
  }
  return { f0, conf };
}

const REFINE = 3; // full-rate lags searched either side of the coarse lag

function parabolic(a: number, b: number, c: number): number {
  const den = a - 2 * b + c;
  const delta = den > 0 ? (a - c) / (2 * den) : 0;
  return Number.isFinite(delta) && Math.abs(delta) <= 1 ? delta : 0;
}

// 23-tap Blackman-windowed sinc low-pass at 0.22 cycles/sample (3.5 kHz at 16 kHz), then keep every second sample.
const DEC_TAPS = (() => {
  const n = 23, mid = (n - 1) / 2, fc = 0.22;
  const h = new Float64Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const t = i - mid;
    const sinc = t === 0 ? 2 * fc : Math.sin(2 * Math.PI * fc * t) / (Math.PI * t);
    h[i] = sinc * (0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (n - 1)));
    sum += h[i]!;
  }
  for (let i = 0; i < n; i++) h[i] = h[i]! / sum;
  return h;
})();

function decimate2(x: Float32Array): Float32Array {
  const n = Math.ceil(x.length / 2);
  const out = new Float32Array(n);
  const taps = DEC_TAPS, mid = (taps.length - 1) / 2;
  for (let j = 0; j < n; j++) {
    const c = 2 * j;
    let acc = 0;
    if (c - mid >= 0 && c + mid < x.length) {
      for (let k = 0; k < taps.length; k++) acc += taps[k]! * x[c - mid + k]!;
    } else {
      for (let k = 0; k < taps.length; k++) { const i = c - mid + k; if (i >= 0 && i < x.length) acc += taps[k]! * x[i]!; }
    }
    out[j] = acc;
  }
  return out;
}

/**
 * Octave-error guard. For each voiced frame, compare with the median of voiced neighbours within +-radius frames:
 * about an octave above/below (log2 ratio within 1 +- 0.35) -> halve/double; any other jump > 0.75 octave -> unvoiced.
 * Needs >= 5 voiced neighbours, otherwise the frame is left alone. Then voiced runs shorter than minRun frames are dropped.
 */
export function octaveGuard(f0: Float64Array, radius = 15, minRun = 3): Float64Array {
  const out = f0.slice();
  const logs: number[] = [];
  for (let i = 0; i < f0.length; i++) {
    if (f0[i]! <= 0) continue;
    logs.length = 0;
    for (let k = Math.max(0, i - radius); k <= Math.min(f0.length - 1, i + radius); k++) {
      if (k !== i && f0[k]! > 0) logs.push(Math.log2(f0[k]!));
    }
    if (logs.length < 5) continue;
    const dev = Math.log2(f0[i]!) - median(logs);
    if (dev > 0.75) out[i] = Math.abs(dev - 1) < 0.35 ? f0[i]! / 2 : 0;
    else if (dev < -0.75) out[i] = Math.abs(dev + 1) < 0.35 ? f0[i]! * 2 : 0;
  }
  // Drop isolated voiced blips.
  let i = 0;
  while (i < out.length) {
    if (out[i]! <= 0) { i++; continue; }
    let j = i;
    while (j < out.length && out[j]! > 0) j++;
    if (j - i < minRun) for (let k = i; k < j; k++) out[k] = 0;
    i = j;
  }
  return out;
}
