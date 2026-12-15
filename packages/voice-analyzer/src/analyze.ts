// Tier 1 analysis pipeline: quality gate -> resample to 16 kHz -> energy -> YIN F0 -> VAD -> pauses ->
// syllable nuclei -> rate -> pitch statistics -> final movement -> prominence -> optional DTW comparison.
import { compare } from './dtw';
import { energyDb, frameCount, hannEnergyDb } from './frames';
import { octaveGuard, yin } from './pitch';
import { removeDcAndRumble } from './prefilter';
import { resample } from './resample';
import { findStationary } from './stationary';
import { syllableNuclei } from './syllables';
import type { AnalysisResult, AnalyzeOptions, FinalMovement, Measure, NotMeasured, NotMeasuredCode, Pause, QualityFlag, Span, Syllable, Unit } from './types';
import { ampToDb, lsSlope, mean, median, percentile, powerToDb, round } from './util';
import { vad } from './vad';

export const ANALYSIS_RATE = 16000;
const HOP = 160; // 10 ms
const HOP_MS = 10;
const ENERGY_WIN = 400; // 25 ms
const INTENSITY_WIN = 800; // 50 ms Hann, smooth enough for syllable peaks
const YIN_WIN = 512; // 32 ms, >= 2 periods of 60 Hz
const MIN_ANALYSIS_MS = 100;
const LONG_TAKE_MS = 10_000; // from here on a take that is voiced almost all the time is not speech
const MAX_VOICED_SHARE = 0.9;
const STATIONARY_TAKE_SHARE = 0.5; // flat loud frames above this share of the take explain a "no speech" result
const MIN_VOICED_FOR_RANGE = 20; // frames (200 ms)
const MIN_VOICED_FOR_FINAL = 10; // frames (100 ms)
const FINAL_WINDOW_FRAMES = 50; // 500 ms
const FINAL_MAX_GAP = 10; // unvoiced frames allowed inside the last voiced stretch (100 ms)
const FINAL_THRESHOLD_ST = 1.5;
const MIN_SPAN_FOR_RATE_MS = 500;
const CLIP_FULL_SCALE = 0.999;
const CLIP_FLAT_MIN = 0.25;
const CLIP_FLAT_RUN = 3;

const m = <U extends Unit>(value: number, unit: U, digits = 1): Measure<U> => ({ value: round(value, digits), unit });

