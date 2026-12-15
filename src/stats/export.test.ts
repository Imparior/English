import { describe, expect, it } from 'vitest';
import { indexContent } from '../engine/content-index';
import { PROFILES, makeSyntheticPack, simulate } from '../engine/simulate';
import type { Attempt } from '../engine';
import { EXPORT_FORMAT, FIELDS, buildExport, exportJSON, undocumentedPaths } from './export';

const pack = makeSyntheticPack(24);
const content = indexContent(pack);
const sim = simulate({ pack, profile: PROFILES.average, seed: 3 });
const input = {
  attempts: sim.log, progress: sim.state.progress, skills: sim.state.skills, now: Date.UTC(2027, 1, 5),
  constructions: content.constructions.map((c) => ({ id: c.id, pattern: c.pattern, unit: c.unit })), appVersion: '0.1.0',
};

describe('AI export', () => {
  const doc = buildExport(input);
  it('describes every field of the document', () => {
    expect(undocumentedPaths(doc)).toEqual([]);
  });
  it('describes every key of Attempt, including optional ones', () => {
    const full: Attempt = {
      ts: 1, sessionId: 's', constructionId: 'c', exampleId: 'e', itemId: 'i', mode: 'B', track: 'produce', phase: 'check', hints: 0, result: 2,
      graded: 'auto', errorTags: ['x'], latencyMs: 1, durationMs: 1, difficulty: 1, attemptNo: 1, recordingId: 'r', topic: 'daily',
    };
    const d = buildExport({ ...input, attempts: [full], progress: {}, skills: {} });
    expect(undocumentedPaths(d)).toEqual([]);
    for (const k of Object.keys(full)) expect(FIELDS[`log[].${k}`], k).toBeTruthy();
  });
  it('has no description without a purpose: every FIELDS path starts at a root key', () => {
    const roots = new Set(Object.keys(doc));
    for (const p of Object.keys(FIELDS)) expect(roots.has(p.split(/[.[]/)[0] as string), p).toBe(true);
    for (const [p, d] of Object.entries(FIELDS)) expect(d.length, p).toBeGreaterThan(8);
  });
  it('carries the full log, the 7 indicators and the engine rules', () => {
    expect(doc.format).toBe(EXPORT_FORMAT);
    expect(doc.log).toHaveLength(sim.log.length);
    expect(Object.keys(doc.indicators)).toEqual(['passive', 'active', 'grammar', 'speed', 'noHint', 'retention', 'coverage']);
    expect(doc.engine.intervalsDays).toEqual([1, 3, 7, 14, 30, 60]);
    expect(doc.engine.ladder).toHaveLength(8);
    expect(doc.engine.modes).toHaveLength(8);
    expect(doc.indicators.coverage.total).toBe(24);
    const c = doc.constructions.find((x) => x.id === 'c01');
    expect(c?.pattern).toBe('pattern c01');
    expect(c?.skills.length).toBeGreaterThan(0);
  });
  it('is JSON-safe and deterministic', () => {
    const text = exportJSON(input);
    expect(JSON.parse(text).log).toHaveLength(sim.log.length);
    expect(exportJSON(input)).toBe(text);
    expect(text).not.toContain('undefined');
  });
  it('works for an empty learner', () => {
    const d = buildExport({ attempts: [], progress: {}, skills: {}, constructions: [], now: 1 });
    expect(undocumentedPaths(d)).toEqual([]);
    expect(d.indicators.coverage.total).toBeNull();
  });
});
