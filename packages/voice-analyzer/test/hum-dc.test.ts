// Regression tests for audit M11 (mains hum, DC offset, stationary and always-voiced signals) and L8 (speed),
// plus more realistic synthetic speech than the harmonic AM voices used elsewhere.
//
// WHAT IS NOT VALIDATED HERE (all signals below are synthetic):
// - No recorded human speech. The vowels are a pulse train through three formant resonators: no jitter, shimmer,
//   coarticulation, creak, whisper or phone-mic AGC. Fricatives are high-passed white noise bursts.
// - Thresholds in stationary.ts (flat = p90-p10 < 4 dB per 0.5 s, 3 s minimum, 70 Hz high-pass, 90 % voiced limit)
//   are chosen against these probes and against speech-like envelopes, not tuned on a corpus. A real fan or
//   air-conditioner whose level drifts by more than 4 dB per half second would pass as "not stationary".
// - Syllable counts on formant-like CV speech are over-counted (fricative burst before a vowel gives a second
//   nucleus); the assertions below only bound the count. De Jong and Wempe style counting has not been checked
//   against hand-labelled speech here.
// Before trusting the numbers for scoring, run the Fold recordings and a real-hum recording through analyze() and look.
import { describe, expect, it } from 'vitest';
import { analyze, type AnalysisResult } from '../src';
import { removeDcAndRumble } from '../src/prefilter';
import { findStationary } from '../src/stationary';
import { add, concat, cvSpeech, dc, hum, noise, place, silence, syllableEnv, tone, voice } from './synth';

const sr = 16000;
const codes = (r: AnalysisResult, field: string) => r.notMeasured.filter((n) => n.field === field).map((n) => n.code);
const rmsOf = (x: Float32Array, a = 0, b = x.length) => { let s = 0; for (let i = a; i < b; i++) s += x[i]! * x[i]!; return Math.sqrt(s / (b - a)); };

describe('pre-filter', () => {
  it('removes DC and attenuates 50/60 Hz but keeps voice frequencies', () => {
    const run = (hz: number, dcLevel = 0) => { const x = add(tone(4, sr, hz, 0.3), dc(4 * sr, dcLevel)); removeDcAndRumble(x, sr); return rmsOf(x, 2 * sr) / (0.3 / Math.SQRT2); };
    expect(run(200)).toBeGreaterThan(0.97);
    expect(run(100)).toBeGreaterThan(0.8); // inside the voice range: left to the modulation test
    expect(run(60)).toBeLessThan(0.5); // about -6.5 dB
    expect(run(50)).toBeLessThan(0.3); // about -12 dB
    const flat = dc(2 * sr, 0.25);
    removeDcAndRumble(flat, sr);
    expect(Math.max(...Array.from(flat).map(Math.abs))).toBeLessThan(1e-6);
  });
});

describe('stationary detector', () => {
  const env = (n: number, f: (i: number) => number) => Float64Array.from({ length: n }, (_, i) => f(i));
  it('marks a flat 4 s stretch, not a flat 2 s one, not a modulated one', () => {
    expect(findStationary(env(400, () => -46)).mask.reduce((a, b) => a + b, 0)).toBe(400);
    expect(findStationary(env(200, () => -46)).mask.reduce((a, b) => a + b, 0)).toBe(0);
    expect(findStationary(env(800, (i) => -30 - 12 * Math.abs(Math.sin(i / 12)))).mask.reduce((a, b) => a + b, 0)).toBe(0);
  });
  it('does not swallow a flat but louder stretch inside a flat floor', () => {
    const m = findStationary(env(1500, (i) => (i >= 700 && i < 800 ? -20 : -46))).mask;
    expect(m[750]).toBe(0);
    expect(m[100]).toBe(1);
    expect(m[1400]).toBe(1);
  });
});

