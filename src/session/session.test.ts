import { describe, expect, it } from 'vitest';
import { pack } from '../content/data';
import {
  type Attempt, type LearnerState, type Result, applyAttempt, emptyLearner, indexContent, isClean, mulberry32, review as srsReview, stageOf, applyDiagnostic, DAY_MS,
} from '../engine';
import type { StoredSession, TaskResult } from '../storage';
import {
  type Outcome, type ResolvedTask, PLAYABLE_MODES, acceptedOf, buildTiles, currentIsRecorded, currentTask, diffSegments, evaluateBlocks, evaluateSteps, evaluateTyped,
  finishNow, gradeOptions, homeModel, inDays, makePlan, meaningOptions, minutesLeft, moveNext, nextProbe, plural, recordTask, resolveTask, startSession, streakDays, summarize,
  answerChoice, answerTyped, diagnosticAttempt, finishDiagnostic, startRecord, tilesText, toAttempt, unitStatus,
} from '.';

const content = indexContent(pack);
const T0 = new Date(2026, 11, 15, 9, 0, 0).getTime();

/** A learner that finished the diagnostic with every probe right (start levels 5 for the probed constructions). */
function learnerAfterDiagnostic(): LearnerState {
  const plan = makePlan(content, 7);
  let rec = startRecord(7, T0);
  for (const p of plan.probes) {
    const ex = content.examples.get(p.exampleId)!;
    rec = { ...rec, answers: [...rec.answers, p.track === 'produce' ? answerTyped(p, { text: ex.en, accepted: acceptedOf(ex), promptRu: ex.ru, at: T0 }) : answerChoice(p, { correct: true, at: T0 })] };
  }
  return finishDiagnostic(content, plan, rec, emptyLearner(), T0).learner;
}

/** What a perfect learner does with a task (typed answers = the first accepted variant). */
function perfect(rt: ResolvedTask): Outcome {
  const base = { hintsUsed: [], latencyMs: 3000, durationMs: 8000 };
  if (rt.task.mode === 'A' || rt.task.mode === 'E') return evaluateBlocks(rt.example!, [], { ...base, fastMs: 6000, learn: rt.task.phase === 'learn' });
  if (rt.task.mode === 'F' || rt.task.mode === 'G' || rt.task.mode === 'H') return { ...base, result: 2, graded: 'self', selfGrade: 2, errorTags: [], recordingId: 'rec-test', ...(rt.task.mode === 'H' ? { promptRu: rt.topic!.ru } : { promptEn: rt.question?.en ?? rt.example!.en }) };
  if (rt.task.mode === 'D') {
    const steps = rt.transform!.steps.map((s) => ({
      promptRu: s.instructionRu, answerText: s.answers[0]!, accepted: s.answers, result: 2 as Result, graded: 'auto' as const, errorTags: [], autoVerdict: 'match' as const,
    }));
    return evaluateSteps(rt.transform!.base, steps, base);
  }
  return evaluateTyped({ text: rt.example!.en, accepted: acceptedOf(rt.example!), ...base, fastMs: 20000, promptRu: rt.example!.ru, promptEn: rt.example!.en }).outcome!;
}

