import { describe, expect, it } from 'vitest';
import { lintContent, lintErrors } from '../content/lint';
import { PROFILES, SIM_START, makeSyntheticPack, simulate, summaryTable } from './simulate';
import { MAX_OPEN } from './planner';

const pack = makeSyntheticPack(24);
const SEEDS = [11, 22, 33];

describe('synthetic content', () => {
  it('passes the real lint rules', () => expect(lintErrors(lintContent(pack))).toEqual([]));
});

describe('30-day simulation', () => {
  const runs = (['strong', 'average', 'weak'] as const).flatMap((k) => SEEDS.map((seed) => simulate({ pack, profile: PROFILES[k], seed })));
  const of = (name: string) => runs.filter((r) => r.profile === name);
  const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;

  it('prints a summary table', () => {
    console.log(`\n30-day simulation (20 min/day, start ${new Date(SIM_START).toISOString().slice(0, 10)})\n${summaryTable(runs)}`);
    expect(runs).toHaveLength(9);
  });
  it('has no invariant violations', () => {
    for (const r of runs) expect(r.violations, `${r.profile}/${r.seed}`).toEqual([]);
  });
  it('schedules reviews only when due', () => {
    for (const r of runs) {
      const reviews = r.sessions.flatMap((s) => s.queue.filter((t) => t.kind === 'review').map((t) => ({ t, at: s.createdAt })));
      expect(reviews.length).toBeGreaterThan(0);
      for (const { t, at } of reviews) expect(t.dueAt as number).toBeLessThanOrEqual(at);
    }
  });
  it('respects the open cap when unlocking', () => {
    for (const r of runs) {
      expect(r.unlocks.length).toBeGreaterThan(0);
      for (const u of r.unlocks) expect(u.openBefore, `${r.profile}/${r.seed} ${u.constructionId}`).toBeLessThan(MAX_OPEN + 1);
      expect(r.maxOpen).toBeLessThanOrEqual(MAX_OPEN + 1); // a "back" move may reopen one settled construction
    }
  });
  it('unlocks new constructions in teaching order', () => {
    for (const r of runs) {
      for (const u of r.unlocks) {
        expect(u.unmetPrereq).toEqual([]);
        expect(u.skippedEligible).toEqual([]);
      }
    }
  });
  it('keeps session length near the plan', () => {
    for (const r of runs) for (const d of r.days) expect(d.plannedSeconds).toBeLessThanOrEqual(20 * 60);
  });
  it('weak learner gets more reviews per construction than a strong one', () => {
    const rate = (name: string) => mean(of(name).map((r) => r.reviews / Math.max(1, r.introduced)));
    expect(rate('weak')).toBeGreaterThan(rate('strong'));
  });
  it('weak learner has more lapses per attempt than a strong one', () => {
    const rate = (name: string) => mean(of(name).map((r) => r.lapses / r.log.length));
    expect(rate('weak')).toBeGreaterThan(rate('strong'));
  });
  it('strong learner advances faster than average, average faster than weak', () => {
    const lv = (name: string) => mean(of(name).map((r) => r.levelSum));
    expect(lv('strong')).toBeGreaterThan(lv('average'));
    expect(lv('average')).toBeGreaterThan(lv('weak'));
    const intro = (name: string) => mean(of(name).map((r) => r.introduced));
    expect(intro('strong')).toBeGreaterThanOrEqual(intro('weak'));
  });
  it('never moves an interval more than one level up (two only on an easy skip) or two down', () => {
    for (const r of runs) expect(r.violations.filter((v) => v.includes('interval moved'))).toEqual([]);
  });
  it('is deterministic per seed and differs across seeds', () => {
    const a = simulate({ pack, profile: PROFILES.average, seed: 5 });
    const b = simulate({ pack, profile: PROFILES.average, seed: 5 });
    const c = simulate({ pack, profile: PROFILES.average, seed: 6 });
    expect(JSON.stringify(a.log)).toBe(JSON.stringify(b.log));
    expect(JSON.stringify(a.state)).toBe(JSON.stringify(b.state));
    expect(JSON.stringify(a.log)).not.toBe(JSON.stringify(c.log));
  });
  it('survives gaps in studying', () => {
    const r = simulate({ pack, profile: PROFILES.average, seed: 9, offDays: [5, 6, 7, 8, 9, 10, 11, 12] });
    expect(r.violations).toEqual([]);
    expect(r.log.length).toBeGreaterThan(100);
  });
});