describe('mains hum (audit M11)', () => {
  for (const hz of [50, 60, 100, 120]) {
    it(`${hz} Hz hum alone is "not measured: stationary-signal", never speech`, () => {
      const r = analyze(add(hum(30, sr, hz, -46), noise(30 * sr, 2e-4, 3)), sr);
      expect(r.speech.detected).toBe(false);
      expect(r.quality.flags).toContain('no-speech');
      expect(r.speech.latency).toBeNull();
      expect(r.speech.phonation).toBeNull();
      expect(r.pitch.median).toBeNull();
      expect(r.rate.syllableCount).toBeNull();
      for (const f of ['speech.latency', 'speech.phonation', 'pitch.median', 'rate.syllableCount']) expect(codes(r, f)).toEqual(['stationary-signal']);
    });
    it(`1.2 s of speech inside 30 s of ${hz} Hz hum at -46 dBFS is found where it is`, () => {
      const speech = voice(1.2, sr, (t) => 180 + 20 * Math.sin(t * 5), 0.15, syllableEnv(4, 0.9));
      const r = analyze(add(add(hum(30, sr, hz, -46), place(speech, 10, 30, sr)), noise(30 * sr, 2e-4, 3)), sr);
      expect(r.speech.detected).toBe(true);
      expect(r.speech.segments.length).toBe(1);
      expect(Math.abs(r.speech.latency!.value - 10000)).toBeLessThan(80);
      expect(Math.abs(r.speech.phonation!.value - 1200)).toBeLessThan(150);
      expect(Math.abs(r.pitch.median!.value / 180 - 1)).toBeLessThan(0.06); // the voice, not the hum
      expect(r.rate.syllableCount!.value).toBe(5);
    });
  }
  it('a hum that is only a few dB above the room noise is still not speech', () => {
    const r = analyze(add(hum(20, sr, 100, -50), noise(20 * sr, 1.5e-3, 4)), sr);
    expect(r.speech.detected).toBe(false);
  });
  it('speech with a short steady vowel inside hum is kept (the vowel is louder than the flat floor)', () => {
    const vowelOnly = voice(1.5, sr, () => 170, 0.2);
    const r = analyze(add(hum(20, sr, 120, -46), place(vowelOnly, 8, 20, sr)), sr);
    expect(r.speech.detected).toBe(true);
    expect(Math.abs(r.speech.latency!.value - 8000)).toBeLessThan(100);
    expect(Math.abs(r.pitch.median!.value / 170 - 1)).toBeLessThan(0.03);
  });
});

describe('DC offset (audit M11)', () => {
  const sp = voice(2, sr, (t) => 150 + 20 * Math.sin(t * 5), 0.2, syllableEnv(4, 0.9));
  const base = add(concat(silence(0.5, sr), sp, silence(0.5, sr)), noise(3 * sr, 3e-4, 4));
  it('0.02 DC changes neither the SNR nor the noisy flag nor the timings', () => {
    const a = analyze(base, sr), b = analyze(add(base, dc(base.length, 0.02)), sr);
    expect(b.quality.flags).not.toContain('noisy');
    expect(Math.abs(b.quality.snr!.value - a.quality.snr!.value)).toBeLessThan(1);
    expect(Math.abs(b.quality.noiseFloor!.value - a.quality.noiseFloor!.value)).toBeLessThan(1);
    expect(b.speech.latency!.value).toBe(a.speech.latency!.value);
    expect(Math.abs(b.speech.phonation!.value - a.speech.phonation!.value)).toBeLessThanOrEqual(20);
    expect(b.rate.syllableCount!.value).toBe(a.rate.syllableCount!.value);
  });
  it('DC alone is no speech', () => {
    const r = analyze(dc(5 * sr, 0.02), sr);
    expect(r.speech.detected).toBe(false);
    expect(r.quality.flags).toContain('no-speech');
  });
  it('quiet speech (-60 dBFS) plus DC gives the same syllable count as without DC, not a measured 0', () => {
    const quiet = base.map((v) => v * 0.01);
    const a = analyze(quiet, sr), b = analyze(add(quiet, dc(quiet.length, 0.02)), sr);
    expect(a.rate.syllableCount!.value).toBeGreaterThan(0);
    expect(b.rate.syllableCount!.value).toBe(a.rate.syllableCount!.value);
    expect(b.quality.flags).not.toContain('noisy');
  });
  it('speech with no syllable nucleus is notMeasured "no-syllables", never a measured count of 0', () => {
    // A quiet voiced stretch followed by a loud unvoiced burst in one segment: the loudest peak has no voicing near it.
    const ramp = analyze(add(concat(silence(0.4, sr), voice(0.4, sr, () => 150, 0.05), noise(0.3 * sr, 0.2, 5), silence(0.4, sr)), noise(1.5 * sr, 3e-4, 1)), sr);
    expect(ramp.speech.detected).toBe(true);
    for (const f of ['rate.syllableCount', 'rate.speechRate', 'rate.articulationRate']) {
      const [k1, k2] = f.split('.') as ['rate', 'syllableCount'];
      expect(ramp[k1][k2]).toBeNull();
      expect(codes(ramp, f)).toEqual(['no-syllables']);
    }
  });
});

