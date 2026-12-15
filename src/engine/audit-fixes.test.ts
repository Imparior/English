// Regression tests for the engine side of the 2026-12-15 audit (H5, M6, M7, M8, M9, L1). Each reproduces the probe of the report.
import { describe, expect, it } from 'vitest';
import { askedHints, deriveProgress, newProgress, stageOf, stepProgress, weakness } from './adaptive';
import { MAX_OPEN, SETTLED_LEVEL, openCount, planSession, unlockable, type SessionMinutes } from './planner';
import { indexContent } from './content-index';
import { mapDiagnostic, selectProbes } from './diagnostic';
import { applyAttempt, emptyLearner, introduce, replayLog } from './learner';
import { mulberry32 } from './rng';
import { makeSyntheticPack } from './simulate';
import { type Attempt, DAY_MS, type Mode, type Phase, type Result, STAGE_CARD_HINT, TRACK_OF_MODE } from './types';
import type { Topic } from '../content/types';

const T0 = 1_800_000_000_000;
let n = 0;
const att = (o: Partial<Attempt> & { mode: Mode; phase: Phase; result: Result }): Attempt => ({
  ts: T0 + n++ * 1000, sessionId: 's', constructionId: 'c01', track: TRACK_OF_MODE[o.mode], hints: 0, graded: 'auto', errorTags: [],
  latencyMs: 1000, durationMs: 2000, difficulty: 1, attemptNo: n, ...o,
});

describe('M6: the delayed check counts only for production modes', () => {
  const owned7 = () => ({ ...newProgress('c01', T0, 7), enteredAt: T0 });
  it('a mode A or E self-report days later does not own the construction', () => {
    for (const mode of ['A', 'E', 'F'] as const) {
      const r = stepProgress(owned7(), att({ mode, phase: 'delayed', result: 3, ts: T0 + 4 * DAY_MS }));
      expect(r.decision, mode).toBe('ignored');
      expect(r.progress.level, mode).toBe(7);
    }
  });
  it('B, C, D, G and H still own it', () => {
    for (const mode of ['B', 'C', 'D', 'G', 'H'] as const) {
      expect(stepProgress(owned7(), att({ mode, phase: 'delayed', result: 2, ts: T0 + 4 * DAY_MS })).progress.level, mode).toBe(8);
    }
  });
  it('the planner never makes a delayed task of a read / listen / shadow review', () => {
    const content = indexContent(makeSyntheticPack(24));
    let st = introduce(emptyLearner(), 'c01', T0, 7);
    st = { ...st, progress: { c01: { ...st.progress.c01!, enteredAt: T0 } } };
    // SRS states of every track, all due four days later
    for (const track of ['read', 'listen', 'produce', 'speak'] as const) {
      st = applyAttempt(st, att({ mode: ({ read: 'A', listen: 'E', produce: 'B', speak: 'G' } as const)[track], phase: 'check', result: 2, ts: T0 })).state;
    }
    const s = planSession({ content, state: st, minutes: 30, now: T0 + 4 * DAY_MS, rnd: mulberry32(3), sessionId: 'x' });
    const delayed = s.queue.filter((t) => t.phase === 'delayed');
    expect(delayed.length).toBeGreaterThan(0);
    for (const t of delayed) expect(['B', 'C', 'D', 'G', 'H']).toContain(t.mode);
    for (const t of s.queue.filter((x) => x.mode === 'A' || x.mode === 'E' || x.mode === 'F')) expect(t.phase).not.toBe('delayed');
  });
});

