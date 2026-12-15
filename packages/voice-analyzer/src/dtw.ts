// DTW alignment of speaker-normalised pitch and energy contours against a reference AnalysisResult.
import type { AnalysisResult, Comparison, Contours, NotMeasured } from './types';
import { mean, median, pearson, round } from './util';

const TARGET_HOP_MS = 20; // contours are decimated to this hop before alignment
const MAX_CELLS = 4_000_000;
const PITCH_SCALE_ST = 3; // cost units: 3 st of F0 difference ~ 10 dB of energy difference
const ENERGY_SCALE_DB = 10;
const ENERGY_FLOOR_DB = -50; // energy relative to the speech maximum is clamped here
const MIN_VOICED_PAIRS = 10;
const PATH_POINTS = 100;
const MIN_PITCH_SD_ST = 0.5; // flatter contours have no shape to correlate
const MIN_ENERGY_SD_DB = 1;

const sd = (xs: number[]) => { const mu = mean(xs); return Math.sqrt(mean(xs.map((v) => (v - mu) ** 2))); };

interface Feat { pitch: number[]; voiced: boolean[]; energy: number[]; hopMs: number; spanMs: number }

/** Speech-span features: F0 in st re its own median (gaps interpolated for alignment), energy in dB re its maximum. */
function features(c: Contours): Feat | null {
  const first = c.speech.indexOf(1);
  const last = c.speech.lastIndexOf(1);
  if (first < 0 || last <= first) return null;
  let step = Math.max(1, Math.round(TARGET_HOP_MS / c.hopMs));
  while (Math.pow((last - first + 1) / step, 2) > MAX_CELLS) step *= 2;
  const hz: (number | null)[] = [];
  const energy: number[] = [];
  for (let f = first; f <= last; f += step) {
    hz.push(c.f0Hz[f] ?? null);
    energy.push(c.energyDbfs[f] ?? -120);
  }
  const voicedHz = hz.filter((v): v is number => v !== null && v > 0);
  const ref = voicedHz.length ? median(voicedHz) : 1;
  const st = hz.map((v) => (v !== null && v > 0 ? 12 * Math.log2(v / ref) : null));
  const pitch = interpolateGaps(st);
  const emax = Math.max(...energy);
  return {
    pitch,
    voiced: st.map((v) => v !== null),
    energy: energy.map((e) => Math.max(ENERGY_FLOOR_DB, e - emax)),
    hopMs: c.hopMs * step,
    spanMs: (last - first + 1) * c.hopMs,
  };
}

function interpolateGaps(xs: (number | null)[]): number[] {
  const idx: number[] = [];
  xs.forEach((v, i) => { if (v !== null) idx.push(i); });
  if (idx.length === 0) return xs.map(() => 0);
  const out = new Array<number>(xs.length);
  for (let i = 0; i < xs.length; i++) {
    const v = xs[i];
    if (v !== null && v !== undefined) { out[i] = v; continue; }
    // Nearest voiced neighbours.
    let lo = -1, hi = -1;
    for (const k of idx) { if (k < i) lo = k; else { hi = k; break; } }
    if (lo < 0) out[i] = xs[hi]!;
    else if (hi < 0) out[i] = xs[lo]!;
    else out[i] = xs[lo]! + ((xs[hi]! - xs[lo]!) * (i - lo)) / (hi - lo);
  }
  return out;
}

/** Banded DTW (Sakoe-Chiba band around the length-normalised diagonal). Returns the path as [refIdx, userIdx]. */
export function dtwPath(n: number, m: number, cost: (i: number, j: number) => number): [number, number][] {
  const band = Math.max(5, Math.ceil(0.2 * Math.max(n, m)));
  const D = new Float64Array(n * m).fill(Infinity);
  const slope = n > 1 ? (m - 1) / (n - 1) : 0;
  const inBand = (i: number, j: number) => Math.abs(j - i * slope) <= band;
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < m; j++) {
      if (!inBand(i, j)) continue;
      const c = cost(i, j);
      let best: number;
      if (i === 0 && j === 0) best = 0;
      else {
        best = Infinity;
        if (i > 0) best = Math.min(best, D[(i - 1) * m + j]!);
        if (j > 0) best = Math.min(best, D[i * m + j - 1]!);
        if (i > 0 && j > 0) best = Math.min(best, D[(i - 1) * m + j - 1]!);
      }
      D[i * m + j] = c + best;
    }
  }
  const path: [number, number][] = [[n - 1, m - 1]];
  let i = n - 1, j = m - 1;
  while (i > 0 || j > 0) {
    if (i === 0) j--;
    else if (j === 0) i--;
    else {
      const diag = D[(i - 1) * m + j - 1]!, up = D[(i - 1) * m + j]!, left = D[i * m + j - 1]!;
      if (diag <= up && diag <= left) { i--; j--; } else if (up <= left) i--; else j--;
    }
    path.push([i, j]);
  }
  return path.reverse();
}

