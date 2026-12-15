import { describe, expect, it } from 'vitest';
import { analyze, type AnalysisResult } from '../src';
import { add, concat, noise, silence, syllableEnv, tone, voice } from './synth';

const RATES = [16000, 44100, 48000];
const bg = (x: Float32Array, seed = 7) => add(x, noise(x.length, 3e-4, seed)); // about -70 dBFS room noise

/** silence 0.3 s + steady harmonic voice + silence 0.3 s. */
const steady = (hz: number, sr: number, sec = 1) => bg(concat(silence(0.3, sr), voice(sec, sr, () => hz), silence(0.3, sr)));

function allFinite(v: unknown, path = 'result'): string[] {
  if (typeof v === 'number') return Number.isFinite(v) ? [] : [path];
  if (Array.isArray(v)) return v.flatMap((x, i) => allFinite(x, `${path}[${i}]`));
  if (v && typeof v === 'object') return Object.entries(v).flatMap(([k, x]) => allFinite(x, `${path}.${k}`));
  return [];
}
const fields = (r: AnalysisResult) => r.notMeasured.map((n) => n.field);

describe('quality gate', () => {
  it('measures RMS and peak of a known tone', () => {
    const r = analyze(tone(1, 48000, 440, 0.5), 48000);
    expect(r.quality.rms!.value).toBeCloseTo(20 * Math.log10(0.5 / Math.SQRT2), 1);
    expect(r.quality.peak!.value).toBeCloseTo(20 * Math.log10(0.5), 1);
    expect(r.quality.rms!.unit).toBe('dBFS');
    expect(r.quality.clipping!.value).toBe(0);
  });
  it('flags a clipped signal and not a clean one', () => {
    const loud = voice(1, 48000, () => 150, 3);
    const clipped = loud.map((v) => Math.max(-1, Math.min(1, v)));
    const r = analyze(concat(silence(0.3, 48000), clipped, silence(0.3, 48000)), 48000);
    expect(r.quality.flags).toContain('clipping');
    expect(r.quality.clipping!.value).toBeGreaterThan(1);
    const clean = analyze(steady(150, 48000), 48000);
    expect(clean.quality.flags).not.toContain('clipping');
    expect(clean.quality.clipping!.value).toBe(0);
  });
  it('flags clipping below full scale (flat tops)', () => {
    const x = voice(1, 16000, () => 150, 1.5).map((v) => Math.max(-0.5, Math.min(0.5, v)));
    expect(analyze(concat(silence(0.3, 16000), x), 16000).quality.flags).toContain('clipping');
  });
  it('estimates noise floor and SNR', () => {
    const sr = 16000;
    const v = voice(1.5, sr, () => 140, 0.2);
    const nz = noise(Math.round(2.5 * sr), 0.002, 3); // -54 dBFS
    const r = analyze(add(concat(silence(0.5, sr), v, silence(0.5, sr)), nz), sr);
    let p = 0;
    for (let i = 0; i < v.length; i++) p += v[i]! * v[i]!;
    const voiceDb = 10 * Math.log10(p / v.length + 0.002 ** 2);
    expect(r.quality.noiseFloor!.value).toBeGreaterThan(-56);
    expect(r.quality.noiseFloor!.value).toBeLessThan(-52);
    expect(Math.abs(r.quality.speechLevel!.value - voiceDb)).toBeLessThan(1.5);
    expect(Math.abs(r.quality.snr!.value - (voiceDb + 54))).toBeLessThan(2.5);
    expect(r.quality.flags).not.toContain('noisy');
  });
  it('flags quiet speech', () => {
    const r = analyze(steady(150, 16000).map((v) => v * 0.01), 16000);
    expect(r.speech.detected).toBe(true);
    expect(r.quality.flags).toContain('too-quiet');
  });
});

