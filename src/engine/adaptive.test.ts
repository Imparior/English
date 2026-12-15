import { describe, expect, it } from 'vitest';
import {
  DELAYED_MIN_DAYS, type ConstructionProgress, deriveProgress, isWeak, newProgress, sameDifficultyTrends, stageOf, stepProgress, targetDifficulty,
} from './adaptive';
import { type Attempt, DAY_MS, type Mode, type Phase, type Result, TRACK_OF_MODE } from './types';

const T0 = 1_800_000_000_000;
let n = 0;
const att = (o: Partial<Attempt> & { mode: Mode; phase: Phase; result: Result }): Attempt => ({
  ts: T0 + n++ * 1000, sessionId: 's', constructionId: 'c1', track: TRACK_OF_MODE[o.mode], hints: 0, graded: 'auto', errorTags: [],
  latencyMs: 1000, durationMs: 2000, difficulty: 1, attemptNo: n, ...o,
});
const feed = (p: ConstructionProgress, as: Attempt[]) => as.reduce((acc, a) => stepProgress(acc, a).progress, p);

describe('ladder', () => {
  it('starts at stage 1 and the learn confirmation moves to stage 2', () => {
    let p = newProgress('c1', T0);
    expect(stageOf(p)).toBe(1);
    const r = stepProgress(p, att({ mode: 'A', phase: 'learn', result: 2 }));
    expect(r.decision).toBe('advance');
    p = r.progress;
    expect(p.level).toBe(1);
  });

  it('level comes from check and delayed attempts only: practice never moves it', () => {
    const p = feed(newProgress('c1', T0, 1), Array.from({ length: 6 }, () => att({ mode: 'A', phase: 'practice', result: 3 })));
    expect(p.level).toBe(1);
  });

  it('advances after two clean same-difficulty checks of the stage mode; wrong mode is ignored', () => {
    let p = newProgress('c1', T0, 1);
    expect(stepProgress(p, att({ mode: 'E', phase: 'check', result: 3 })).decision).toBe('ignored');
    p = stepProgress(p, att({ mode: 'A', phase: 'check', result: 2 })).progress;
    const r = stepProgress(p, att({ mode: 'A', phase: 'check', result: 2 }));
    expect(r.decision).toBe('advance');
    expect(r.progress.level).toBe(2);
    expect(r.progress.window).toEqual([]);
  });

  it('holds on hints or a partial answer; two clean in a row are still needed', () => {
    let p = newProgress('c1', T0, 1);
    p = stepProgress(p, att({ mode: 'A', phase: 'check', result: 2 })).progress;
    const r = stepProgress(p, att({ mode: 'A', phase: 'check', result: 2, hints: 1 }));
    expect(r.decision).toBe('hold');
    expect(r.progress.level).toBe(1);
  });

  it('compares only the same difficulty: a harder clean answer does not complete a pair', () => {
    let p = newProgress('c1', T0, 1);
    p = stepProgress(p, att({ mode: 'A', phase: 'check', result: 2, difficulty: 1 })).progress;
    const r = stepProgress(p, att({ mode: 'A', phase: 'check', result: 2, difficulty: 2 }));
    expect(r.decision).toBe('hold');
    expect(stepProgress(r.progress, att({ mode: 'A', phase: 'check', result: 2, difficulty: 2 })).decision).toBe('advance');
  });

  it('goes back after two failures at the same difficulty', () => {
    let p = newProgress('c1', T0, 3);
    p = stepProgress(p, att({ mode: 'C', phase: 'check', result: 0 })).progress;
    const r = stepProgress(p, att({ mode: 'C', phase: 'check', result: 0 }));
    expect(r.decision).toBe('back');
    expect(r.progress.level).toBe(2);
    expect(r.progress.backs).toBe(1);
  });

  it('stage 4 (produce with hint) accepts a hinted correct answer as clean', () => {
    const p = feed(newProgress('c1', T0, 3), [att({ mode: 'C', phase: 'check', result: 2, hints: 1 }), att({ mode: 'C', phase: 'check', result: 2, hints: 1 })]);
    expect(p.level).toBe(4);
  });

  it('stage 6 ignores examples of the topics used at stage 5', () => {
    let p = newProgress('c1', T0, 4);
    p = feed(p, [att({ mode: 'B', phase: 'check', result: 2, topic: 'work' }), att({ mode: 'B', phase: 'check', result: 2, topic: 'work' })]);
    expect(p.level).toBe(5);
    expect(p.homeTopics).toEqual(['work']);
    expect(stepProgress(p, att({ mode: 'B', phase: 'check', result: 3, topic: 'work' })).decision).toBe('ignored');
    expect(stepProgress(p, att({ mode: 'B', phase: 'check', result: 3, topic: 'daily' })).decision).toBe('hold');
  });

  it('delayed check counts only after 3 days; a clean one owns the construction, a failure goes back', () => {
    let p = newProgress('c1', T0, 7);
    p = { ...p, enteredAt: T0 };
    const early = stepProgress(p, att({ mode: 'B', phase: 'delayed', result: 3, ts: T0 + 2 * DAY_MS }));
    expect(early.decision).toBe('ignored');
    const ok = stepProgress(p, att({ mode: 'B', phase: 'delayed', result: 2, ts: T0 + DELAYED_MIN_DAYS * DAY_MS }));
    expect(ok.decision).toBe('advance');
    expect(ok.progress.level).toBe(8);
    const bad = stepProgress(p, att({ mode: 'B', phase: 'delayed', result: 0, ts: T0 + 4 * DAY_MS }));
    expect(bad.decision).toBe('back');
    expect(bad.progress.level).toBe(6);
    // delayed with a hint is not clean
    expect(stepProgress(p, att({ mode: 'B', phase: 'delayed', result: 2, hints: 1, ts: T0 + 4 * DAY_MS })).progress.level).toBe(7);
  });

  it('a failed retention check after ownership drops to stage 8 again', () => {
    const p = { ...newProgress('c1', T0, 8), enteredAt: T0 };
    expect(stepProgress(p, att({ mode: 'B', phase: 'delayed', result: 0 })).progress.level).toBe(7);
  });

  it('deriveProgress replays a log to the same state as stepping', () => {
    const log = [
      att({ mode: 'A', phase: 'learn', result: 2 }), att({ mode: 'A', phase: 'check', result: 2 }), att({ mode: 'A', phase: 'check', result: 3 }),
      att({ mode: 'E', phase: 'check', result: 2 }), att({ mode: 'E', phase: 'check', result: 0 }),
    ];
    const d = deriveProgress('c1', [...log].reverse());
    expect(d.level).toBe(2);
    expect(feed(newProgress('c1', log[0]!.ts), log)).toEqual(d);
  });

  it('target difficulty rises with level and eases after repeated holds', () => {
    expect([0, 2, 4, 6, 8].map((level) => targetDifficulty({ level, holds: 0 }))).toEqual([1, 2, 3, 4, 5]);
    expect(targetDifficulty({ level: 4, holds: 3 })).toBe(2);
    expect(targetDifficulty({ level: 0, holds: 9 })).toBe(1);
  });

  it('weak spot = at least half of recent attempts not clean, with 3+ samples', () => {
    let p = newProgress('c1', T0, 2);
    p = feed(p, [att({ mode: 'E', phase: 'practice', result: 0 }), att({ mode: 'E', phase: 'practice', result: 2 })]);
    expect(isWeak(p)).toBe(false);
    p = feed(p, [att({ mode: 'E', phase: 'practice', result: 1 })]);
    expect(isWeak(p)).toBe(true);
    p = feed(p, Array.from({ length: 6 }, () => att({ mode: 'E', phase: 'practice', result: 3 })));
    expect(isWeak(p)).toBe(false);
  });

  it('same-difficulty trends never mix difficulties', () => {
    const mk = (difficulty: 1 | 2, result: Result, i: number) => ({ ts: i, difficulty, result, phase: 'check' as const });
    const as = [mk(1, 0, 1), mk(1, 0, 2), mk(1, 2, 3), mk(1, 2, 4), mk(2, 2, 5), mk(2, 0, 6)];
    const t = sameDifficultyTrends(as);
    expect(t.find((x) => x.difficulty === 1)).toMatchObject({ n: 4, early: 0, late: 1, direction: 'up' });
    expect(t.find((x) => x.difficulty === 2)?.direction).toBe('unknown');
  });
});
