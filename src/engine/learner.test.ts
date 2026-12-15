import { describe, expect, it } from 'vitest';
import { applyAiReview, applyAiReviews, applyAttempt, applyDiagnostic, emptyLearner, replayConstruction, replayLog } from './learner';
import { PROFILES, makeSyntheticPack, simulate } from './simulate';
import { type Attempt, DAY_MS, ensureAttemptIds, makeAttemptId, skillKey } from './types';

const pack = makeSyntheticPack(24);

describe('replay reproduces the incremental state', () => {
  for (const profile of ['strong', 'average', 'weak'] as const) {
    it(`non-reviewed ${profile} log: replayLog equals the state the reducer built`, () => {
      const sim = simulate({ pack, profile: PROFILES[profile], seed: 11 });
      expect(sim.log.length).toBeGreaterThan(200);
      expect(replayLog(sim.log)).toEqual(sim.state);
    });
  }
  it('also with gaps in studying and with a shuffled input order', () => {
    const sim = simulate({ pack, profile: PROFILES.average, seed: 4, offDays: [3, 4, 5, 6, 7, 8] });
    expect(replayLog([...sim.log].reverse())).toEqual(sim.state);
  });
  it('per construction replay equals the full state of that construction', () => {
    const sim = simulate({ pack, profile: PROFILES.average, seed: 2 });
    const id = Object.keys(sim.state.progress)[0] as string;
    const one = replayConstruction(id, sim.log);
    expect(one.progress[id]).toEqual(sim.state.progress[id]);
    for (const [k, v] of Object.entries(one.skills)) expect(sim.state.skills[k]).toEqual(v);
  });
});

describe('attempt ids', () => {
  it('are deterministic and safe', () => {
    expect(makeAttemptId(1_800_000_000_000, 's-2027 01/04', 3)).toBe('a-1800000000000-s_2027_01_04-3');
    expect(makeAttemptId(5, 's', 0)).toBe(makeAttemptId(5, 's', 0));
    expect(makeAttemptId(5, 'x'.repeat(100), 12).length).toBeLessThanOrEqual(64);
  });
  it('simulated attempts have unique ids', () => {
    const sim = simulate({ pack, profile: PROFILES.average, seed: 1, days: 10 });
    expect(new Set(sim.log.map((a) => a.id)).size).toBe(sim.log.length);
  });
  it('ensureAttemptIds fills only the missing ones, deterministically and uniquely', () => {
    const base: Attempt = { ts: 5, sessionId: 's', constructionId: 'c', mode: 'B', track: 'produce', phase: 'check', hints: 0, result: 2, graded: 'auto', errorTags: [], latencyMs: 1, durationMs: 1, difficulty: 1, attemptNo: 1 };
    const log: Attempt[] = [{ ...base }, { ...base }, { ...base, id: 'keep' }, { ...base, ts: 6 }];
    const a = ensureAttemptIds(log);
    expect(a.map((x) => x.id)).toEqual(['a-5-s-0', 'a-5-s-1', 'keep', 'a-6-s-0']);
    expect(ensureAttemptIds(log)).toEqual(a);
    expect(ensureAttemptIds(a)).toEqual(a);
    expect(log[0]?.id).toBeUndefined();
  });
});