export function analyze(samples: Float32Array, sampleRate: number, opts: AnalyzeOptions = {}): AnalysisResult {
  if (!Number.isFinite(sampleRate) || sampleRate < 1000 || sampleRate > 1_000_000) {
    throw new RangeError(`sampleRate out of range: ${sampleRate}`);
  }
  const notMeasured: NotMeasured[] = [];
  const nm = (field: string, code: NotMeasuredCode, reason: string) => notMeasured.push({ field, code, reason });
  const flags: QualityFlag[] = [];

  // Sanitise: NaN/Infinity -> 0. The input is only copied when it holds such samples (a 10-minute 48 kHz take is 115 MB).
  let nonFinite = 0;
  for (let i = 0; i < samples.length; i++) if (!Number.isFinite(samples[i]!)) nonFinite++;
  let x = samples;
  if (nonFinite) {
    x = new Float32Array(samples.length);
    for (let i = 0; i < samples.length; i++) { const v = samples[i]!; if (Number.isFinite(v)) x[i] = v; }
  }
  if (nonFinite) flags.push('non-finite-samples');
  const durationMs = (x.length / sampleRate) * 1000;

  // Quality gate on the original samples.
  const level = levels(x);
  const result: AnalysisResult = {
    schema: 'voice-analyzer/1',
    input: { sampleRate, samples: x.length, duration: m(durationMs, 'ms', 0), analysisRate: ANALYSIS_RATE, nonFiniteSamples: nonFinite },
    quality: {
      rms: level ? m(ampToDb(level.rms), 'dBFS') : null,
      peak: level ? m(ampToDb(level.peak), 'dBFS') : null,
      clipping: level ? m(level.clipPct, '%', 2) : null,
      noiseFloor: null, speechLevel: null, snr: null, flags,
    },
    speech: { detected: false, segments: [], latency: null, span: null, phonation: null, pauses: [], pauseCount: null, longestPause: null, meanPause: null, totalPause: null },
    rate: { syllableCount: null, speechRate: null, articulationRate: null },
    pitch: { voiced: null, median: null, p5: null, p95: null, range: null, final: null },
    syllables: [],
    contours: { hopMs: HOP_MS, f0Hz: [], voicing: [], energyDbfs: [], speech: [] },
    comparison: null,
    notMeasured,
  };
  if (level && level.clipPct >= 0.1) flags.push('clipping');
  if (durationMs < 500) flags.push('too-short');

  const allSpeechFields = ['quality.noiseFloor', 'quality.speechLevel', 'quality.snr', 'speech.latency', 'speech.span', 'speech.phonation',
    'speech.pauseCount', 'rate.syllableCount', 'rate.speechRate', 'rate.articulationRate', 'pitch.voiced', 'pitch.median', 'pitch.range', 'pitch.final'];
  if (x.length === 0) {
    for (const f of ['quality.rms', 'quality.peak', 'quality.clipping', ...allSpeechFields]) nm(f, 'empty', 'empty buffer');
    finishComparison(result, opts, nm, true);
    return result;
  }
  if (durationMs < MIN_ANALYSIS_MS) {
    for (const f of allSpeechFields) nm(f, 'too-short', `buffer shorter than ${MIN_ANALYSIS_MS} ms`);
    finishComparison(result, opts, nm, true);
    return result;
  }

  // Everything below runs at 16 kHz, so results do not depend on the input rate.
  const y = removeDcAndRumble(resample(x, sampleRate, ANALYSIS_RATE), ANALYSIS_RATE); // DC offset and rumble must not look like signal
  const nf = frameCount(y.length, HOP);
  const energy = energyDb(y, HOP, ENERGY_WIN);
  const intensity = hannEnergyDb(y, HOP, INTENSITY_WIN);
  const loud = percentile(energy, 95);
  const gate = Math.max(loud - 50, -90);
  // Periodicity alone is not speech: frames in a long flat stretch of the envelope (hum, fan) are never tracked or voiced.
  const flat = findStationary(energy);
  const track = yin(y, ANALYSIS_RATE, HOP, YIN_WIN, nf, (f) => energy[f]! >= gate && !flat.mask[f]);
  const f0 = octaveGuard(track.f0);
  const v = vad(energy, f0, HOP_MS, flat.mask);
  let voicedFrames = 0;
  for (let f = 0; f < nf; f++) if (f0[f]! > 0) voicedFrames++;
  // Human speech is never voiced nearly all the time (consonants, breaths, pauses). A long take that is voiced
  // over 90 % of the time is a mechanical or synthetic periodic source; refuse to turn it into speech numbers.
  const alwaysVoiced = durationMs >= LONG_TAKE_MS && voicedFrames > MAX_VOICED_SHARE * nf;
  if (alwaysVoiced) { v.speech.fill(0); v.segments = []; v.mode = 'none'; }
  const speechFrames: number[] = [];
  for (let f = 0; f < nf; f++) if (v.speech[f]) speechFrames.push(f);

  result.contours = {
    hopMs: HOP_MS,
    f0Hz: Array.from(f0, (hz) => (hz > 0 ? round(hz, 1) : null)),
    voicing: Array.from(track.conf, (c) => round(c, 2)),
    energyDbfs: Array.from(energy, (e) => round(e, 1)),
    speech: Array.from(v.speech),
  };

  // Noise floor / speech level / SNR.
  const nonSpeech: number[] = [];
  for (let f = 0; f < nf; f++) if (!v.speech[f]) nonSpeech.push(energy[f]!);
  if (alwaysVoiced) nm('quality.noiseFloor', 'continuous-voicing', 'no part of the take is a background to measure');
  else if (nonSpeech.length >= 10) result.quality.noiseFloor = m(median(nonSpeech), 'dBFS');
  else nm('quality.noiseFloor', 'no-silence', 'less than 100 ms of non-speech to measure noise on');
  if (speechFrames.length) {
    result.quality.speechLevel = m(powerToDb(mean(speechFrames.map((f) => 10 ** (energy[f]! / 10)))), 'dBFS');
  }

  if (v.segments.length === 0) {
    flags.push('no-speech');
    let code: NotMeasuredCode = 'no-speech';
    let why = 'no speech detected: level never rose 12 dB above the noise floor with voicing, and no loud voiced frames';
    if (alwaysVoiced) {
      code = 'continuous-voicing';
      why = `voiced for ${Math.round((100 * voicedFrames) / nf)} % of a ${Math.round(durationMs / 1000)} s take: a steady periodic source, not speech`;
    } else if (flat.loudFrames >= STATIONARY_TAKE_SHARE * nf) {
      code = 'stationary-signal';
      why = 'the signal is stationary (flat level for seconds, like mains hum or a fan): periodicity without modulation is not speech';
    }
    for (const f of allSpeechFields.slice(1)) if (f !== 'quality.noiseFloor') nm(f, code, why);
    finishComparison(result, opts, nm, true);
    return result;
  }
  const sl = result.quality.speechLevel!.value;
  if (result.quality.noiseFloor && result.quality.noiseFloor.value <= -119.9) {
    nm('quality.snr', 'digital-silence', 'the non-speech parts are digital silence, so the ratio is unbounded');
  } else if (result.quality.noiseFloor) {
    result.quality.snr = m(sl - result.quality.noiseFloor.value, 'dB');
    if (result.quality.snr.value < 15) flags.push('noisy');
  } else nm('quality.snr', 'no-silence', 'needs a noise floor');
  if (sl < -45) flags.push('too-quiet');

  // Speech segments and pauses.
  const toSpan = ([a, b]: [number, number]): Span => ({
    startMs: Math.max(0, a * HOP_MS - HOP_MS / 2),
    endMs: Math.min(Math.round(durationMs), b * HOP_MS + HOP_MS / 2),
  });
  const segs = v.segments.map(toSpan);
  const pauses: Pause[] = [];
  for (let k = 1; k < segs.length; k++) {
    // VAD hangover already merged gaps shorter than MIN_PAUSE_MS, so every remaining gap is a pause.
    const p = { startMs: segs[k - 1]!.endMs, endMs: segs[k]!.startMs };
    pauses.push({ ...p, durationMs: p.endMs - p.startMs });
  }
  const spanMs = segs[segs.length - 1]!.endMs - segs[0]!.startMs;
  const phonMs = segs.reduce((s, g) => s + g.endMs - g.startMs, 0);
  result.speech = {
    detected: true,
    segments: segs,
    latency: m(segs[0]!.startMs, 'ms', 0),
    span: m(spanMs, 'ms', 0),
    phonation: m(phonMs, 'ms', 0),
    pauses,
    pauseCount: m(pauses.length, 'count', 0),
    longestPause: pauses.length ? m(Math.max(...pauses.map((p) => p.durationMs)), 'ms', 0) : null,
    meanPause: pauses.length ? m(mean(pauses.map((p) => p.durationMs)), 'ms', 0) : null,
    totalPause: m(pauses.reduce((s, p) => s + p.durationMs, 0), 'ms', 0),
  };
  if (!pauses.length) {
    nm('speech.longestPause', 'no-pauses', 'no pauses (silent gaps >= 200 ms) inside the speech');
    nm('speech.meanPause', 'no-pauses', 'no pauses (silent gaps >= 200 ms) inside the speech');
  }

  // Pitch statistics over voiced frames inside speech.
  const voicedHz = speechFrames.map((f) => f0[f]!).filter((hz) => hz > 0);
  result.pitch.voiced = m(voicedHz.length * HOP_MS, 'ms', 0);
  if (voicedHz.length >= MIN_VOICED_FOR_RANGE) {
    const p5 = percentile(voicedHz, 5), p95 = percentile(voicedHz, 95);
    result.pitch.median = m(median(voicedHz), 'Hz');
    result.pitch.p5 = m(p5, 'Hz');
    result.pitch.p95 = m(p95, 'Hz');
    result.pitch.range = m(12 * Math.log2(p95 / p5), 'st', 2);
  } else {
    const why = `less than ${MIN_VOICED_FOR_RANGE * HOP_MS} ms of voiced speech`;
    for (const f of ['pitch.median', 'pitch.range']) nm(f, 'too-few-voiced', why);
  }
  result.pitch.final = finalMovement(f0, v.speech);
  if (!result.pitch.final) nm('pitch.final', 'too-few-voiced', `last voiced stretch shorter than ${MIN_VOICED_FOR_FINAL * HOP_MS} ms`);

  // Syllables, rate, prominence.
  const nuclei = syllableNuclei(intensity, v.segments, f0);
  if (nuclei.length === 0) {
    // Speech was found but not one syllable nucleus: that is "not measured", not a measured zero.
    const why = 'no syllable nucleus found in the speech (level too flat or no clear voicing)';
    for (const f of ['rate.syllableCount', 'rate.speechRate', 'rate.articulationRate']) nm(f, 'no-syllables', why);
  } else if (spanMs >= MIN_SPAN_FOR_RATE_MS) {
    result.rate.syllableCount = m(nuclei.length, 'count', 0);
    result.rate.speechRate = m(nuclei.length / (spanMs / 1000), 'syll/s', 2);
    result.rate.articulationRate = m(nuclei.length / (phonMs / 1000), 'syll/s', 2);
  } else {
    result.rate.syllableCount = m(nuclei.length, 'count', 0);
    nm('rate.speechRate', 'too-short', `speech span shorter than ${MIN_SPAN_FOR_RATE_MS} ms`);
    nm('rate.articulationRate', 'too-short', `speech span shorter than ${MIN_SPAN_FOR_RATE_MS} ms`);
  }
  result.syllables = prominence(nuclei, intensity, f0);
  if (nuclei.length < 3) nm('syllables.prominence', 'too-few-syllables', 'relative prominence needs at least 3 syllables');

  finishComparison(result, opts, nm, false);
  return result;
}

