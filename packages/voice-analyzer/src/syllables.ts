// Syllable nuclei after de Jong & Wempe (2009): voiced peaks of a smoothed intensity contour
// with >= 2 dB topographic prominence, no lower than 25 dB under the loudest speech.
import { percentile } from './util';

const MIN_PROMINENCE_DB = 2;
const BELOW_MAX_DB = 25;
const VOICED_SEARCH = 3; // frames either side of the peak in which voicing is looked for

export interface Nucleus { peak: number; start: number; end: number }

/** Returns nuclei as frame indices; start/end are the dips around each nucleus (inclusive frame range). */
export function syllableNuclei(intensity: Float64Array, segments: [number, number][], f0: Float64Array): Nucleus[] {
  if (segments.length === 0) return [];
  const sp: number[] = [];
  for (const [a, b] of segments) for (let f = a; f <= b; f++) sp.push(intensity[f]!);
  const floor = percentile(sp, 99) - BELOW_MAX_DB;
  const out: Nucleus[] = [];
  for (const [a, b] of segments) {
    const peaks: number[] = [];
    for (let i = a; i <= b; i++) {
      const v = intensity[i]!;
      const left = i > a ? intensity[i - 1]! : -Infinity;
      const right = i < b ? intensity[i + 1]! : -Infinity;
      // Strictly above the left neighbour, not below the right one (first frame of a plateau).
      if (!(v > left && v >= right) || v < floor) continue;
      if (prominence(intensity, i, a, b) < MIN_PROMINENCE_DB) continue;
      if (!voicedNear(f0, i, a, b)) continue;
      peaks.push(i);
    }
    for (let k = 0; k < peaks.length; k++) {
      const p = peaks[k]!;
      const start = k === 0 ? a : argmin(intensity, peaks[k - 1]!, p);
      const end = k === peaks.length - 1 ? b : argmin(intensity, p, peaks[k + 1]!);
      out.push({ peak: p, start, end });
    }
  }
  return out;
}

/** Topographic prominence of the peak at i within [a, b]: height above the higher of the two key dips. */
function prominence(y: Float64Array, i: number, a: number, b: number): number {
  const v = y[i]!;
  let lmin = v;
  for (let k = i - 1; k >= a; k--) { if (y[k]! > v) break; lmin = Math.min(lmin, y[k]!); }
  let rmin = v;
  for (let k = i + 1; k <= b; k++) { if (y[k]! > v) break; rmin = Math.min(rmin, y[k]!); }
  return v - Math.max(lmin, rmin);
}

function voicedNear(f0: Float64Array, i: number, a: number, b: number): boolean {
  for (let k = Math.max(a, i - VOICED_SEARCH); k <= Math.min(b, i + VOICED_SEARCH); k++) if (f0[k]! > 0) return true;
  return false;
}

function argmin(y: Float64Array, from: number, to: number): number {
  let m = from;
  for (let k = from + 1; k <= to; k++) if (y[k]! < y[m]!) m = k;
  return m;
}
