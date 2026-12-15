import { describe, expect, it } from 'vitest';
import { type Attempt, DAY_MS, type Mode, type Phase, type Result, TRACK_OF_MODE, newProgress } from '../engine';
import { aggregate, median, rate } from './aggregate';

const T0 = Date.UTC(2027, 0, 4, 12);
let n = 0;
const att = (o: Partial<Attempt> & { mode: Mode; phase: Phase; result: Result }): Attempt => ({
  ts: T0 + n++ * 1000, sessionId: 's1', constructionId: 'c1', track: TRACK_OF_MODE[o.mode], hints: 0, graded: 'auto', errorTags: [],
  latencyMs: 2000, durationMs: 6000, difficulty: 1, attemptNo: n, ...o,
});

describe('aggregate', () => {
  it('handles an empty log', () => {
    const a = aggregate([], { now: T0 });
    expect(a.totals).toMatchObject({ attempts: 0, sessions: 0, firstTs: null });
    expect(a.indicators.passive.accuracy).toBeNull();
    expect(a.indicators.noHint.rate).toBeNull();
    expect(a.indicators.coverage.byLevel).toHaveLength(9);
  });

  it('median and rate helpers', () => {
    expect(median([])).toBeNull();
    expect(median([3, 1, 2])).toBe(2);
    expect(median([1, 2, 3, 4])).toBe(3);
    expect(rate([{ result: 2, hints: 0 }, { result: 2, hints: 1 }, { result: 0, hints: 0 }, { result: 3, hints: 0 }])).toEqual({ n: 4, pass: 3, accuracy: 0.75, cleanRate: 0.5 });
  });

  it('passive vs active accuracy counts check and delayed attempts only', () => {
    const a = aggregate([
      att({ mode: 'A', phase: 'check', result: 2 }), att({ mode: 'E', phase: 'check', result: 0 }), att({ mode: 'A', phase: 'practice', result: 0 }),
      att({ mode: 'B', phase: 'check', result: 3 }), att({ mode: 'G', phase: 'delayed', result: 2, hints: 1 }), att({ mode: 'B', phase: 'learn', result: 0 }),
    ], { now: T0 + DAY_MS });
    expect(a.indicators.passive).toMatchObject({ n: 2, pass: 1, accuracy: 0.5 });
    expect(a.indicators.active).toMatchObject({ n: 2, pass: 2, accuracy: 1, cleanRate: 0.5 });
    expect(a.tracks.find((t) => t.track === 'produce')).toMatchObject({ attempts: 2, checks: 1 });
  });

  it('grammar: error tags ranked, untagged misses counted', () => {
    const a = aggregate([
      att({ mode: 'B', phase: 'check', result: 0, errorTags: ['article', 'aux'], constructionId: 'c1' }),
      att({ mode: 'B', phase: 'check', result: 1, errorTags: ['article'], constructionId: 'c2' }),
      att({ mode: 'B', phase: 'check', result: 0, constructionId: 'c2' }),
      att({ mode: 'B', phase: 'check', result: 2, constructionId: 'c2' }),
    ], { now: T0 });
    const g = a.indicators.grammar;
    expect(g.taggedErrors).toBe(3);
    expect(g.untaggedMisses).toBe(1);
    expect(g.byTag.map((t) => [t.tag, t.count])).toEqual([['article', 2], ['aux', 1]]);
    expect(g.byTag[0]?.constructionIds).toEqual(['c1', 'c2']);
    expect(g.accuracy).toBe(0.25);
  });

  it('speed: latency of correct answers; AI-graded attempts without latency are skipped; same difficulty only', () => {
    const fast = (i: number, d: 1 | 2, ms: number) => att({ mode: 'B', phase: 'check', result: 2, difficulty: d, latencyMs: ms, ts: T0 + i });
    const a = aggregate([
      fast(1, 1, 4000), fast(2, 1, 4000), fast(3, 1, 2000), fast(4, 1, 2000), fast(5, 2, 9000),
      att({ mode: 'H', phase: 'check', result: 3, graded: 'ai', latencyMs: 0, ts: T0 + 6 }), att({ mode: 'B', phase: 'check', result: 0, latencyMs: 99999, ts: T0 + 7 }),
    ], { now: T0 });
    expect(a.indicators.speed.medianLatencyMs).toBe(4000);
    expect(a.indicators.speed.trend.find((t) => t.difficulty === 1)).toMatchObject({ n: 4, earlyMs: 4000, lateMs: 2000, direction: 'faster' });
    expect(a.indicators.speed.trend.find((t) => t.difficulty === 2)?.direction).toBe('unknown');
  });

  it('no-hint rate overall and for the last 7 days', () => {
    const a = aggregate([
      att({ mode: 'B', phase: 'check', result: 2, hints: 1, ts: T0 - 10 * DAY_MS }), att({ mode: 'B', phase: 'check', result: 2, hints: 1, ts: T0 - 9 * DAY_MS }),
      att({ mode: 'B', phase: 'check', result: 2, ts: T0 - DAY_MS }), att({ mode: 'B', phase: 'check', result: 2, hints: 1, ts: T0 - 1000 }),
      att({ mode: 'A', phase: 'learn', result: 2, hints: 1, ts: T0 }),
    ], { now: T0 });
    expect(a.indicators.noHint).toEqual({ rate: 0.25, last7DaysRate: 0.5, n: 4 });
  });

  it('retention from delayed checks, bucketed by the gap since the previous attempt', () => {
    const a = aggregate([
      att({ mode: 'B', phase: 'check', result: 2, ts: T0 }), att({ mode: 'B', phase: 'delayed', result: 2, ts: T0 + 4 * DAY_MS }),
      att({ mode: 'B', phase: 'delayed', result: 0, ts: T0 + 20 * DAY_MS }), att({ mode: 'B', phase: 'delayed', result: 2, hints: 1, constructionId: 'c9', ts: T0 + 21 * DAY_MS }),
    ], { now: T0 + 30 * DAY_MS });
    expect(a.indicators.retention).toMatchObject({ delayedChecks: 3, passRate: 0.667, cleanRate: 0.333 });
    expect(a.indicators.retention.byGap).toEqual([{ gap: '3-6 days', n: 1, passRate: 1 }, { gap: '14+ days', n: 1, passRate: 0 }]);
  });

  it('coverage from progress, days in the requested time zone', () => {
    const p = (id: string, level: number) => ({ ...newProgress(id, T0, level) });
    const a = aggregate([att({ mode: 'B', phase: 'check', result: 2, ts: Date.UTC(2027, 0, 4, 23, 30) }), att({ mode: 'B', phase: 'check', result: 0, sessionId: 's2', ts: Date.UTC(2027, 0, 5, 0, 30) })], {
      now: T0, tzOffsetMin: 180, totalConstructions: 60, progress: { c1: p('c1', 8), c2: p('c2', 2), c3: p('c3', 2) },
    });
    expect(a.indicators.coverage).toMatchObject({ introduced: 3, total: 60, owned: 1, meanLevel: 4 });
    expect(a.indicators.coverage.byLevel.find((l) => l.level === 2)?.count).toBe(2);
    expect(a.days.map((d) => d.date)).toEqual(['2027-01-05']); // both are 05 in UTC+3
    expect(a.days[0]).toMatchObject({ attempts: 2, sessions: 2 });
  });
});