function finishComparison(result: AnalysisResult, opts: AnalyzeOptions, nm: (f: string, c: NotMeasuredCode, r: string) => void, noUserSpeech: boolean) {
  if (!opts.reference) { nm('comparison', 'no-reference', 'no reference recording given'); return; }
  if (noUserSpeech) { nm('comparison', 'no-speech', 'no speech in this recording'); return; }
  const notes: NotMeasured[] = [];
  result.comparison = compare(result, opts.reference, notes);
  result.notMeasured.push(...notes);
  if (!result.comparison) nm('comparison', 'reference-unusable', 'the reference has no speech contours');
}

interface Levels { rms: number; peak: number; clipPct: number }
function levels(x: Float32Array): Levels | null {
  if (x.length === 0) return null;
  let ss = 0, peak = 0, clipped = 0;
  for (let i = 0; i < x.length; i++) { const a = Math.abs(x[i]!); ss += a * a; if (a > peak) peak = a; }
  // Clipped: at full scale, or inside a run of >= 3 identical extreme samples (clipping below full scale).
  let i = 0;
  while (i < x.length) {
    const a = Math.abs(x[i]!);
    let j = i + 1;
    while (j < x.length && x[j] === x[i]) j++;
    const run = j - i;
    if (a >= CLIP_FULL_SCALE || (a >= CLIP_FLAT_MIN && run >= CLIP_FLAT_RUN)) clipped += run;
    i = j;
  }
  return { rms: Math.sqrt(ss / x.length), peak, clipPct: (100 * clipped) / x.length };
}

