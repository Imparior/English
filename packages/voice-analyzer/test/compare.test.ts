import { describe, expect, it } from 'vitest';
import { analyze, dtwPath } from '../src';
import { add, concat, noise, silence, syllableEnv, voice } from './synth';

const sr = 16000;
const bg = (x: Float32Array) => add(x, noise(x.length, 3e-4, 11));
/** Rising phrase: 4 syllables/s, F0 glide 120 -> 200 Hz over `sec`, preceded by `lead` s of silence. */
const phrase = (sec: number, lead: number, up = true, f0Scale = 1) => bg(concat(
  silence(lead, sr),
  voice(sec, sr, (t) => f0Scale * (up ? 120 + (80 * t) / sec : 200 - (80 * t) / sec), 0.3, syllableEnv(4 * (2 / sec))),
  silence(0.4, sr),
));

describe('dtwPath', () => {
  it('aligns identical sequences on the diagonal', () => {
    const a = [0, 1, 2, 3, 4, 5];
    expect(dtwPath(6, 6, (i, j) => Math.abs(a[i]! - a[j]!))).toEqual(a.map((i) => [i, i]));
  });
  it('maps a stretched copy monotonically, start to end', () => {
    const r = [0, 1, 2, 3], u = [0, 0, 1, 1, 2, 2, 3, 3];
    const p = dtwPath(4, 8, (i, j) => Math.abs(r[i]! - u[j]!));
    expect(p[0]).toEqual([0, 0]);
    expect(p[p.length - 1]).toEqual([3, 7]);
    for (const [i, j] of p) expect(r[i]).toBe(u[j]);
    for (let k = 1; k < p.length; k++) {
      expect(p[k]![0] - p[k - 1]![0]).toBeGreaterThanOrEqual(0);
      expect(p[k]![1] - p[k - 1]![1]).toBeGreaterThanOrEqual(0);
    }
  });
});

describe('comparison with a reference', () => {
  const ref = analyze(phrase(2, 0.5), sr);
  it('identical recording: zero distance, no timing deviation', () => {
    const c = analyze(phrase(2, 0.5), sr, { reference: ref }).comparison!;
    expect(c.durationRatio.value).toBe(1);
    expect(c.pitchDistance!.value).toBe(0);
    expect(c.energyDistance.value).toBe(0);
    expect(c.timingDeviation.value).toBe(0);
    expect(c.pitchCorrelation!.value).toBe(1);
    expect(c.finalMovement).toEqual({ user: 'rise', reference: 'rise', same: true });
  });
  it('slower, later, higher voice with the same contour: matches after normalisation', () => {
    const r = analyze(phrase(3, 1.2, true, 1.5), sr, { reference: ref });
    const c = r.comparison!;
    expect(Math.abs(c.durationRatio.value - 1.5)).toBeLessThan(0.05);
    expect(c.pitchDistance!.value).toBeLessThan(0.6);
    expect(c.pitchCorrelation!.value).toBeGreaterThan(0.95);
    expect(c.timingDeviation.value).toBeLessThan(40);
    expect(c.path[0]).toEqual([0, 0]);
  });
  it('opposite contour: large distance, negative correlation, different final movement', () => {
    const c = analyze(phrase(2, 0.5, false), sr, { reference: ref }).comparison!;
    expect(c.pitchDistance!.value).toBeGreaterThan(2.5);
    expect(c.pitchCorrelation!.value).toBeLessThan(0);
    expect(c.finalMovement).toEqual({ user: 'fall', reference: 'rise', same: false });
  });
  it('is not measured without speech or without a usable reference', () => {
    const silent = analyze(silence(1, sr), sr);
    const a = analyze(silence(1, sr), sr, { reference: ref });
    expect(a.comparison).toBeNull();
    expect(a.notMeasured.find((n) => n.field === 'comparison')!.code).toBe('no-speech');
    const b = analyze(phrase(2, 0.5), sr, { reference: silent });
    expect(b.comparison).toBeNull();
    expect(b.notMeasured.find((n) => n.field === 'comparison')!.code).toBe('reference-unusable');
    expect(analyze(phrase(2, 0.5), sr).notMeasured.find((n) => n.field === 'comparison')!.code).toBe('no-reference');
  });
  it('does not report a correlation for flat contours', () => {
    const flat = (lead: number) => bg(concat(silence(lead, sr), voice(1.5, sr, () => 160), silence(0.4, sr)));
    const r = analyze(flat(0.7), sr, { reference: analyze(flat(0.5), sr) });
    expect(r.comparison!.pitchDistance!.value).toBeLessThan(0.1);
    expect(r.comparison!.pitchCorrelation).toBeNull();
    expect(r.notMeasured.find((n) => n.field === 'comparison.pitchCorrelation')!.code).toBe('flat-contour');
  });
  it('survives a JSON round trip of the reference (stored analyses)', () => {
    const stored = JSON.parse(JSON.stringify(ref));
    expect(analyze(phrase(2, 0.5), sr, { reference: stored }).comparison!.pitchDistance!.value).toBe(0);
  });
});
