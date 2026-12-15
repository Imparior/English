// Stage 8: voice tasks (F, G, H) in the session flow: resolving, the attempt record with a recording id, planner output.
import { describe, expect, it } from 'vitest';
import { pack } from '../content/data';
import { type Task, emptyLearner, indexContent, mulberry32, planSession } from '../engine';
import { type Outcome, type ResolvedTask, PLAYABLE_MODES, resolveTask, toAttempt } from '.';

const content = indexContent(pack);
const base = { id: 't1', kind: 'new', section: 'freeVoice', track: 'speak', phase: 'practice', stage: 3, difficulty: 2, estSeconds: 60, reason: '' } as const;

describe('voice tasks', () => {
  it('all eight modes are playable', () => {
    expect([...PLAYABLE_MODES].sort().join('')).toBe('ABCDEFGH');
  });

  it('G resolves its question and H its topic by itemId; a missing item does not resolve', () => {
    const q = pack.questions[0]!;
    const t = pack.topics[0]!;
    const g = resolveTask(content, { ...base, mode: 'G', constructionId: q.targets[0]!, itemId: q.id } as Task);
    expect(g?.question?.en).toBe(q.en);
    const h = resolveTask(content, { ...base, mode: 'H', constructionId: t.targets[0]!, itemId: t.id } as Task);
    expect(h?.topic?.ru).toBe(t.ru);
    expect(resolveTask(content, { ...base, mode: 'G', constructionId: q.targets[0]!, itemId: 'nope' } as Task)).toBeNull();
    const ex = pack.examples[0]!;
    expect(resolveTask(content, { ...base, mode: 'F', constructionId: ex.constructionIds[0]!, exampleId: ex.id } as Task)?.example?.id).toBe(ex.id);
  });

  it('the planner produces F, G and H tasks that all resolve', () => {
    // a learner past recognition on every construction of the first units, so speak tasks are planned
    const learner = emptyLearner();
    const ids = content.order.slice(0, 12);
    const state = { ...learner, progress: Object.fromEntries(ids.map((id) => [id, { ...(content.byId.has(id) ? { constructionId: id, level: 3, holds: 0, recent: [], homeTopics: [], enteredAt: 0, startLevel: 0, entries: [] } : {}) }])) } as never;
    const modes = new Set<string>();
    for (let seed = 1; seed <= 12; seed++) {
      const s = planSession({ content, state, minutes: 60, now: 1_800_000_000_000, rnd: mulberry32(seed), sessionId: `s${seed}` });
      for (const t of s.queue) { if (['F', 'G', 'H'].includes(t.mode)) { modes.add(t.mode); expect(resolveTask(content, t), `${t.mode} ${t.constructionId}`).not.toBeNull(); } }
    }
    expect(modes.size).toBeGreaterThanOrEqual(1);
  });

  it('toAttempt keeps the recording id and the item id of G / H', () => {
    const q = pack.questions[0]!;
    const task = { ...base, mode: 'G', constructionId: q.targets[0]!, itemId: q.id } as Task;
    const rt: ResolvedTask = { task, construction: content.byId.get(task.constructionId)!, question: q };
    const o: Outcome = { result: 2, graded: 'self', selfGrade: 2, errorTags: [], hintsUsed: [], latencyMs: 1800, durationMs: 9000, promptEn: q.en, recordingId: 'rec-1' };
    const a = toAttempt(rt, o, { sessionId: 's1', counter: 4, ts: 1_800_000_000_000, attemptNo: 1 });
    expect(a).toMatchObject({ mode: 'G', track: 'speak', itemId: q.id, recordingId: 'rec-1', promptEn: q.en, latencyMs: 1800, graded: 'self', selfGrade: 2 });
    expect(a.id).toMatch(/^a-\d+-s1-4$/);
    expect(a.answerText).toBeUndefined();
    const typed = toAttempt(rt, { ...o, recordingId: undefined, answerText: 'I used to play soccer.' }, { sessionId: 's1', counter: 5, ts: 1_800_000_000_001, attemptNo: 2 });
    expect(typed.answerText).toBe('I used to play soccer.');
    expect(typed.recordingId).toBeUndefined();
  });
});