describe('M7: the built-in stage-4 construction card is not a hint for the weak-spot memory', () => {
  const stage4 = () => newProgress('c01', T0, 3);
  const card = [{ kind: STAGE_CARD_HINT }];
  it('three correct answers with the stage card are not weak (probe: weakness 0.5 -> 1.0 before)', () => {
    let p = stage4();
    for (let i = 0; i < 3; i++) p = stepProgress(p, att({ mode: 'C', phase: 'check', result: 2, hints: 1, hintsUsed: card, difficulty: 2 })).progress;
    expect(weakness(p)).toBe(0);
  });
  it('logs written before the kind existed: a construction-card of a mode C task at stage 4 is the same card', () => {
    let p = stage4();
    p = stepProgress(p, att({ mode: 'C', phase: 'check', result: 2, hints: 1, hintsUsed: [{ kind: 'construction-card' }], difficulty: 2 })).progress;
    expect(p.recent[0]?.clean).toBe(true);
    // ... but at stage 6 the learner opened it himself
    const p6 = newProgress('c01', T0, 5);
    expect(stepProgress(p6, att({ mode: 'C', phase: 'check', result: 2, hints: 1, hintsUsed: [{ kind: 'construction-card' }] })).progress.recent[0]?.clean).toBe(false);
  });
  it('a hint the learner asked for still makes the answer not clean; a wrong answer still is not clean', () => {
    expect(askedHints({ hints: 2, hintsUsed: [{ kind: STAGE_CARD_HINT }, { kind: 'translation' }], mode: 'C' }, 4)).toBe(1);
    const p = stepProgress(stage4(), att({ mode: 'C', phase: 'check', result: 2, hints: 2, hintsUsed: [{ kind: STAGE_CARD_HINT }, { kind: 'translation' }], difficulty: 2 })).progress;
    expect(p.recent[0]?.clean).toBe(false);
    expect(stepProgress(stage4(), att({ mode: 'C', phase: 'check', result: 0, hints: 1, hintsUsed: card, difficulty: 2 })).progress.recent[0]?.clean).toBe(false);
    // attempts without hintsUsed (old logs, other modes) keep the old rule
    expect(stepProgress(stage4(), att({ mode: 'B', phase: 'check', result: 2, hints: 1 })).progress.recent[0]?.clean).toBe(false);
  });
  it('the ladder itself still passes stage 4 with the card', () => {
    let p = stage4();
    for (let i = 0; i < 2; i++) p = stepProgress(p, att({ mode: 'C', phase: 'check', result: 2, hints: 1, hintsUsed: card, difficulty: 2 })).progress;
    expect(stageOf(p)).toBe(5);
  });
});

describe('M9: diagnostic engine side', () => {
  const content = indexContent(makeSyntheticPack(60));
  const plan = selectProbes(content, mulberry32(1));
  const allPass = plan.probes.map((p) => ({ probeId: p.id, result: 2 as Result, hints: 0 }));
  it('an all-pass diagnostic starts only the probed constructions; the rest unlock in order within MAX_OPEN', () => {
    const out = mapDiagnostic(content, plan.probes, allPass);
    expect(Object.keys(out.startLevels)).toHaveLength(12); // one per unit, not 60
    let st = emptyLearner();
    for (const [id, lvl] of Object.entries(out.startLevels)) st = introduce(st, id, T0, lvl);
    expect(openCount(st)).toBeLessThanOrEqual(MAX_OPEN);
    const next = unlockable(content, st);
    expect(next.length).toBeLessThanOrEqual(MAX_OPEN - openCount(st));
    expect(next.length).toBeGreaterThan(0); // not stuck (the audit: 48 open, nothing unlockable)
    const order = next.map((id) => content.orderOf.get(id) as number);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    // a plan for that learner respects the cap
    const s = planSession({ content, state: st, minutes: 30, now: T0, rnd: mulberry32(2), sessionId: 's' });
    const intro = s.queue.filter((t) => t.phase === 'learn' && !st.progress[t.constructionId]);
    expect(openCount(st) + intro.length).toBeLessThanOrEqual(MAX_OPEN);
  });
  it('hinted and read-only results take open slots only up to MAX_OPEN, earliest units first', () => {
    const readOnly = plan.probes.filter((p) => p.track === 'read').map((p) => ({ probeId: p.id, result: 2 as Result, hints: 0 }));
    const out = mapDiagnostic(content, plan.probes, readOnly);
    const started = Object.keys(out.startLevels);
    expect(started).toHaveLength(MAX_OPEN);
    expect(out.units.filter((u) => u.introduced).map((u) => u.unit)).toEqual([1, 2, 3, 4]);
    expect(out.units.find((u) => u.unit === 9)).toMatchObject({ level: 2, introduced: false });
    expect(mapDiagnostic(content, plan.probes, readOnly, { maxOpen: 6 }).startLevels).not.toEqual(out.startLevels);
  });
});

describe('diagnostic phase never counts', () => {
  it('moves no ladder, SRS, weak spot or introduction, but is kept in the log', () => {
    const a = att({ mode: 'B', phase: 'diagnostic', result: 3, exampleId: 'c05-e0' });
    const r = applyAttempt(emptyLearner(), a);
    expect(r.state.progress).toEqual({});
    expect(r.state.skills).toEqual({});
    expect(r.state.seen['c05-e0']).toBe(a.ts);
    let p = newProgress('c01', T0, 3);
    for (let i = 0; i < 4; i++) p = stepProgress(p, att({ mode: 'C', phase: 'diagnostic', result: 0 })).progress;
    expect(p).toEqual(newProgress('c01', T0, 3));
    // a log with diagnostic answers replays to the same state as without them
    const real = [att({ mode: 'A', phase: 'learn', result: 2 }), att({ mode: 'A', phase: 'check', result: 2 })];
    const withDiag = [att({ mode: 'B', phase: 'diagnostic', result: 0, constructionId: 'c09' }), ...real];
    expect(replayLog(withDiag)).toEqual(replayLog(real));
    expect(deriveProgress('c01', [...withDiag, att({ mode: 'A', phase: 'diagnostic', result: 3 })])).toEqual(deriveProgress('c01', real));
  });
});

