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
 */
export function yin(x: Float32Array, sr: number, hop: number, win: number, nFrames: number, analyse: (f: number) => boolean): PitchTrack {
  const tauMin = Math.max(2, Math.floor(sr / MAX_F0));
  const tauMax = Math.ceil(sr / MIN_F0);
  const f0 = new Float64Array(nFrames);
  const conf = new Float64Array(nFrames);
  const buf = new Float64Array(win + tauMax + 1);
  const d = new Float64Array(tauMax + 2);
  const dn = new Float64Array(tauMax + 2);
  const half = Math.floor(win / 2);
  for (let f = 0; f < nFrames; f++) {
    if (!analyse(f)) continue;
    const s = f * hop - half;
    for (let k = 0; k < buf.length; k++) {
      const i = s + k;
      buf[k] = i >= 0 && i < x.length ? x[i]! : 0;
    }
    // Step 2: difference function.
    for (let tau = 1; tau <= tauMax + 1; tau++) {
      let acc = 0;
      for (let j = 0; j < win; j++) { const v = buf[j]! - buf[j + tau]!; acc += v * v; }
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
    // Step 5: parabolic interpolation on the raw difference function.
    const a = d[best - 1]!, b = d[best]!, c = d[best + 1]!;
    const den = a - 2 * b + c;
    let delta = den > 0 ? (a - c) / (2 * den) : 0;
    if (!Number.isFinite(delta) || Math.abs(delta) > 1) delta = 0;
    const hz = sr / (best + delta);
    if (hz >= MIN_F0 * 0.97 && hz <= MAX_F0 * 1.03) f0[f] = hz;
  }
  return { f0, conf };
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