describe('F0', () => {
  for (const sr of RATES) {
    for (const hz of [70, 100, 150, 220, 330, 440, 550]) {
      it(`pure tone ${hz} Hz at ${sr} within 1%`, () => {
        const r = analyze(bg(concat(silence(0.3, sr), tone(1, sr, hz, 0.3), silence(0.3, sr))), sr);
        expect(r.speech.detected).toBe(true);
        expect(Math.abs(r.pitch.median!.value / hz - 1)).toBeLessThan(0.01);
        expect(r.pitch.range!.value).toBeLessThan(0.2);
      });
    }
  }
  for (const hz of [85, 120, 200, 310]) {
    it(`harmonic voice ${hz} Hz within 1% and every voiced frame within 2%`, () => {
      const r = analyze(steady(hz, 44100), 44100);
      expect(Math.abs(r.pitch.median!.value / hz - 1)).toBeLessThan(0.01);
      const voiced = r.contours.f0Hz.filter((v): v is number => v !== null);
      expect(voiced.length).toBeGreaterThan(90);
      for (const v of voiced) expect(Math.abs(v / hz - 1)).toBeLessThan(0.02);
    });
  }
  it('reports pitch range of a glide in semitones', () => {
    // 100 -> 200 Hz exponential glide: 12 st overall; p5..p95 covers 90% of it = 10.8 st.
    const sr = 16000;
    const r = analyze(bg(concat(silence(0.3, sr), voice(2, sr, (t) => 100 * 2 ** (t / 2)), silence(0.3, sr))), sr);
    expect(r.pitch.range!.value).toBeGreaterThan(10.3);
    expect(r.pitch.range!.value).toBeLessThan(11.3);
  });
});

describe('final rise / fall', () => {
  const glide = (a: number, b: number, sr = 16000) =>
    bg(concat(silence(0.3, sr), voice(1.2, sr, (t) => a + ((b - a) * t) / 1.2), silence(0.4, sr)));
  it('detects a rise', () => {
    const r = analyze(glide(150, 250), 16000);
    expect(r.pitch.final!.direction).toBe('rise');
    // Last 500 ms of a linear glide: from 150+100*0.7/1.2 Hz to 250 Hz.
    const expected = 12 * Math.log2(250 / (150 + (100 * 0.7) / 1.2));
    expect(Math.abs(r.pitch.final!.change.value - expected)).toBeLessThan(0.5);
  });
  it('detects a fall', () => {
    const r = analyze(glide(250, 150), 16000);
    expect(r.pitch.final!.direction).toBe('fall');
    expect(r.pitch.final!.change.value).toBeLessThan(-1.5);
  });
  it('calls a flat tone level', () => {
    const r = analyze(glide(180, 180), 16000);
    expect(r.pitch.final!.direction).toBe('level');
    expect(Math.abs(r.pitch.final!.change.value)).toBeLessThan(0.1);
  });
});

describe('VAD, latency, pauses', () => {
  const build = (sr: number) => bg(concat(
    silence(0.8, sr), voice(1.0, sr, () => 140), silence(0.5, sr), voice(0.7, sr, () => 160),
    silence(0.9, sr), voice(0.6, sr, () => 130), silence(0.5, sr),
  ));
  for (const sr of RATES) {
    it(`finds latency and pauses at ${sr}`, () => {
      const r = analyze(build(sr), sr);
      expect(r.speech.detected).toBe(true);
      expect(Math.abs(r.speech.latency!.value - 800)).toBeLessThanOrEqual(30);
      expect(r.speech.pauseCount!.value).toBe(2);
      expect(Math.abs(r.speech.pauses[0]!.durationMs - 500)).toBeLessThanOrEqual(40);
      expect(Math.abs(r.speech.pauses[1]!.durationMs - 900)).toBeLessThanOrEqual(40);
      expect(Math.abs(r.speech.pauses[0]!.startMs - 1800)).toBeLessThanOrEqual(30);
      expect(r.speech.longestPause!.value).toBe(r.speech.pauses[1]!.durationMs);
      expect(Math.abs(r.speech.span!.value - 3700)).toBeLessThanOrEqual(50);
      expect(Math.abs(r.speech.phonation!.value - 2300)).toBeLessThanOrEqual(60);
    });
  }
  it('does not call a 120 ms gap a pause', () => {
    const sr = 16000;
    const r = analyze(bg(concat(silence(0.5, sr), voice(0.8, sr, () => 150), silence(0.12, sr), voice(0.8, sr, () => 150), silence(0.5, sr))), sr);
    expect(r.speech.pauseCount!.value).toBe(0);
    expect(r.speech.segments.length).toBe(1);
  });
  it('works on digital silence (no background noise)', () => {
    const sr = 16000;
    const r = analyze(concat(silence(0.6, sr), voice(1, sr, () => 150), silence(0.4, sr), voice(1, sr, () => 150)), sr);
    expect(Math.abs(r.speech.latency!.value - 600)).toBeLessThanOrEqual(30);
    expect(Math.abs(r.speech.pauses[0]!.durationMs - 400)).toBeLessThanOrEqual(40);
    expect(r.quality.noiseFloor!.value).toBe(-120);
    expect(r.quality.snr).toBeNull();
    expect(r.notMeasured.find((n) => n.field === 'quality.snr')!.code).toBe('digital-silence');
  });
  for (const seed of [1, 2, 3]) {
    it(`finds no speech in white noise (seed ${seed})`, () => {
      const r = analyze(noise(32000, 0.05, seed), 16000);
      expect(r.speech.detected).toBe(false);
      expect(r.quality.flags).toContain('no-speech');
      expect(r.speech.latency).toBeNull();
      expect(r.rate.speechRate).toBeNull();
      expect(r.pitch.median).toBeNull();
      expect(fields(r)).toEqual(expect.arrayContaining(['speech.latency', 'rate.speechRate', 'pitch.median']));
      expect(r.notMeasured.find((n) => n.field === 'speech.latency')!.code).toBe('no-speech');
    });
  }
  it('finds no speech in noise with loud non-voiced bursts (knocks)', () => {
    const sr = 16000;
    const x = noise(3 * sr, 0.002, 5);
    const burst = noise(Math.round(0.08 * sr), 0.3, 6);
    x.set(burst, sr); x.set(burst, 2 * sr);
    expect(analyze(x, sr).speech.detected).toBe(false);
  });
  it('treats continuous phonation without silence as speech', () => {
    const r = analyze(voice(2, 16000, () => 150), 16000);
    expect(r.speech.detected).toBe(true);
    expect(r.speech.latency!.value).toBeLessThanOrEqual(20);
    expect(r.quality.noiseFloor).toBeNull();
    expect(r.notMeasured.find((n) => n.field === 'quality.noiseFloor')!.code).toBe('no-silence');
  });
});

