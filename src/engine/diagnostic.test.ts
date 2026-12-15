import { describe, expect, it } from 'vitest';
import { indexContent } from './content-index';
import { LEVEL_AFTER, UNPROBED_CAP, mapDiagnostic, selectProbes, shouldSkipProbe } from './diagnostic';
import { applyDiagnostic, emptyLearner } from './learner';
import { mulberry32 } from './rng';
import { makeSyntheticPack } from './simulate';
import type { ProbeResult } from './diagnostic';
import { stageOf } from './adaptive';

const content = indexContent(makeSyntheticPack(24));

describe('diagnostic', () => {
  const plan = selectProbes(content, mulberry32(1));
  it('probes every unit with read, listen and produce (15-20 minutes) plus 3 voice samples', () => {
    expect(plan.probes).toHaveLength(36);
    expect([...new Set(plan.probes.map((p) => p.unit))]).toHaveLength(12);
    expect(plan.voiceTopicIds.length).toBe(3);
    expect(plan.estimatedMinutes).toBeGreaterThanOrEqual(15);
    expect(plan.estimatedMinutes).toBeLessThanOrEqual(25);
    for (const p of plan.probes) expect(content.examples.get(p.exampleId)?.constructionIds).toContain(p.constructionId);
  });
  it('is deterministic per seed', () => {
    expect(selectProbes(content, mulberry32(1))).toEqual(plan);
  });
  const res = (pass: Record<string, [number, number?]>): ProbeResult[] =>
    plan.probes.filter((p) => pass[`${p.unit}-${p.track}`]).map((p) => ({ probeId: p.id, result: (pass[`${p.unit}-${p.track}`] as [number])[0] as 0, hints: pass[`${p.unit}-${p.track}`]?.[1] ?? 0 }));

  it('maps results to start levels', () => {
    const out = mapDiagnostic(content, plan.probes, res({
      '1-read': [3], '1-listen': [2], '1-produce': [2], // owned
      '2-read': [2], '2-listen': [2], '2-produce': [0], // listens, cannot produce
      '3-read': [2], '3-listen': [0], '3-produce': [0],
      '4-read': [2], '4-listen': [2], '4-produce': [2, 1], // produces with hint
      '5-read': [0],
    }));
    const lvl = (u: number) => out.units.find((x) => x.unit === u)?.level;
    expect(lvl(1)).toBe(LEVEL_AFTER.produce);
    expect(lvl(2)).toBe(LEVEL_AFTER.listen);
    expect(lvl(3)).toBe(LEVEL_AFTER.read);
    expect(lvl(4)).toBe(LEVEL_AFTER.produceHint);
    expect(lvl(5)).toBe(0);
    expect(lvl(6)).toBe(0);
    // only the probed construction gets its level; its unit mates are not introduced (M9)
    const u1 = content.constructions.filter((c) => c.unit === 1).map((c) => out.startLevels[c.id]);
    expect(u1.filter((x) => x !== undefined)).toEqual([5]);
    expect(UNPROBED_CAP).toBe(0);
    expect(out.startLevels[content.constructions.find((c) => c.unit === 5)!.id]).toBeUndefined();
    expect(out.skippedStages).toBe(Object.values(out.startLevels).reduce((a, b) => a + b, 0));
  });
  it('owned constructions skip to checks: stage 6 after the diagnostic', () => {
    const out = mapDiagnostic(content, plan.probes, res({ '1-read': [2], '1-listen': [2], '1-produce': [3] }));
    const s = applyDiagnostic(emptyLearner(), out.startLevels, 0);
    const probed = out.units[0]!.constructionId;
    expect(stageOf(s.progress[probed]!)).toBe(6);
    expect(s.progress[probed]!.startLevel).toBe(5);
  });
  it('skip rules: stop deeper probes after a failed recognition and after two failed units', () => {
    const u1 = plan.probes.filter((p) => p.unit === 1);
    const failedRead: ProbeResult[] = [{ probeId: u1[0]!.id, result: 0, hints: 0 }];
    expect(shouldSkipProbe(u1[1]!, plan.probes, failedRead)).toBe(true);
    expect(shouldSkipProbe(u1[2]!, plan.probes, failedRead)).toBe(true);
    expect(shouldSkipProbe(u1[1]!, plan.probes, [{ probeId: u1[0]!.id, result: 2, hints: 0 }])).toBe(false);
    const fails = [1, 2].map((u) => ({ probeId: plan.probes.find((p) => p.unit === u && p.track === 'read')!.id, result: 0 as const, hints: 0 }));
    expect(shouldSkipProbe(plan.probes.find((p) => p.unit === 3 && p.track === 'read')!, plan.probes, fails)).toBe(true);
    expect(shouldSkipProbe(plan.probes.find((p) => p.unit === 2 && p.track === 'read')!, plan.probes, fails.slice(0, 1))).toBe(false);
  });
});