function finalMovement(f0: Float64Array, speech: Uint8Array): FinalMovement | null {
  let last = -1;
  for (let f = f0.length - 1; f >= 0; f--) if (speech[f] && f0[f]! > 0) { last = f; break; }
  if (last < 0) return null;
  const t: number[] = [], st: number[] = [];
  let gap = 0, first = last;
  for (let f = last; f >= 0 && last - f < FINAL_WINDOW_FRAMES; f--) {
    if (f0[f]! > 0) { gap = 0; first = f; t.unshift(f * HOP_MS / 1000); st.unshift(12 * Math.log2(f0[f]!)); }
    else if (++gap > FINAL_MAX_GAP) break;
  }
  if (t.length < MIN_VOICED_FOR_FINAL) return null;
  const slope = lsSlope(t, st);
  if (slope === null) return null;
  const durS = (last - first) * HOP_MS / 1000;
  const change = slope * durS;
  return {
    direction: change >= FINAL_THRESHOLD_ST ? 'rise' : change <= -FINAL_THRESHOLD_ST ? 'fall' : 'level',
    change: m(change, 'st', 2),
    slope: m(slope, 'st/s', 1),
    window: { startMs: first * HOP_MS, endMs: last * HOP_MS },
  };
}

function prominence(nuclei: { peak: number; start: number; end: number }[], intensity: Float64Array, f0: Float64Array): Syllable[] {
  const f0At = (p: number) => {
    const vs: number[] = [];
    for (let k = Math.max(0, p - 3); k <= Math.min(f0.length - 1, p + 3); k++) if (f0[k]! > 0) vs.push(f0[k]!);
    return vs.length ? median(vs) : null;
  };
  const peaksDb = nuclei.map((n) => intensity[n.peak]!);
  const hz = nuclei.map((n) => f0At(n.peak));
  const voicedHz = hz.filter((h): h is number => h !== null);
  const medDb = nuclei.length >= 3 ? median(peaksDb) : null;
  const medHz = voicedHz.length >= 3 ? median(voicedHz) : null;
  return nuclei.map((n, k) => {
    const relI = medDb === null ? null : peaksDb[k]! - medDb;
    const h = hz[k] ?? null;
    const relF = medHz === null || h === null ? null : 12 * Math.log2(h / medHz);
    return {
      peakMs: n.peak * HOP_MS,
      startMs: n.start * HOP_MS,
      endMs: n.end * HOP_MS,
      duration: m((n.end - n.start) * HOP_MS, 'ms', 0),
      relIntensity: relI === null ? null : m(relI, 'dB'),
      relF0: relF === null ? null : m(relF, 'st', 2),
      f0: h === null ? null : m(h, 'Hz'),
      prominent: (relI !== null && relI >= 3) || (relF !== null && relF >= 2),
    };
  });
}
