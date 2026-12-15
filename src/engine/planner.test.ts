import { describe, expect, it } from 'vitest';
import { indexContent } from './content-index';
import { applyAttempt, emptyLearner, introduce } from './learner';
import {
  EST_SECONDS, MAX_OPEN, SESSION_OPTIONS, SETTLED_LEVEL, type SessionMinutes, planSession, planWrapup, sectionSeconds, sessionSecondsPlanned, unlockable,
} from './planner';
import { mulberry32 } from './rng';
import { makeSyntheticPack } from './simulate';
import { type Attempt, DAY_MS, type Mode, type Phase, type Result, TRACK_OF_MODE } from './types';

const content = indexContent(makeSyntheticPack(24));
const T0 = 1_800_000_000_000;
let n = 0;
const att = (cid: string, mode: Mode, phase: Phase, result: Result, o: Partial<Attempt> = {}): Attempt => ({
  ts: T0, sessionId: 's', constructionId: cid, mode, track: TRACK_OF_MODE[mode], phase, hints: 0, result, graded: 'auto', errorTags: [],
  latencyMs: 1000, durationMs: 2000, difficulty: 1, attemptNo: ++n, ...o,
});
const plan = (state = emptyLearner(), minutes: SessionMinutes = 30, now = T0, seed = 1) =>
  planSession({ content, state, minutes, now, rnd: mulberry32(seed), sessionId: 'sess' });