describe('answer record', () => {
  const ex = pack.examples.find((e) => e.altEn.length >= 2)!;
  const accepted = acceptedOf(ex);
  const task = { id: 't', kind: 'new', section: 'production', constructionId: ex.constructionIds[0]!, track: 'produce', mode: 'B', phase: 'check', stage: 5, difficulty: ex.difficulty, estSeconds: 40, reason: '', exampleId: ex.id } as const;
  const rt: ResolvedTask = { task, construction: content.byId.get(task.constructionId)!, example: ex };
  const base = { accepted, hintsUsed: [], latencyMs: 4000, durationMs: 9000, fastMs: 20000, promptRu: ex.ru, promptEn: ex.en };

  it('a match is graded by the engine and keeps the text exactly as typed', () => {
    const typed = `  ${ex.en.toUpperCase()}  `;
    const e = evaluateTyped({ ...base, text: typed });
    expect(e.check.kind).toBe('match');
    expect(e.outcome).toMatchObject({ result: 3, graded: 'auto', autoVerdict: 'match', answerText: typed, acceptedSnapshot: accepted });
  });
  it('a hint caps the result at 2', () => {
    const e = evaluateTyped({ ...base, text: ex.en, hintsUsed: [{ kind: 'construction', text: 'x' }] });
    expect(e.outcome?.result).toBe(2);
  });
  it('no match waits for the self grade, then keeps both the verdict and the grade', () => {
    const e = evaluateTyped({ ...base, text: 'completely wrong words' });
    expect(e.check.kind).toBe('review');
    expect(e.outcome).toBeNull();
    const g = evaluateTyped({ ...base, text: 'completely wrong words', selfGrade: 1, errorTags: ['vocab'] });
    expect(g.outcome).toMatchObject({ result: 1, graded: 'self', selfGrade: 1, autoVerdict: 'no-match', errorTags: ['vocab'], answerText: 'completely wrong words' });
  });
  it('self grade buttons map to engine results 0, 1, 1, 2 and keep the button index; never 3 (H2)', () => {
    const run = (selfGrade: 0 | 1 | 2 | 3) => evaluateTyped({ ...base, text: 'nope nope', selfGrade, errorTags: ['vocab'] }).outcome!;
    expect([0, 1, 2, 3].map((g) => run(g as 0).result)).toEqual([0, 1, 1, 2]);
    expect([0, 1, 2, 3].map((g) => run(g as 0).selfGrade)).toEqual([0, 1, 2, 3]);
    expect([0, 1, 2, 3].every((g) => run(g as 0).graded === 'self')).toBe(true);
    // "Почти" is not a clean pass
    expect(isClean({ result: run(2).result, hints: 0 })).toBe(false);
    expect(isClean({ result: run(3).result, hints: 0 })).toBe(true);
  });
  it('error tags are kept for every grade below Верно, dropped for Верно (H2)', () => {
    const tags = (selfGrade: 0 | 1 | 2 | 3) => evaluateTyped({ ...base, text: 'nope', selfGrade, errorTags: ['vocab'] }).outcome?.errorTags;
    expect([tags(0), tags(1), tags(2), tags(3)]).toEqual([['vocab'], ['vocab'], ['vocab'], []]);
  });
  it('"Не знаю" with the right answer typed in the box is result 0, graded self, text verbatim (H6)', () => {
    const e = evaluateTyped({ ...base, text: `  ${ex.en}  `, gaveUp: true });
    expect(e.check.kind).toBe('match'); // what the checker would have said
    expect(e.outcome).toMatchObject({ result: 0, graded: 'self', selfGrade: 0, autoVerdict: 'no-match', answerText: `  ${ex.en}  `.slice(0, 1000) });
    expect(evaluateTyped({ ...base, text: '', gaveUp: true }).outcome).toMatchObject({ result: 0, graded: 'self', answerText: '' });
    // without the flag the same text is a clean automatic pass
    expect(evaluateTyped({ ...base, text: ex.en }).outcome).toMatchObject({ graded: 'auto', autoVerdict: 'match' });
  });
  it('toAttempt fills the whole contract', () => {
    const o = evaluateTyped({ ...base, text: 'nope', hintsUsed: [{ kind: 'construction', text: 'p' }], selfGrade: 0, errorTags: ['tense', 'bogus'] }).outcome!;
    const a = toAttempt(rt, o, { sessionId: 's1', counter: 3, ts: T0, attemptNo: 2 });
    expect(a).toMatchObject({
      id: `a-${T0}-s1-3`, sessionId: 's1', mode: 'B', track: 'produce', phase: 'check', hints: 1, result: 0, graded: 'self', selfGrade: 0, attemptNo: 2, exampleId: ex.id, topic: ex.topic,
      promptRu: ex.ru, promptEn: ex.en, answerText: 'nope', acceptedSnapshot: accepted, autoVerdict: 'no-match', hintsUsed: [{ kind: 'construction', text: 'p' }],
    });
    expect(a.errorTags).toEqual(['tense']); // only tags of the fixed list
  });
  it('listening (E) saves plays and whether the text was shown; shown text is a hint (M10)', () => {
    const task = { ...rt.task, mode: 'E' as const, track: 'listen' as const, phase: 'check' as const };
    const e = evaluateBlocks(ex, [], { hintsUsed: [{ kind: 'text-shown', text: 'shown before the first play' }], latencyMs: 1000, durationMs: 4000, fastMs: 6000 });
    const a = toAttempt({ ...rt, task }, { ...e, plays: 2, textShown: true }, { sessionId: 's1', counter: 0, ts: T0, attemptNo: 1 });
    expect(a).toMatchObject({ mode: 'E', plays: 2, textShown: true, hints: 1, hintsUsed: [{ kind: 'text-shown' }] });
    expect(a.result).toBeLessThanOrEqual(2); // a hinted answer is never "easy"
    expect(toAttempt({ ...rt, task }, e, { sessionId: 's1', counter: 1, ts: T0, attemptNo: 2 }).plays).toBeUndefined();
  });

  it('blocks (A, E): tapped blocks are saved as text; the learn confirmation counts as understood', () => {
    const o = evaluateBlocks(ex, [0, 0, 99], { hintsUsed: [], latencyMs: 1000, durationMs: 2000, fastMs: 6000 });
    expect(o.unclearBlocks).toEqual([ex.blocks[0]!.en]);
    expect(o.promptRu).toBe(ex.ru);
    expect(evaluateBlocks(ex, [0, 1], { hintsUsed: [], latencyMs: 1, durationMs: 1, fastMs: 1, learn: true }).result).toBe(2);
    expect(evaluateBlocks(ex, [], { hintsUsed: [], latencyMs: 1000, durationMs: 2000, fastMs: 6000 }).result).toBe(3);
  });
  it('transformation: the attempt is as good as its weakest step and keeps every step answer', () => {
    const steps = [
      { promptRu: 'a', answerText: 'x1', accepted: ['x1'], result: 3 as Result, graded: 'auto' as const, errorTags: [], autoVerdict: 'match' as const },
      { promptRu: 'b', answerText: 'wrong', accepted: ['y2'], result: 1 as Result, graded: 'self' as const, selfGrade: 1 as Result, errorTags: ['word-order'], autoVerdict: 'no-match' as const },
    ];
    const o = evaluateSteps('base sentence', steps, { hintsUsed: [], latencyMs: 1, durationMs: 2 });
    expect(o).toMatchObject({ result: 1, graded: 'self', autoVerdict: 'no-match', answerText: 'x1 | wrong', errorTags: ['word-order'], selfGrade: 1 });
    expect(o.steps).toHaveLength(2);
    expect(o.steps![1]).toMatchObject({ promptRu: 'b', answerText: 'wrong', acceptedSnapshot: ['y2'], autoVerdict: 'no-match' });
  });
  it('grade buttons show the next review the SRS would give', () => {
    const g = gradeOptions(undefined, task, 0, T0);
    expect(g.map((x) => x.label)).toEqual(['Неверно', 'С ошибкой', 'Почти', 'Верно']);
    expect(g.map((x) => x.grade)).toEqual([0, 1, 2, 3]);
    expect(g.every((x) => x.next === 'завтра')).toBe(true);
  });
  it('the hint under each button is the interval of the result that button really gives (H2)', () => {
    const skill = { constructionId: task.constructionId, track: task.track, intervalIdx: 2, due: T0, streak: 2, lapses: 0, last: T0 - 7 * 86_400_000, reps: 4, easy: 0 };
    const g = gradeOptions(skill, task, 0, T0);
    const real = (result: Result) => inDays(srsReview(skill, { constructionId: task.constructionId, track: task.track, result, hints: 0, ts: T0 }).state.due, T0);
    expect(g.map((x) => x.next)).toEqual([real(0), real(1), real(1), real(2)]);
    expect(g[1]!.next).toBe(g[2]!.next); // С ошибкой and Почти are the same hold
    expect(g[3]!.next).not.toBe(g[2]!.next); // Верно moves the review out
  });
});