export function compare(user: AnalysisResult, reference: AnalysisResult, notes: NotMeasured[] = []): Comparison | null {
  const u = features(user.contours);
  const r = features(reference.contours);
  if (!u || !r) return null;
  const n = r.pitch.length, m = u.pitch.length;
  const cost = (i: number, j: number) =>
    Math.abs(r.pitch[i]! - u.pitch[j]!) / PITCH_SCALE_ST + Math.abs(r.energy[i]! - u.energy[j]!) / ENERGY_SCALE_DB;
  const path = dtwPath(n, m, cost);

  const pr: number[] = [], pu: number[] = [], er: number[] = [], eu: number[] = [];
  let timing = 0;
  const scale = m > 1 ? (n - 1) / (m - 1) : 0; // user index -> reference index under uniform tempo
  for (const [i, j] of path) {
    er.push(r.energy[i]!); eu.push(u.energy[j]!);
    if (r.voiced[i] && u.voiced[j]) { pr.push(r.pitch[i]!); pu.push(u.pitch[j]!); }
    timing += Math.abs(j * scale - i) * r.hopMs;
  }
  const absDiff = (a: number[], b: number[]) => mean(a.map((v, k) => Math.abs(v - b[k]!)));
  const enoughPitch = pr.length >= MIN_VOICED_PAIRS;
  const pitchShaped = enoughPitch && sd(pr) >= MIN_PITCH_SD_ST && sd(pu) >= MIN_PITCH_SD_ST;
  const energyShaped = sd(er) >= MIN_ENERGY_SD_DB && sd(eu) >= MIN_ENERGY_SD_DB;
  const pc = pitchShaped ? pearson(pr, pu) : null;
  const ec = energyShaped ? pearson(er, eu) : null;
  if (!enoughPitch) {
    const why = `fewer than ${MIN_VOICED_PAIRS} aligned frames voiced in both recordings`;
    notes.push({ field: 'comparison.pitchDistance', code: 'too-few-voiced', reason: why });
    notes.push({ field: 'comparison.pitchCorrelation', code: 'too-few-voiced', reason: why });
  } else if (pc === null) {
    notes.push({ field: 'comparison.pitchCorrelation', code: 'flat-contour', reason: `a pitch contour varies less than ${MIN_PITCH_SD_ST} st` });
  }
  if (ec === null) notes.push({ field: 'comparison.energyCorrelation', code: 'flat-contour', reason: `an energy contour varies less than ${MIN_ENERGY_SD_DB} dB` });
  const stride = Math.max(1, Math.ceil(path.length / PATH_POINTS));
  const sampled = path.filter((_, k) => k % stride === 0 || k === path.length - 1)
    .map(([i, j]) => [Math.round(i * r.hopMs), Math.round(j * u.hopMs)] as [number, number]);
  const ud = user.pitch.final?.direction ?? null;
  const rd = reference.pitch.final?.direction ?? null;
  return {
    durationRatio: { value: round(u.spanMs / r.spanMs, 2), unit: 'ratio' },
    pitchDistance: enoughPitch ? { value: round(absDiff(pr, pu), 2), unit: 'st' } : null,
    pitchCorrelation: pc === null ? null : { value: round(pc, 2), unit: 'r' },
    energyDistance: { value: round(absDiff(er, eu), 1), unit: 'dB' },
    energyCorrelation: ec === null ? null : { value: round(ec, 2), unit: 'r' },
    timingDeviation: { value: Math.round(timing / path.length), unit: 'ms' },
    path: sampled,
    finalMovement: { user: ud, reference: rd, same: ud && rd ? ud === rd : null },
  };
}