describe('M8: no example twice in a session for check tasks', () => {
  it('each construction has at most one check task per example in a plan (many seeds, 4 stages)', () => {
    const content = indexContent(makeSyntheticPack(24));
    for (const level of [1, 2, 3, 4, 5]) {
      for (let seed = 1; seed <= 25; seed++) {
        let st = emptyLearner();
        for (const id of ['c01', 'c02']) st = introduce(st, id, T0, level);
        const s = planSession({ content, state: st, minutes: 30, now: T0, rnd: mulberry32(seed), sessionId: 's' });
        const seen = new Set<string>();
        for (const t of s.queue.filter((x) => (x.phase === 'check' || x.phase === 'delayed') && x.exampleId)) {
          expect(seen.has(t.exampleId as string), `level ${level} seed ${seed}`).toBe(false);
          seen.add(t.exampleId as string);
        }
      }
    }
  });
});

describe('L1: a recognize check always comes with its meaning screen', () => {
  const content = indexContent(makeSyntheticPack(24));
  it('in short plans too (audit: 87 of 900 sampled plans had a stage-2 check without learn)', () => {
    let bare = 0;
    let checked = 0;
    for (const minutes of [5, 10, 20] as SessionMinutes[]) {
      for (let seed = 1; seed <= 60; seed++) {
        // a learner who has reviews due, so the budget is tight
        let st = emptyLearner();
        for (const id of ['c01', 'c03', 'c05']) st = introduce(st, id, T0 - 9 * DAY_MS, 6);
        for (const id of ['c01', 'c03', 'c05']) st = applyAttempt(st, att({ mode: 'B', phase: 'check', result: 2, constructionId: id, ts: T0 - 9 * DAY_MS })).state;
        const s = planSession({ content, state: st, minutes, now: T0, rnd: mulberry32(seed), sessionId: 's' });
        s.queue.forEach((t, i) => {
          if (t.stage !== 2 || t.phase !== 'check' || t.mode !== 'A' || st.progress[t.constructionId]) return;
          checked++;
          if (!s.queue.slice(0, i).some((x) => x.constructionId === t.constructionId && x.phase === 'learn')) bare++;
        });
      }
    }
    expect(checked).toBeGreaterThan(0);
    expect(bare).toBe(0);
  });
});

describe('H5: stage 6 serves a non-home topic', () => {
  it('homeTopics are the topics of the two answers that passed stage 5', () => {
    let p = newProgress('c01', T0, 4);
    const t = (topic: Topic, result: Result = 2) => att({ mode: 'B', phase: 'check', result, topic, difficulty: 3 });
    p = [t('daily', 0), t('work'), t('work')].reduce((acc, a) => stepProgress(acc, a).progress, p);
    expect(p.level).toBe(5);
    expect(p.homeTopics).toEqual(['work']); // the failed `daily` answer is not a home topic
  });
  it('the planner filters to other topics at stage 6 even when the home topics are much closer to the target difficulty', () => {
    const pack = makeSyntheticPack(24);
    // the audit's construction: examples at the target difficulty are all home topics, the only other topics are far away
    pack.examples = pack.examples.filter((e) => e.constructionIds[0] !== 'c01');
    const mk = (i: number, topic: Topic, difficulty: 1 | 2 | 3 | 4 | 5) => ({
      id: `c01-x${i}`, constructionIds: ['c01'], en: `One ${i}, two ${i}.`, ru: 'x', altEn: [`Alt ${i}.`], blocks: [{ en: `One ${i},`, ru: 'a' }, { en: `two ${i}.`, ru: 'b' }], topic, difficulty,
    });
    pack.examples.push(mk(0, 'daily', 3), mk(1, 'work', 3), mk(2, 'daily', 3), mk(3, 'usLife', 5), mk(4, 'daily', 2));
    const content = indexContent(pack);
    let st = introduce(emptyLearner(), 'c01', T0, 5);
    st = { ...st, progress: { c01: { ...st.progress.c01!, homeTopics: ['daily', 'work'] } } };
    for (let seed = 1; seed <= 20; seed++) {
      const s = planSession({ content, state: st, minutes: 10, now: T0, rnd: mulberry32(seed), sessionId: 's' });
      for (const t of s.queue.filter((x) => x.constructionId === 'c01' && x.exampleId)) expect(content.examples.get(t.exampleId as string)?.topic, `seed ${seed}`).toBe('usLife');
    }
    expect(SETTLED_LEVEL).toBe(5);
  });
});