describe('trainer helpers', () => {
  const ex = pack.examples.find((e) => e.en.split(' ').length >= 5)!;
  it('word tiles hold every word, never in the right order, same order for the same seed', () => {
    const t = buildTiles(ex, 'task-1');
    expect(buildTiles(ex, 'task-1')).toEqual(t);
    const words = ex.en.split(/\s+/).length;
    expect(t.length).toBeGreaterThanOrEqual(words);
    expect(t.map((x) => x.id).slice(0, words)).not.toEqual(Array.from({ length: words }, (_, i) => i));
    const right = t.filter((x) => x.id < words).sort((a, b) => a.id - b.id).map((x) => x.id);
    expect(evaluateTyped({ text: tilesText(t, right), accepted: acceptedOf(ex), hintsUsed: [], latencyMs: 1, durationMs: 1, fastMs: 1 }).check.kind).toBe('match');
  });
  it('diff is shown on the learner words', () => {
    expect(diffSegments('I used to running every morning.', 'I used to run every morning.')).toEqual([
      { kind: 'same', text: 'I' }, { kind: 'same', text: 'used' }, { kind: 'same', text: 'to' }, { kind: 'del', text: 'running' }, { kind: 'ins', text: 'run' },
      { kind: 'same', text: 'every' }, { kind: 'same', text: 'morning.' },
    ]);
  });
  it('meaning options: the right one plus two others, seeded', () => {
    const o = meaningOptions(content, ex, 'p1');
    expect(o).toHaveLength(3);
    expect(o.filter((x) => x.correct)).toHaveLength(1);
    expect(o.find((x) => x.correct)!.text).toBe(ex.ru);
    expect(meaningOptions(content, ex, 'p1')).toEqual(o);
  });
  it('Russian formatting', () => {
    expect(plural(1, 'день', 'дня', 'дней')).toBe('день');
    expect(plural(3, 'день', 'дня', 'дней')).toBe('дня');
    expect(plural(11, 'день', 'дня', 'дней')).toBe('дней');
    expect(inDays(T0 + DAY_MS, T0)).toBe('завтра');
    expect(inDays(T0 + 3 * DAY_MS, T0)).toBe('через 3 дня');
    expect(inDays(T0, T0)).toBe('сегодня');
  });
});

