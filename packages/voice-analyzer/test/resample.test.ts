import { describe, expect, it } from 'vitest';
import { downmix, downmixInterleaved, resample } from '../src';
import { tone } from './synth';

const rms = (x: Float32Array, from = 0, to = x.length) => {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / (to - from));
};

describe('downmix', () => {
  it('averages planar channels', () => {
    expect(Array.from(downmix([new Float32Array([1, 0.5, 0]), new Float32Array([0, 0.5, 1])]))).toEqual([0.5, 0.5, 0.5]);
  });
  it('averages interleaved channels', () => {
    expect(Array.from(downmixInterleaved(new Float32Array([1, 0, 0.5, 0.5, -1, 1]), 2))).toEqual([0.5, 0.5, 0]);
  });
  it('returns empty for no channels', () => expect(downmix([]).length).toBe(0));
});

describe('resample', () => {
  for (const from of [44100, 48000, 22050, 8000]) {
    it(`${from} -> 16000 keeps a 440 Hz tone (length, amplitude, phase)`, () => {
      const x = tone(1, from, 440, 0.5);
      const y = resample(x, from, 16000);
      expect(y.length).toBe(16000);
      // Compare with the ideal tone away from the edges.
      let maxErr = 0;
      for (let i = 400; i < 15600; i++) maxErr = Math.max(maxErr, Math.abs(y[i]! - 0.5 * Math.sin((2 * Math.PI * 440 * i) / 16000)));
      expect(maxErr).toBeLessThan(0.005);
    });
  }
  it('removes content above the new Nyquist instead of aliasing it', () => {
    const y = resample(tone(1, 48000, 10000, 0.5), 48000, 16000); // would alias to 6 kHz
    expect(20 * Math.log10(rms(y, 400, 15600) / (0.5 / Math.SQRT2))).toBeLessThan(-40);
  });
  it('passes a 5 kHz tone at 48k -> 16k (passband)', () => {
    const y = resample(tone(1, 48000, 5000, 0.5), 48000, 16000);
    expect(Math.abs(20 * Math.log10(rms(y, 400, 15600) / (0.5 / Math.SQRT2)))).toBeLessThan(0.1);
  });
  it('is identity for equal rates and handles empty input', () => {
    const x = tone(0.01, 16000, 100);
    expect(resample(x, 16000, 16000)).toEqual(x);
    expect(resample(new Float32Array(0), 48000, 16000).length).toBe(0);
  });
});
