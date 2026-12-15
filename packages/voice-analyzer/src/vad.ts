// Voice activity detection: frame energy against a threshold adapted to each recording's noise floor and peak level,
// with hysteresis, a 200 ms hangover (gaps shorter than a pause are speech) and voicing confirmation.
import { percentile } from './util';

export const MIN_PAUSE_MS = 200; // shorter silent gaps are not pauses (hangover)
const MIN_SPEECH_MS = 60; // shorter bursts are clicks
const MIN_VOICED_FRAMES = 3; // a speech segment must contain some voicing (rejects knocks and noise bursts)
const MIN_DYNAMIC_DB = 12; // peak minus noise floor needed for the energy mode

export interface VadResult {
  /** 1 = speech per frame. */
  speech: Uint8Array;
  /** Inclusive frame ranges. */
  segments: [number, number][];
  mode: 'energy' | 'voicing' | 'none';
  thresholdDb: number | null;
}

/**
 * `excluded` (optional) marks frames that can never be speech and are ignored when finding the loudness peak
 * (flat stretches such as mains hum, see stationary.ts); they still count towards the noise floor.
 */
export function vad(energy: Float64Array, voiced: Float64Array, hopMs: number, excluded?: Uint8Array): VadResult {
  const nf = energy.length;
  const speech = new Uint8Array(nf);
  if (nf === 0) return { speech, segments: [], mode: 'none', thresholdDb: null };
  const noise = percentile(energy, 5);
  let peak = percentile(energy, 95);
  if (excluded) {
    const kept: number[] = [];
    for (let f = 0; f < nf; f++) if (!excluded[f]) kept.push(energy[f]!);
    if (kept.length === 0) return { speech, segments: [], mode: 'none', thresholdDb: null };
    peak = percentile(kept, 95);
  }
  let mode: VadResult['mode'];
  let thresholdDb: number | null = null;
  if (peak - noise >= MIN_DYNAMIC_DB) {
    mode = 'energy';
    // Effective floor never more than 50 dB under the peak (digital silence would otherwise drag it to -120).
    const floor = Math.max(noise, peak - 50);
    const hi = floor + Math.min(25, Math.max(9, 0.4 * (peak - floor)));
    const lo = hi - 4;
    thresholdDb = hi;
    // Forward hysteresis: enter at hi, leave under lo.
    let on = false;
    for (let f = 0; f < nf; f++) {
      const e = energy[f]!;
      if (!on && e >= hi) on = true;
      else if (on && e < lo) on = false;
      speech[f] = on ? 1 : 0;
    }
    // Symmetric hysteresis: extend each onset backwards while above lo.
    for (let f = nf - 1; f > 0; f--) if (speech[f] && !speech[f - 1] && energy[f - 1]! >= lo) speech[f - 1] = 1;
  } else {
    // No energy contrast (e.g. continuous phonation, or noise only): speech = loud voiced frames.
    mode = 'voicing';
    for (let f = 0; f < nf; f++) speech[f] = voiced[f]! > 0 && energy[f]! >= peak - 20 && energy[f]! >= -70 ? 1 : 0;
  }
  if (excluded) for (let f = 0; f < nf; f++) if (excluded[f]) speech[f] = 0;
  // Hangover: fill gaps shorter than a pause.
  const maxGap = Math.round(MIN_PAUSE_MS / hopMs);
  let segs = runs(speech);
  for (let k = 1; k < segs.length; k++) {
    const gap = segs[k]![0] - segs[k - 1]![1] - 1;
    if (gap < maxGap) for (let f = segs[k - 1]![1] + 1; f < segs[k]![0]; f++) speech[f] = 1;
  }
  segs = runs(speech);
  const minLen = Math.round(MIN_SPEECH_MS / hopMs);
  for (const [a, b] of segs) {
    let v = 0;
    for (let f = a; f <= b; f++) if (voiced[f]! > 0) v++;
    if (b - a + 1 < minLen || v < MIN_VOICED_FRAMES) for (let f = a; f <= b; f++) speech[f] = 0;
  }
  segs = runs(speech);
  if (segs.length === 0) mode = 'none';
  return { speech, segments: segs, mode, thresholdDb };
}

export function runs(mask: ArrayLike<number>): [number, number][] {
  const out: [number, number][] = [];
  let i = 0;
  while (i < mask.length) {
    if (!mask[i]) { i++; continue; }
    let j = i;
    while (j + 1 < mask.length && mask[j + 1]) j++;
    out.push([i, j]);
    i = j + 1;
  }
  return out;
}