describe('session runner', () => {
  const learner = learnerAfterDiagnostic();

  it('plans only playable modes and keeps the planner order', () => {
    const s = startSession({ content, learner, minutes: 10, now: T0, rnd: mulberry32(1) });
    expect(s.queue.length).toBeGreaterThan(3);
    expect(s.queue.every((t) => PLAYABLE_MODES.includes(t.mode))).toBe(true);
    expect(s.status).toBe('active');
    expect(currentTask(s)).toBe(s.queue[0]);
  });

  it('a device with no English voice gets no listening task E (M10)', () => {
    // A learner who is at stage 3 (listening) with one construction: that is the only place a listening task comes from.
    const first = [...learner.skills ? Object.keys(learner.progress) : []][0]!;
    const atListening: LearnerState = { ...learner, progress: { ...learner.progress, [first]: { ...learner.progress[first]!, level: 2, startLevel: 1 } } };
    const plan = (rnd: () => number, caps?: { listening: boolean }) => startSession({ content, learner: atListening, minutes: 60, now: T0, rnd, caps });
    const seed = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].find((n) => plan(mulberry32(n)).queue.some((t) => t.mode === 'E'));
    expect(seed, 'some seed plans a listening task').toBeDefined();
    const withE = plan(mulberry32(seed!));
    const noE = plan(mulberry32(seed!), { listening: false });
    expect(noE.queue.some((t) => t.mode === 'E')).toBe(false);
    expect(noE.queue.length).toBe(withE.queue.filter((t) => t.mode !== 'E').length);
    expect(plan(mulberry32(seed!), { listening: true }).queue).toEqual(withE.queue);
  });

  it('a whole session: every task becomes a full attempt, the learner state advances, the wrap-up is added once, it finishes', () => {
    let state = learner;
    let s = startSession({ content, learner: state, minutes: 5, now: T0, rnd: mulberry32(3) });
    const attempts: Attempt[] = [];
    let now = T0;
    const seenIds = new Set<string>();
    let guard = 0;
    while (s.status === 'active' && guard++ < 200) {
      const task = currentTask(s)!;
      const rt = resolveTask(content, task)!;
      expect(rt, `task ${task.id} resolves`).not.toBeNull();
      now += 20_000;
      const a = toAttempt(rt, perfect(rt), { sessionId: s.id, counter: s.attemptCounter, ts: now, attemptNo: 1 });
      expect(seenIds.has(a.id!)).toBe(false);
      seenIds.add(a.id!);
      expect(a.promptRu || a.promptEn).toBeTruthy();
      expect(a.hints).toBe(a.hintsUsed!.length);
      attempts.push(a);
      const res = applyAttempt(state, a);
      const r: TaskResult = { taskId: task.id, attemptId: a.id!, result: a.result, hints: a.hints, levelFrom: state.progress[a.constructionId]?.level ?? 0, levelTo: res.state.progress[a.constructionId]!.level, at: now };
      state = res.state;
      s = recordTask(s, r);
      expect(currentIsRecorded(s)).toBe(true); // closed on the review: must not be asked again
      s = JSON.parse(JSON.stringify(s)) as StoredSession; // saved and loaded after every task
      s = moveNext({ session: s, now, content, learner: state, attempts, rnd: mulberry32(now) });
    }
    expect(s.status).toBe('done');
    expect(s.endedAt).toBe(now);
    expect(s.cursor).toBe(s.queue.length);
    expect(s.results.length).toBe(attempts.length);
    expect(s.wrapupAdded).toBe(true);
    // the typed answers of B / C / D are in the log exactly
    for (const a of attempts.filter((x) => ['B', 'C'].includes(x.mode))) { expect(a.answerText).toBe(content.examples.get(a.exampleId!)!.en); expect(a.autoVerdict).toBe('match'); }
    for (const a of attempts.filter((x) => x.mode === 'D')) { expect(a.steps!.length).toBeGreaterThan(1); expect(a.itemId).toBeTruthy(); }

    const sum = summarize(s, attempts, content, state, now);
    expect(sum.tasks).toBe(attempts.length);
    expect(sum.clean).toBe(attempts.filter((a) => a.result >= 2 && a.hints === 0).length);
    expect(sum.byMode.reduce((n, m) => n + m.n, 0)).toBe(attempts.length);
    for (const m of sum.moves) expect(m.to).toBeGreaterThan(m.from);
  });

  it('finishing early keeps what was done', () => {
    const s = startSession({ content, learner, minutes: 5, now: T0, rnd: mulberry32(1) });
    expect(finishNow(s, T0 + 1000)).toMatchObject({ status: 'done', endedAt: T0 + 1000 });
    expect(finishNow(finishNow(s, 1), 2).endedAt).toBe(1);
  });

  it('a new learner gets "meaning" tasks first and the learn confirmation moves the ladder', () => {
    let state = emptyLearner();
    const s = startSession({ content, learner: state, minutes: 5, now: T0, rnd: mulberry32(1) });
    const t = s.queue[0]!;
    expect(t.mode).toBe('A');
    expect(t.phase).toBe('learn');
    const rt = resolveTask(content, t)!;
    const a = toAttempt(rt, perfect(rt), { sessionId: s.id, counter: 0, ts: T0, attemptNo: 1 });
    state = applyAttempt(state, a).state;
    expect(stageOf(state.progress[t.constructionId]!)).toBe(2);
  });
});