describe('always-voiced long takes (audit M11)', () => {
  const mod = (sec: number) => add(voice(sec, sr, (t) => 140 + 10 * Math.sin(t), 0.3, syllableEnv(4, 0.9)), noise(Math.round(sec * sr), 3e-4, 2));
  it('12 s that is voiced the whole time is not measured', () => {
    const r = analyze(mod(12), sr);
    expect(r.speech.detected).toBe(false);
    expect(r.quality.flags).toContain('no-speech');
    expect(codes(r, 'pitch.median')).toEqual(['continuous-voicing']);
    expect(codes(r, 'rate.syllableCount')).toEqual(['continuous-voicing']);
    expect(codes(r, 'quality.noiseFloor')).toEqual(['continuous-voicing']);
    expect(r.contours.speech.every((s) => s === 0)).toBe(true);
  });
  it('the same signal under 10 s is still measured (the rule is for long takes only)', () => {
    expect(analyze(mod(8), sr).speech.detected).toBe(true);
  });
  it('12 s with a pause every 2.5 s is measured', () => {
    const part = () => voice(2, sr, (t) => 140 + 10 * Math.sin(t), 0.3, syllableEnv(4, 0.9));
    const x = add(concat(part(), silence(0.5, sr), part(), silence(0.5, sr), part(), silence(0.5, sr), part(), silence(0.5, sr), part()), noise(Math.round(14 * sr) + 5000, 3e-4, 2));
    const r = analyze(x, sr);
    expect(r.speech.detected).toBe(true);
    expect(r.speech.pauseCount!.value).toBe(4);
  });
});

describe('more realistic synthetic speech', () => {
  const room = (x: Float32Array, seed = 8) => add(concat(silence(0.4, sr), x, silence(0.4, sr)), noise(x.length + Math.round(0.8 * sr), 3e-4, seed));
  it('formant vowels with fricative bursts: speech, pitch, no noisy flag', () => {
    const cv = cvSpeech(12, sr, 140);
    const r = analyze(room(cv.x), sr);
    expect(r.speech.detected).toBe(true);
    expect(Math.abs(r.speech.latency!.value - 400)).toBeLessThan(80);
    expect(r.pitch.median!.value).toBeGreaterThan(115);
    expect(r.pitch.median!.value).toBeLessThan(165);
    expect(r.quality.flags).not.toContain('noisy');
    // Known weakness, see the header: over-counts by up to a third. Bounded, not exact.
    expect(r.rate.syllableCount!.value).toBeGreaterThanOrEqual(10);
    expect(r.rate.syllableCount!.value).toBeLessThanOrEqual(1.5 * cv.syllables);
  });
  it('breathy voice (aspiration noise) still has a pitch and a sane syllable count', () => {
    const cv = cvSpeech(12, sr, 140, 0.3);
    const r = analyze(room(cv.x), sr);
    expect(r.speech.detected).toBe(true);
    expect(Math.abs(r.pitch.median!.value / 140 - 1)).toBeLessThan(0.15);
    expect(r.rate.syllableCount!.value).toBeGreaterThanOrEqual(8);
    expect(r.rate.syllableCount!.value).toBeLessThanOrEqual(1.5 * cv.syllables);
  });
  it('fricative bursts alone (no voicing) are not speech', () => {
    const parts: Float32Array[] = [];
    for (let k = 0; k < 6; k++) parts.push(cvSpeech(1, sr).x.slice(0, Math.round(0.07 * sr)), silence(0.4, sr));
    expect(analyze(room(concat(...parts)), sr).speech.detected).toBe(false);
  });
  it('formant speech in 60 Hz hum with 0.02 DC is measured like the clean take', () => {
    const clean = room(cvSpeech(12, sr, 140).x);
    const dirty = add(add(clean, hum(clean.length / sr, sr, 60, -46)), dc(clean.length, 0.02));
    const a = analyze(clean, sr), b = analyze(dirty, sr);
    expect(b.speech.detected).toBe(true);
    expect(Math.abs(b.speech.latency!.value - a.speech.latency!.value)).toBeLessThan(60);
    expect(Math.abs(b.pitch.median!.value / a.pitch.median!.value - 1)).toBeLessThan(0.03);
    expect(Math.abs(b.rate.syllableCount!.value - a.rate.syllableCount!.value)).toBeLessThanOrEqual(2);
  });
});

describe('speed (audit L8)', () => {
  it('60 s of speech-like audio at 48 kHz analyses well within a few seconds', () => {
    const sr48 = 48000;
    const one = cvSpeech(5, sr48, 140).x;
    const parts: Float32Array[] = [];
    let n = 0;
    while (n < 60 * sr48) { parts.push(one, silence(0.5, sr48)); n += one.length + 0.5 * sr48; }
    const x = add(concat(...parts), noise(n, 3e-4, 1));
    analyze(x.subarray(0, 5 * sr48), sr48); // warm-up
    const t0 = performance.now();
    const r = analyze(x, sr48);
    const ms = performance.now() - t0;
    expect(r.speech.detected).toBe(true);
    // About 0.4 s on the dev box (was 1.6 s). The bound is loose so a slow CI machine does not flake.
    expect(ms).toBeLessThan(3000);
  }, 30000);
});
