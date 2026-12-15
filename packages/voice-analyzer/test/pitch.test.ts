import { describe, expect, it } from 'vitest';
import { analyze, octaveGuard } from '../src';
import { concat, silence } from './synth';

describe('octave guard', () => {
  it('folds isolated octave jumps back onto the local contour', () => {
    const f0 = new Float64Array(60).map((_, i) => 150 + i * 0.5);
    f0[20] = f0[20]! * 2; // octave-up error
    f0[40] = f0[40]! / 2; // octave-down error
    const g = octaveGuard(f0);
    expect(g[20]).toBeCloseTo(160, 6);
    expect(g[40]).toBeCloseTo(170, 6);
    expect(g[30]).toBe(f0[30]);
  });
  it('drops non-octave outliers and short voiced blips', () => {
    const f0 = new Float64Array(60).fill(150);
    f0[25] = 450; // 1.58 octaves: not an octave error, not plausible
    f0[50] = 0; f0[51] = 0; f0[53] = 0; // leaves a 1-frame blip at 52
    for (let i = 54; i < 60; i++) f0[i] = 0;
    const g = octaveGuard(f0);
    expect(g[25]).toBe(0);
    expect(g[52]).toBe(0);
    expect(g[24]).toBe(150);
  });
  it('leaves frames without enough voiced context alone', () => {
    const f0 = new Float64Array(10);
    f0[3] = 200; f0[4] = 400; f0[5] = 200;
    expect(Array.from(octaveGuard(f0)).slice(3, 6)).toEqual([200, 400, 200]);
  });
});

/** Harmonic complex with given per-harmonic amplitudes (index 0 = fundamental). */
function complex(sec: number, sr: number, hz: number, amps: number[]): Float32Array {
  const out = new Float32Array(Math.round(sec * sr));
  for (let i = 0; i < out.length; i++) {
    let s = 0;
    amps.forEach((a, k) => { s += a * Math.sin((2 * Math.PI * (k + 1) * hz * i) / sr); });
    out[i] = 0.1 * s;
  }
  return out;
}

describe('YIN on octave-prone signals', () => {
  const sr = 16000;
  const wrap = (x: Float32Array) => concat(silence(0.3, sr), x, silence(0.3, sr));
  it('dominant 2nd harmonic: still the fundamental', () => {
    const r = analyze(wrap(complex(1, sr, 110, [0.3, 1, 0.3, 0.2])), sr);
    expect(Math.abs(r.pitch.median!.value / 110 - 1)).toBeLessThan(0.01);
  });
  it('missing fundamental: the perceived (residue) pitch', () => {
    const r = analyze(wrap(complex(1, sr, 120, [0, 1, 0.8, 0.6, 0.5, 0.4])), sr);
    expect(Math.abs(r.pitch.median!.value / 120 - 1)).toBeLessThan(0.01);
  });
  it('strong 3rd harmonic', () => {
    const r = analyze(wrap(complex(1, sr, 200, [0.5, 0.2, 1])), sr);
    expect(Math.abs(r.pitch.median!.value / 200 - 1)).toBeLessThan(0.01);
  });
});