describe('home model', () => {
  const learner = learnerAfterDiagnostic();
  const diag = { at: T0, seed: 1, skipped: false, answers: [], startLevels: {}, units: [], recordingIds: [] };
  const mk = (o: Partial<Parameters<typeof homeModel>[0]> = {}) => homeModel({ content, learner, attempts: [], sessions: [], diagnostic: diag, minutes: 20, defaultMinutes: 20, now: T0, ...o });
  const session = (o: Partial<StoredSession>): StoredSession => ({ id: 's', plannedMinutes: 20, createdAt: T0, queue: [], cursor: 0, wrapupSeconds: 0, status: 'done', startedAt: T0, endedAt: T0 + 20 * 60000, results: [{ taskId: 'x', result: 2, at: T0 }], wrapupAdded: true, attemptCounter: 1, ...o });

  it('states: first run, plan, resume, done, unlimited', () => {
    expect(mk({ diagnostic: undefined }).state).toBe('first');
    expect(mk({ diagnostic: { ...diag, partial: true } }).state).toBe('first');
    expect(mk({ diagnostic: { ...diag, skipped: true } }).state).toBe('plan');
    expect(mk().state).toBe('plan');
    const q = startSession({ content, learner, minutes: 10, now: T0, rnd: mulberry32(1) });
    expect(mk({ sessions: [{ ...q, cursor: 2 }] }).state).toBe('resume');
    expect(mk({ sessions: [{ ...q, cursor: 2 }] }).resume).toMatchObject({ done: 2, total: q.queue.length });
    expect(mk({ sessions: [session({})] }).state).toBe('done');
    expect(mk({ sessions: [session({ plannedMinutes: 5 })] }).state).toBe('plan');
    expect(mk({ minutes: 'unlimited' }).state).toBe('unlimited');
  });

  it('plan rows: shares scaled to the picked minutes; voice rows have minutes (stage 8)', () => {
    const m = mk({ minutes: 30 });
    expect(m.plan.find((r) => r.section === 'review')!.minutes).toBe('4 мин');
    expect(m.plan.find((r) => r.section === 'new')!.minutes).toBe('5 мин');
    expect(m.plan.find((r) => r.section === 'shadowing')!.soon).toBe(false);
    expect(m.plan.find((r) => r.section === 'shadowing')!.minutes).toBe('4 мин');
    expect(mk({ minutes: 'unlimited' }).plan[0]!.minutes).toBe('');
  });

  it('streak counts consecutive days back from today or yesterday', () => {
    const at = (d: number) => ({ ts: T0 - d * DAY_MS }) as Attempt;
    expect(streakDays([], T0)).toBe(0);
    expect(streakDays([at(0), at(1), at(2), at(4)], T0)).toBe(3);
    expect(streakDays([at(1), at(2)], T0)).toBe(2);
    expect(streakDays([at(2)], T0)).toBe(0);
  });

  it('due count and weak spots come from the learner state', () => {
    let l = learner;
    for (let i = 0; i < 4; i++) l = applyAttempt(l, { ts: T0 - 10 * DAY_MS + i, sessionId: 's', constructionId: 'used-to', mode: 'B', track: 'produce', phase: 'check', hints: 0, result: 0, graded: 'self', errorTags: ['verb-form'], latencyMs: 1, durationMs: 1, difficulty: 1, attemptNo: i }).state;
    const m = mk({ learner: l });
    expect(m.dueCount).toBeGreaterThan(0);
    expect(m.weak.map((w) => w.constructionId)).toContain('used-to');
  });
});