describe('applyAiReview', () => {
  const sim = simulate({ pack, profile: PROFILES.strong, seed: 7 });
  const checkAttempt = (pred: (a: Attempt) => boolean) => sim.log.find(pred) as Attempt;

  it('an unchanged verdict leaves the state exactly as it was', () => {
    const a = checkAttempt((x) => x.phase === 'check' && x.result === 2 && x.hints === 0 && x.errorTags.length === 0);
    const r = applyAiReview(sim.state, sim.log, { id: a.id as string, verdict: 'correct', reviewedAt: 5 });
    expect(r.changes).toEqual([]);
    expect(r.state).toEqual(sim.state);
    expect(r.attempts.find((x) => x.id === a.id)).toMatchObject({ graded: 'ai', result: 2 });
  });

  it('a downgrade re-derives the SRS skill and the ladder from the log, equal to replaying the reviewed log', () => {
    const a = checkAttempt((x) => x.phase === 'check' && x.result >= 2 && x.hints === 0 && x.mode === 'B');
    const r = applyAiReview(sim.state, sim.log, { id: a.id as string, verdict: 'incorrect', errorTags: ['article'], reviewedAt: 5, reviewer: 'Claude' });
    expect(r.applied).toEqual([a.id]);
    expect(r.changes).toEqual([{ id: a.id, constructionId: a.constructionId, before: a.result, after: 0 }]);
    expect(r.attempts).toHaveLength(sim.log.length);
    expect(r.attempts.filter((x) => x.aiReview)).toHaveLength(1);
    expect(r.state).toEqual(replayLog(r.attempts));
    const key = skillKey(a.constructionId, a.track);
    expect(r.state.skills[key]).not.toEqual(sim.state.skills[key]);
    // other constructions and `seen` are untouched
    for (const [id, p] of Object.entries(sim.state.progress)) if (id !== a.constructionId) expect(r.state.progress[id]).toEqual(p);
    expect(r.state.seen).toEqual(sim.state.seen);
  });

  it('an upgrade (self-graded miss becomes acceptable) counts as a pass', () => {
    const a = checkAttempt((x) => x.phase === 'check' && x.result === 0);
    const r = applyAiReview(sim.state, sim.log, { id: a.id as string, verdict: 'acceptable', reviewedAt: 5 });
    expect(r.changes[0]).toMatchObject({ before: 0, after: 2 });
    expect(r.state).toEqual(replayLog(r.attempts));
  });

  it('several reviews at once equal the replay of the reviewed log; ids of the log only', () => {
    const picks = sim.log.filter((x) => x.phase === 'check').slice(10, 40);
    const reviews = picks.map((a, i) => ({ id: a.id as string, verdict: (['correct', 'acceptable', 'incorrect'] as const)[i % 3] as 'correct' | 'acceptable' | 'incorrect', reviewedAt: 9 }));
    const r = applyAiReviews(sim.state, sim.log, [...reviews, { id: 'nope', verdict: 'correct', reviewedAt: 9 }, { ...(reviews[0] as (typeof reviews)[number]), verdict: 'incorrect' }]);
    expect(r.applied).toHaveLength(picks.length);
    expect(r.skipped).toEqual([{ id: 'nope', reason: 'unknown-id' }]);
    expect(r.state).toEqual(replayLog(r.attempts));
    expect(r.attempts.find((x) => x.id === reviews[0]?.id)?.aiReview?.verdict).toBe('correct'); // first review of an id wins
  });

  it('a second review replaces the first one', () => {
    const a = checkAttempt((x) => x.phase === 'check' && x.result >= 2 && x.mode === 'B');
    const one = applyAiReview(sim.state, sim.log, { id: a.id as string, verdict: 'incorrect', reviewedAt: 1 });
    const two = applyAiReview(one.state, one.attempts, { id: a.id as string, verdict: 'correct', reviewedAt: 2 });
    expect(two.state).toEqual(replayLog(two.attempts));
    expect(two.attempts.find((x) => x.id === a.id)?.result).toBe(a.result);
    expect(two.state).toEqual(sim.state);
  });

  it('attempts without an id cannot be reviewed', () => {
    const noId = sim.log.map(({ id: _id, ...rest }) => rest as Attempt);
    const r = applyAiReview(sim.state, noId, { id: 'a-1', verdict: 'incorrect', reviewedAt: 1 });
    expect(r.applied).toEqual([]);
    expect(r.state).toEqual(sim.state);
  });

  it('keeps diagnostic start levels when re-deriving', () => {
    const t0 = 10 * DAY_MS;
    let s = applyDiagnostic(emptyLearner(), { c1: 4 }, t0);
    const mk = (n: number, result: 0 | 2): Attempt => ({
      id: makeAttemptId(t0 + n * 1000, 's', n), ts: t0 + n * 1000, sessionId: 's', constructionId: 'c1', mode: 'C', track: 'produce', phase: 'check', hints: 0, result,
      graded: 'auto', errorTags: [], latencyMs: 2000, durationMs: 3000, difficulty: 1, attemptNo: n + 1,
    });
    const log = [mk(1, 2), mk(2, 2), mk(3, 2)];
    for (const a of log) s = applyAttempt(s, a).state;
    const r = applyAiReview(s, log, { id: log[1]?.id as string, verdict: 'incorrect', reviewedAt: 1 }, { diagnosticAt: t0 });
    expect(r.state.progress.c1?.startLevel).toBe(4);
    const expected = replayConstruction('c1', r.attempts, { startLevel: 4, diagnosticAt: t0 });
    expect(r.state.progress.c1).toEqual(expected.progress.c1);
    expect(r.state.progress.c1?.level).toBeLessThanOrEqual(s.progress.c1?.level as number);
  });
});
