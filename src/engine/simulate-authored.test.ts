// The 30-day simulation on the AUTHORED pack (audit H5: the synthetic pack of simulate.test.ts hid a construction that could not leave stage 6).
import { describe, expect, it } from 'vitest';
import { pack } from '../content/data';
import { lintContent, lintErrors } from '../content/lint';
import { PROFILES, simulate, summaryTable } from './simulate';
import { MAX_OPEN } from './planner';

const SEEDS = [1, 2, 3, 4];
const runs = (['strong', 'average', 'weak'] as const).flatMap((k) => SEEDS.map((seed) => simulate({ pack, profile: PROFILES[k], seed })));

describe('30-day simulation on the authored pack', () => {
  it('prints a summary table', () => {
    console.log(`\nauthored pack, 30 days x 20 min\n${summaryTable(runs)}\nlongest stuck: ${runs.map((r) => `${r.profile}/${r.seed} ${r.maxStuck.constructionId}@${r.maxStuck.level} ${r.maxStuck.sessions}`).join('; ')}`);
    expect(runs).toHaveLength(12);
  });
  it('the pack passes the full lint', () => {
    expect(lintErrors(lintContent(pack, { minPerDifficulty: 2, minTopicsMid: 3 }))).toEqual([]);
  });
  it('no invariant violations, open cap respected', () => {
    for (const r of runs) {
      expect(r.violations, `${r.profile}/${r.seed}`).toEqual([]);
      expect(r.maxOpen).toBeLessThanOrEqual(MAX_OPEN + 1);
    }
  });
  it('never serves a ladder task that cannot count (audit H5: 14 tasks served, 0 counted)', () => {
    for (const r of runs) expect(r.ladderIgnored, `${r.profile}/${r.seed}`).toEqual([]);
  });
  it('nothing is stuck at a level for 10 sessions in a row', () => {
    for (const r of runs) expect(r.maxStuck.sessions, `${r.profile}/${r.seed}: ${r.maxStuck.constructionId} at level ${r.maxStuck.level}`).toBeLessThan(10);
  });
  it('every learner gets somewhere: strong ahead of weak', () => {
    const lv = (name: string) => runs.filter((r) => r.profile === name).reduce((s, r) => s + r.levelSum, 0);
    expect(lv('strong')).toBeGreaterThan(lv('average'));
    expect(lv('average')).toBeGreaterThan(lv('weak'));
    for (const r of runs) expect(r.introduced).toBeGreaterThan(3);
  });
});