describe('syllable rate', () => {
  for (const rate of [3, 4, 5, 6]) {
    for (const sr of [16000, 48000]) {
      it(`AM voice at ${rate} syll/s (${sr})`, () => {
        const r = analyze(bg(concat(silence(0.5, sr), voice(3, sr, (t) => 140 + 20 * Math.sin(t * 3), 0.3, syllableEnv(rate)), silence(0.5, sr))), sr);
        expect(r.rate.syllableCount!.value).toBe(3 * rate);
        expect(Math.abs(r.rate.articulationRate!.value / rate - 1)).toBeLessThan(0.1);
        expect(Math.abs(r.rate.speechRate!.value / rate - 1)).toBeLessThan(0.1);
      });
    }
  }
  it('articulation rate excludes pauses, speech rate includes them', () => {
    const sr = 16000;
    const part = () => voice(2, sr, () => 150, 0.3, syllableEnv(4));
    const r = analyze(bg(concat(silence(0.5, sr), part(), silence(1, sr), part(), silence(0.5, sr))), sr);
    expect(r.rate.syllableCount!.value).toBe(16);
    expect(r.speech.pauseCount!.value).toBe(1);
    expect(Math.abs(r.rate.articulationRate!.value / 4 - 1)).toBeLessThan(0.1);
    expect(Math.abs(r.rate.speechRate!.value / 3.2 - 1)).toBeLessThan(0.1);
  });
  it('shallow modulation (< 2 dB) does not split syllables', () => {
    const r = analyze(bg(concat(silence(0.3, 16000), voice(2, 16000, () => 150, 0.3, syllableEnv(4, 0.1)), silence(0.3, 16000))), 16000);
    expect(r.rate.syllableCount!.value).toBeLessThanOrEqual(1);
  });
});

describe('prominence', () => {
  it('marks louder syllables as prominent', () => {
    const sr = 16000;
    // 4 syll/s for 3 s; every 4th syllable (index 0, 4, 8) +6 dB.
    const env = (t: number) => syllableEnv(4)(t) * (Math.floor(t * 4) % 4 === 0 ? 2 : 1);
    const r = analyze(bg(concat(silence(0.5, sr), voice(3, sr, () => 150, 0.2, env), silence(0.5, sr))), sr);
    expect(r.syllables.length).toBe(12);
    const marks = r.syllables.map((s) => s.prominent);
    expect(marks).toEqual(Array.from({ length: 12 }, (_, i) => i % 4 === 0));
    expect(r.syllables[0]!.relIntensity!.value).toBeGreaterThan(5);
    expect(r.syllables[0]!.relIntensity!.unit).toBe('dB');
  });
  it('marks pitch-accented syllables as prominent', () => {
    const sr = 16000;
    const f0 = (t: number) => (Math.floor(t * 4) % 4 === 2 ? 190 : 150); // +4.1 st on every 4th syllable
    const r = analyze(bg(concat(silence(0.5, sr), voice(3, sr, f0, 0.3, syllableEnv(4)), silence(0.5, sr))), sr);
    const marks = r.syllables.map((s) => s.prominent);
    expect(marks).toEqual(Array.from({ length: 12 }, (_, i) => i % 4 === 2));
    expect(r.syllables[2]!.relF0!.value).toBeGreaterThan(3.5);
  });
});

