import { describe, expect, it } from 'vitest';
import { indexContent } from '../engine/content-index';
import { PROFILES, makeSyntheticPack, simulate } from '../engine/simulate';
import type { Attempt } from '../engine';
import { EXPORT_FORMAT, FIELDS, buildExport, buildReviewQueue, exportJSON, undocumentedPaths } from './export';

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
      graded: 'ai', errorTags: ['x'], latencyMs: 1, durationMs: 1, difficulty: 1, attemptNo: 1, recordingId: 'r', topic: 'daily',
      id: 'a-1-s-0', promptRu: 'Я иду', promptEn: 'I go', answerText: 'I go', acceptedSnapshot: ['I go'], autoVerdict: 'no-match', selfGrade: 1,
      hintsUsed: [{ kind: 'pattern', text: 'be going to' }],
      steps: [{ promptRu: 'p', promptEn: 'q', answerText: 'a', acceptedSnapshot: ['a'], autoVerdict: 'match' }],
      aiReview: { verdict: 'acceptable', correctedEn: 'I am going.', noteRu: 'ок', errorTags: ['tense'], reviewedAt: 5, reviewer: 'Claude' },
      preReview: { result: 1, graded: 'self', errorTags: ['other'] },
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
    expect(Object.keys(doc.indicators)).toEqual(['passive', 'active', 'grammar', 'speed', 'noHint', 'retention', 'coverage', 'verification']);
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

describe('review queue', () => {
  const base: Attempt = {
    ts: 1000, sessionId: 's1', constructionId: 'c01', mode: 'B', track: 'produce', phase: 'check', hints: 0, result: 2, graded: 'auto', errorTags: [],
    latencyMs: 3000, durationMs: 5000, difficulty: 2, attemptNo: 1,
  };
  const log: Attempt[] = [
    { ...base, id: 'a1', ts: 1000, answerText: 'I am going to call him.', promptRu: 'Я собираюсь ему позвонить.', acceptedSnapshot: ["I'm going to call him."], autoVerdict: 'match' },
    { ...base, id: 'a2', ts: 2000, answerText: 'I will to call him', promptRu: 'Я позвоню ему.', acceptedSnapshot: ["I'll call him."], autoVerdict: 'no-match', selfGrade: 0, result: 0, graded: 'self', hintsUsed: [{ kind: 'pattern' }] },
    { ...base, id: 'a3', ts: 3000, answerText: 'done already', aiReview: { verdict: 'correct', reviewedAt: 9 } },
    { ...base, id: 'a4', ts: 4000 },
    { ...base, ts: 5000, answerText: 'no id' },
    { ...base, id: 'a6', ts: 6000, answerText: '   ' },
  ];
  it('lists only answered, un-reviewed attempts with an id; no-match first', () => {
    const q = buildReviewQueue(log);
    expect(q.map((x) => x.id)).toEqual(['a2', 'a1']);
    expect(q[0]).toMatchObject({ answerText: 'I will to call him', autoVerdict: 'no-match', selfGrade: 0, promptRu: 'Я позвоню ему.', acceptedSnapshot: ["I'll call him."], result: 0, hints: 0 });
    expect(q[1]?.selfGrade).toBeUndefined();
    expect(buildReviewQueue(log, { limit: 1 })).toHaveLength(1);
    expect(buildReviewQueue([])).toEqual([]);
  });
  it('exports only the queue as full rows when asked, with aggregates over the whole log', () => {
    const inp = { attempts: log, progress: {}, skills: {}, constructions: [], now: 10_000 };
    const d = buildExport({ ...inp, reviewQueueOnly: true });
    expect(d.logFilter).toBe('review-queue');
    expect(d.log.map((a) => a.id)).toEqual(['a1', 'a2']);
    expect(d.totals.attempts).toBe(6);
    expect(undocumentedPaths(d)).toEqual([]);
    expect(buildExport(inp).logFilter).toBe('all');
    expect(buildExport(inp).log).toHaveLength(6);
  });
  it('full rows keep the saved answer data', () => {
    const d = buildExport({ attempts: log, progress: {}, skills: {}, constructions: [], now: 10_000 });
    const row = d.log.find((a) => a.id === 'a2');
    expect(row).toMatchObject({ answerText: 'I will to call him', autoVerdict: 'no-match', selfGrade: 0, hintsUsed: [{ kind: 'pattern' }] });
    expect(exportJSON({ attempts: log, progress: {}, skills: {}, constructions: [], now: 10_000 })).toContain('"answerText": "I will to call him"');
  });
});