describe('planner', () => {
  it('time shares are scaled from the 30-minute sample', () => {
    expect(sectionSeconds(30, 'review')).toBe(240);
    expect(sectionSeconds(30, 'wrapup')).toBe(120);
    expect(sectionSeconds(60, 'freeVoice')).toBe(600);
    expect(sectionSeconds(5, 'new')).toBeCloseTo(50);
    expect(sectionSeconds('unlimited', 'new')).toBe(Infinity);
  });

  it('a fresh learner gets new constructions only, in teaching order, up to the open cap', () => {
    const s = plan();
    expect(s.queue.length).toBeGreaterThan(0);
    expect(s.queue.every((t) => t.kind === 'new')).toBe(true);
    const intro = s.queue.filter((t) => t.phase === 'learn').map((t) => t.constructionId);
    expect(intro.length).toBeLessThanOrEqual(MAX_OPEN);
    expect(intro).toEqual(unlockable(content, emptyLearner()));
    expect(intro).toHaveLength(MAX_OPEN);
    expect(intro.every((id) => content.byId.get(id)?.prereq.length === 0)).toBe(true);
    expect(intro.map((id) => content.orderOf.get(id))).toEqual([...intro.map((id) => content.orderOf.get(id) as number)].sort((a, b) => a - b));
  });

  it('respects prerequisites: c02 needs c01 settled', () => {
    expect(unlockable(content, emptyLearner())).not.toContain('c02');
    let s = introduce(emptyLearner(), 'c01', T0, SETTLED_LEVEL);
    expect(unlockable(content, s)).toContain('c02');
    s = introduce(emptyLearner(), 'c01', T0, SETTLED_LEVEL - 1);
    expect(unlockable(content, s)).not.toContain('c02');
  });

  it('never unlocks beyond the open cap', () => {
    let s = emptyLearner();
    for (const id of ['c01', 'c03', 'c05', 'c07']) s = introduce(s, id, T0, 1);
    expect(unlockable(content, s)).toEqual([]);
    s = introduce(emptyLearner(), 'c01', T0, 1);
    expect(unlockable(content, s, 2).length).toBeLessThanOrEqual(1);
  });

  it('queue order is due reviews, weak spots, then new; reviews are due', () => {
    let s = emptyLearner();
    s = introduce(s, 'c01', T0, 5);
    s = applyAttempt(s, att('c01', 'C', 'check', 2, { ts: T0 - 3 * DAY_MS })).state; // produce skill due 2 days ago
    // c03: weak (3 bad attempts)
    s = introduce(s, 'c03', T0, 2);
    for (let i = 0; i < 3; i++) s = applyAttempt(s, att('c03', 'E', 'practice', 0, { ts: T0 - 10 * DAY_MS + i })).state;
    s = introduce(s, 'c05', T0, 1);
    const q = plan(s).queue;
    const kinds = q.map((t) => t.kind);
    const rank = { review: 0, weak: 1, new: 2, wrapup: 3 };
    expect(kinds.map((k) => rank[k])).toEqual([...kinds.map((k) => rank[k])].sort());
    expect(kinds).toContain('review');
    expect(kinds).toContain('weak');
    for (const t of q.filter((t) => t.kind === 'review')) expect(t.dueAt).toBeLessThanOrEqual(T0);
    expect(q.find((t) => t.kind === 'review' && t.constructionId === 'c01')).toMatchObject({ track: 'produce' });
    expect(q.find((t) => t.kind === 'weak')).toMatchObject({ constructionId: 'c03', phase: 'practice' });
  });

  it('does not schedule a skill before it is due', () => {
    let s = introduce(emptyLearner(), 'c01', T0, 5);
    s = applyAttempt(s, att('c01', 'C', 'check', 2, { ts: T0 })).state; // due T0 + 1 day
    expect(plan(s, 30, T0 + 1000).queue.filter((t) => t.kind === 'review')).toEqual([]);
    expect(plan(s, 30, T0 + DAY_MS).queue.filter((t) => t.kind === 'review')).toHaveLength(1);
  });

  it('stage 8 construction gets a delayed check after 3 days', () => {
    const s = introduce(emptyLearner(), 'c01', T0, 7);
    expect(plan(s, 30, T0 + 2 * DAY_MS).queue.filter((t) => t.phase === 'delayed')).toHaveLength(0);
    const d = plan(s, 30, T0 + 3 * DAY_MS).queue.filter((t) => t.phase === 'delayed');
    expect(d).toHaveLength(1);
    expect(d[0]).toMatchObject({ constructionId: 'c01', kind: 'review', stage: 8 });
  });

  it('session length follows the chosen minutes', () => {
    let s = emptyLearner();
    for (const [i, id] of ['c01', 'c03', 'c05', 'c07'].entries()) s = introduce(s, id, T0, 2 + i);
    const totals = ([5, 10, 20, 30, 60] as const).map((m) => sessionSecondsPlanned(plan(s, m)));
    for (const [i, m] of ([5, 10, 20, 30, 60] as const).entries()) expect(totals[i]).toBeLessThanOrEqual(m * 60);
    expect([...totals].sort((a, b) => a - b)).toEqual(totals);
    expect(totals[0]).toBeGreaterThan(0);
  });

  it('unlimited sessions are capped and contain everything due', () => {
    expect(SESSION_OPTIONS).toEqual([5, 10, 20, 30, 60, 'unlimited']);
    let s = emptyLearner();
    for (const id of content.order.slice(0, 10)) s = introduce(s, id, T0, 6);
    for (const id of content.order.slice(0, 10)) s = applyAttempt(s, att(id, 'B', 'check', 2, { ts: T0 - 5 * DAY_MS })).state;
    const u = plan(s, 'unlimited');
    expect(u.queue.filter((t) => t.kind === 'review').length).toBe(10);
    expect(u.wrapupSeconds).toBe(0);
  });

  it('is deterministic for a seed and every task has content', () => {
    const s = introduce(emptyLearner(), 'c01', T0, 5);
    expect(JSON.stringify(plan(s, 30, T0, 4))).toBe(JSON.stringify(plan(s, 30, T0, 4)));
    for (const t of plan(s, 60).queue) {
      expect(t.estSeconds).toBe(t.phase === 'learn' ? EST_SECONDS.learn : EST_SECONDS[t.mode]);
      if (['A', 'B', 'C', 'E', 'F'].includes(t.mode)) expect(content.examples.has(t.exampleId as string)).toBe(true);
      else expect(t.itemId).toBeTruthy();
    }
  });

  it('wrap-up repeats errors of the session with another example', () => {
    const s = introduce(emptyLearner(), 'c01', T0, 5);
    const failed = att('c01', 'B', 'check', 0, { exampleId: 'c01-e1' });
    const w = planWrapup({ content, state: s, minutes: 30, now: T0, rnd: mulberry32(2), sessionId: 'w' }, { wrapupSeconds: 120 }, [failed, att('c01', 'A', 'learn', 0)]);
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ kind: 'wrapup', section: 'wrapup', constructionId: 'c01', mode: 'B' });
    expect(w[0]!.exampleId).not.toBe('c01-e1');
  });
});