describe('sample-rate invariance', () => {
  it('gives the same measurements at 16k, 44.1k and 48k', () => {
    const make = (sr: number) => bg(concat(
      silence(0.6, sr), voice(1.5, sr, (t) => 120 + 40 * t, 0.3, syllableEnv(5)), silence(0.4, sr), voice(1, sr, (t) => 200 - 50 * t, 0.3, syllableEnv(4)), silence(0.4, sr),
    ));
    const rs = RATES.map((sr) => analyze(make(sr), sr));
    const [a] = rs;
    for (const r of rs) {
      expect(Math.abs(r.speech.latency!.value - a!.speech.latency!.value)).toBeLessThanOrEqual(10);
      expect(Math.abs(r.pitch.median!.value / a!.pitch.median!.value - 1)).toBeLessThan(0.005);
      expect(Math.abs(r.pitch.range!.value - a!.pitch.range!.value)).toBeLessThan(0.2);
      expect(r.rate.syllableCount!.value).toBe(a!.rate.syllableCount!.value);
      expect(r.speech.pauseCount!.value).toBe(1);
      expect(Math.abs(r.speech.pauses[0]!.durationMs - a!.speech.pauses[0]!.durationMs)).toBeLessThanOrEqual(20);
      expect(Math.abs(r.quality.rms!.value - a!.quality.rms!.value)).toBeLessThan(0.3);
      expect(r.pitch.final!.direction).toBe('fall');
    }
  });
});

describe('robustness', () => {
  it('handles an empty buffer', () => {
    const r = analyze(new Float32Array(0), 48000);
    expect(r.speech.detected).toBe(false);
    expect(r.quality.rms).toBeNull();
    expect(r.notMeasured.find((n) => n.field === 'quality.rms')!.code).toBe('empty');
    expect(allFinite(r)).toEqual([]);
  });
  for (const n of [1, 10, 800, 2000]) {
    it(`handles a ${n}-sample buffer`, () => {
      const r = analyze(tone(n / 16000, 16000, 200, 0.3), 16000);
      expect(allFinite(r)).toEqual([]);
      expect(r.quality.flags).toContain('too-short');
    });
  }
  it('replaces NaN/Infinity and stays finite', () => {
    const x = steady(150, 16000);
    x[100] = NaN; x[5000] = Infinity; x[9000] = -Infinity;
    const r = analyze(x, 16000);
    expect(r.input.nonFiniteSamples).toBe(3);
    expect(r.quality.flags).toContain('non-finite-samples');
    expect(allFinite(r)).toEqual([]);
    expect(Math.abs(r.pitch.median!.value / 150 - 1)).toBeLessThan(0.01);
  });
  it('produces finite output for silence, DC, full-scale square and noise', () => {
    const sr = 16000;
    const square = new Float32Array(sr).map((_, i) => (Math.floor(i / 40) % 2 ? 1 : -1));
    for (const x of [silence(1, sr), new Float32Array(sr).fill(0.5), square, noise(sr, 0.5, 9)]) {
      const r = analyze(x, sr);
      expect(allFinite(r)).toEqual([]);
      expect(JSON.stringify(r)).not.toMatch(/NaN|Infinity/);
    }
  });
  it('is deterministic', () => {
    const x = bg(concat(silence(0.4, 16000), voice(1.5, 16000, (t) => 130 + 30 * t, 0.3, syllableEnv(4)), silence(0.4, 16000)));
    expect(analyze(x, 16000)).toEqual(analyze(x, 16000));
  });
  it('does not modify its input', () => {
    const x = steady(150, 16000);
    const copy = x.slice();
    analyze(x, 16000);
    expect(x).toEqual(copy);
  });
  it('rejects an invalid sample rate', () => {
    expect(() => analyze(new Float32Array(10), 0)).toThrow(RangeError);
    expect(() => analyze(new Float32Array(10), NaN)).toThrow(RangeError);
  });
  it('never reports a score field', () => {
    const r = analyze(steady(150, 16000), 16000);
    expect(JSON.stringify(r)).not.toMatch(/score/i);
  });
});