describe('diagnostic flow', () => {
  const plan = makePlan(content, 11);
  it('asks read, then listen, then produce; skips what a failed part makes pointless', () => {
    expect(plan.probes.length).toBe(36);
    const first = nextProbe(plan, [])!;
    expect(first.part).toBe('read');
    expect(first.total).toBe(12);
    // every read probe wrong: listen and produce are skipped, two failed units in a row stop further reading
    let answers = [] as ReturnType<typeof answerChoice>[];
    for (let i = 0; i < 40; i++) {
      const n = nextProbe(plan, answers);
      if (!n) break;
      answers = [...answers, answerChoice(n.probe, { correct: false, at: T0 })];
    }
    expect(answers.length).toBeLessThan(10);
    expect(answers.every((a) => a.result === 0)).toBe(true);
    expect(minutesLeft(plan, [])).toBeGreaterThan(5);
  });
  it('all right: start levels for the probed constructions, unprobed ones of the unit capped at "read"', () => {
    const l = learnerAfterDiagnostic();
    const levels = Object.values(l.progress).map((p) => p.level);
    expect(Math.max(...levels)).toBe(5);
    expect(Math.min(...levels)).toBeGreaterThan(0);
    expect(unitStatus(5)).toBe('known');
    expect(unitStatus(2)).toBe('partly');
    expect(unitStatus(0)).toBe('new');
  });
  it('a typed probe answer is also an attempt with phase diagnostic, with the text as typed; choices and «Не знаю» are not (M9)', () => {
    const p = plan.probes.find((x) => x.track === 'produce')!;
    const ex = content.examples.get(p.exampleId)!;
    const typed = answerTyped(p, { text: '  i used TO go  ', accepted: acceptedOf(ex), promptRu: ex.ru, at: T0 });
    const a = diagnosticAttempt(p, typed, { example: ex, counter: 4, attemptNo: 1 })!;
    expect(a).toMatchObject({
      id: `a-${T0}-diagnostic-4`, ts: T0, sessionId: 'diagnostic', constructionId: p.constructionId, exampleId: ex.id, mode: 'B', track: 'produce', phase: 'diagnostic',
      answerText: '  i used TO go  ', promptRu: ex.ru, promptEn: ex.en, hints: 0, graded: 'auto', acceptedSnapshot: acceptedOf(ex).slice(0, 20),
    });
    expect(a.autoVerdict).toBe(typed.correct ? 'match' : 'no-match');
    expect(diagnosticAttempt(p, answerTyped(p, { text: '', accepted: acceptedOf(ex), promptRu: ex.ru, at: T0, skipped: true }), { example: ex, counter: 5, attemptNo: 1 })).toBeNull();
    const read = plan.probes.find((x) => x.track === 'read')!;
    expect(diagnosticAttempt(read, answerChoice(read, { correct: true, at: T0, text: 'x' }), { example: content.examples.get(read.exampleId)!, counter: 0, attemptNo: 1 })).toBeNull();
  });
  it('typed answers are kept as typed; «Не знаю» is a skipped 0', () => {
    const p = plan.probes.find((x) => x.track === 'produce')!;
    const ex = content.examples.get(p.exampleId)!;
    expect(answerTyped(p, { text: ex.en.toUpperCase(), accepted: acceptedOf(ex), promptRu: ex.ru, at: T0 })).toMatchObject({ result: 2, correct: true, answerText: ex.en.toUpperCase(), promptRu: ex.ru });
    expect(answerTyped(p, { text: '', accepted: acceptedOf(ex), promptRu: ex.ru, at: T0, skipped: true })).toMatchObject({ result: 0, skipped: true });
  });
  it('applyDiagnostic is what the record saves', () => {
    expect(Object.keys(applyDiagnostic(emptyLearner(), { 'used-to': 3 }, T0).progress)).toEqual(['used-to']);
  });
});