describe('verification (AI vs template / self grading)', () => {
  it('is empty for an empty log', () => {
    expect(aggregate([], { now: T0 }).indicators.verification).toEqual({
      n: 0, aiVerified: 0, templateOrSelf: 0, unverifiedShare: null, withAnswerText: 0, awaitingReview: 0,
      verdicts: { correct: 0, acceptable: 0, incorrect: 0 }, flippedToPass: 0, flippedToFail: 0,
    });
  });
  it('counts AI-graded vs template/self-graded answers and the review queue', () => {
    const reviewed = att({ mode: 'B', phase: 'check', result: 0, graded: 'ai', id: 'r1', answerText: 'x', aiReview: { verdict: 'incorrect', reviewedAt: 1 }, preReview: { result: 2, graded: 'auto', errorTags: [] } });
    const up = att({ mode: 'B', phase: 'check', result: 2, graded: 'ai', id: 'r2', answerText: 'y', aiReview: { verdict: 'acceptable', reviewedAt: 1 }, preReview: { result: 0, graded: 'self', errorTags: [] } });
    const v = aggregate([
      att({ mode: 'B', phase: 'check', result: 2, id: 'u1', answerText: 'a' }), att({ mode: 'B', phase: 'check', result: 1, graded: 'self', id: 'u2', answerText: 'b' }),
      att({ mode: 'B', phase: 'practice', result: 2 }), att({ mode: 'A', phase: 'learn', result: 2, graded: 'self' }), reviewed, up,
    ], { now: T0 }).indicators.verification;
    expect(v).toMatchObject({ n: 5, aiVerified: 2, templateOrSelf: 3, unverifiedShare: 0.6, withAnswerText: 4, awaitingReview: 2, verdicts: { correct: 0, acceptable: 1, incorrect: 1 }, flippedToPass: 1, flippedToFail: 1 });
  });
  it('reviewed attempts count as graded ai in totals and drive accuracy with the AI result', () => {
    const a = aggregate([att({ mode: 'B', phase: 'check', result: 0, graded: 'ai', aiReview: { verdict: 'incorrect', reviewedAt: 1 } }), att({ mode: 'B', phase: 'check', result: 2 })], { now: T0 });
    expect(a.totals.graded).toEqual({ auto: 1, self: 0, ai: 1 });
    expect(a.indicators.active).toMatchObject({ n: 2, pass: 1, accuracy: 0.5 });
  });
});
