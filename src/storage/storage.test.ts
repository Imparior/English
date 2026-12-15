import { describe, expect, it } from 'vitest';
import { type Attempt, type LearnerState, applyAttempt, emptyLearner, makeAttemptId } from '../engine';
import { type Migration, MIGRATIONS, SCHEMA_VERSION } from './backend';
import { memoryBackend } from './memory';
import { createRepos } from './repos';
import { DEFAULT_SETTINGS, type StoredSession } from './types';

const T0 = 1_800_000_000_000;
const attempt = (n: number, o: Partial<Attempt> = {}): Attempt => ({
  id: makeAttemptId(T0 + n, 's1', n), ts: T0 + n, sessionId: 's1', constructionId: 'used-to', exampleId: 'used-to.01', mode: 'B', track: 'produce', phase: 'check',
  hints: 0, result: 2, graded: 'auto', errorTags: [], latencyMs: 4000, durationMs: 9000, difficulty: 2, attemptNo: n + 1, topic: 'daily',
  promptRu: 'Раньше я бегал каждое утро.', promptEn: 'I used to run every morning.', answerText: 'I used to run every morning!', acceptedSnapshot: ['I used to run every morning.'],
  autoVerdict: 'match', hintsUsed: [], ...o,
});
const session = (o: Partial<StoredSession> = {}): StoredSession => ({
  id: 's1', plannedMinutes: 5, createdAt: T0, queue: [], cursor: 0, wrapupSeconds: 0, status: 'active', startedAt: T0, results: [], wrapupAdded: false, attemptCounter: 0, ...o,
});

describe('schema and migrations', () => {
  it('a fresh database gets every store at the latest version', async () => {
    const db = memoryBackend();
    expect(db.version).toBe(SCHEMA_VERSION);
    expect(Object.keys(db.snapshot().keyPaths).sort()).toEqual(['attempts', 'meta', 'progress', 'recordings', 'seen', 'sessions', 'skills']);
  });

  it('v1 (recordings only) upgrades to v2 and keeps its recordings', async () => {
    const v1 = memoryBackend(undefined, MIGRATIONS.filter((m) => m.to === 1));
    expect(v1.version).toBe(1);
    await v1.tx(['recordings'], 'rw', (t) => t.put('recordings', { id: 'r1', ts: 1, durationMs: 1200, mime: 'audio/webm', size: 3, label: 'old' }));
    const db = memoryBackend(v1.snapshot());
    expect(db.version).toBe(2);
    const rows = await db.tx(['recordings'], 'r', (t) => t.getAll<{ id: string; label: string }>('recordings'));
    expect(rows.map((r) => r.label)).toEqual(['old']);
    const repos = createRepos(db);
    await repos.attempts.add(attempt(0));
    expect(await repos.attempts.count()).toBe(1);
  });

  it('a later data migration rewrites existing rows exactly once', async () => {
    const db2 = memoryBackend();
    const repos2 = createRepos(db2);
    await repos2.attempts.add(attempt(0));
    const v3: Migration = { to: 3, name: 'test: tag rows', up: (c) => c.mapAll('attempts', (a) => ({ ...a, errorTags: [...a.errorTags, 'migrated'] })) };
    const up = memoryBackend(db2.snapshot(), [...MIGRATIONS, v3]);
    expect(up.version).toBe(3);
    expect((await createRepos(up).attempts.all())[0]?.errorTags).toEqual(['migrated']);
    const again = memoryBackend(up.snapshot(), [...MIGRATIONS, v3]);
    expect((await createRepos(again).attempts.all())[0]?.errorTags).toEqual(['migrated']);
  });
});

describe('attempt log', () => {
  it('stores every field of the answer record and never caps the log', async () => {
    const repos = createRepos(memoryBackend());
    const full = attempt(1, {
      steps: [{ promptRu: 'Сделай вопрос', answerText: 'Has she lived there?', acceptedSnapshot: ['Has she lived there?'], autoVerdict: 'match' }],
      selfGrade: 1, hintsUsed: [{ kind: 'construction', text: 'used to + V' }], hints: 1, graded: 'self', autoVerdict: 'no-match', errorTags: ['verb-form'],
    });
    await repos.attempts.add(full);
    for (let i = 2; i < 1200; i++) await repos.attempts.add(attempt(i));
    const all = await repos.attempts.all();
    expect(all).toHaveLength(1199);
    expect(all[0]).toEqual(full);
    expect(all[0]?.answerText).toBe('I used to run every morning!');
  });
});

describe('learner state, session and commit', () => {
  const learnerAfter = (a: Attempt): LearnerState => applyAttempt(emptyLearner(), a).state;

  it('round-trips the learner state', async () => {
    const repos = createRepos(memoryBackend());
    const next = learnerAfter(attempt(1));
    await repos.learner.save(emptyLearner(), next);
    expect(await repos.learner.load()).toEqual(next);
  });

  it('commitTask writes attempt, learner and session in one step; a failure writes nothing', async () => {
    const backend = memoryBackend();
    const repos = createRepos(backend);
    const a = attempt(1);
    const next = learnerAfter(a);
    await repos.commitTask({ attempt: a, prev: emptyLearner(), next, session: session({ cursor: 1, attemptCounter: 1 }) });
    expect((await repos.sessions.get('s1'))?.cursor).toBe(1);
    expect(await repos.attempts.count()).toBe(1);
    expect(await repos.learner.load()).toEqual(next);
    // the session row cannot be saved without a key: the whole commit rolls back
    await expect(repos.commitTask({ attempt: attempt(2), prev: next, next, session: { ...session(), id: undefined as unknown as string } })).rejects.toBeDefined();
    expect(await repos.attempts.count()).toBe(1);
  });

  it('finds the unfinished session', async () => {
    const repos = createRepos(memoryBackend());
    await repos.sessions.put(session({ id: 'a', status: 'done', startedAt: T0 }));
    await repos.sessions.put(session({ id: 'b', status: 'active', startedAt: T0 + 1000 }));
    expect((await repos.sessions.active())?.id).toBe('b');
    expect((await repos.sessions.all()).map((s) => s.id)).toEqual(['b', 'a']);
  });
});

describe('settings and diagnostic', () => {
  it('settings default, patch, persist', async () => {
    const repos = createRepos(memoryBackend());
    expect(await repos.settings.get()).toEqual(DEFAULT_SETTINGS);
    await repos.settings.patch({ theme: 'dark' });
    await repos.settings.patch({ defaultMinutes: 'unlimited' });
    expect(await repos.settings.get()).toEqual({ ...DEFAULT_SETTINGS, theme: 'dark', defaultMinutes: 'unlimited' });
  });

  it('diagnostic result is saved together with the start levels', async () => {
    const repos = createRepos(memoryBackend());
    expect(await repos.diagnostic.get()).toBeUndefined();
    const next = applyAttempt(emptyLearner(), attempt(1)).state;
    const rec = { at: T0, seed: 7, skipped: false, answers: [{ probeId: 'dx-1-read', result: 2 as const, hints: 0, at: T0, answerText: 'Я бы лучше остался дома.', correct: true }], startLevels: { 'used-to': 2 }, units: [], recordingIds: [] };
    await repos.diagnostic.save(rec, emptyLearner(), next);
    expect(await repos.diagnostic.get()).toEqual(rec);
    expect(Object.keys((await repos.learner.load()).progress)).toEqual(['used-to']);
  });
});

describe('commitReview (M4)', () => {
  it('writes the changed attempts and the learner delta in one transaction: a failure leaves both untouched', async () => {
    const mem = memoryBackend();
    const repos = createRepos(mem);
    const a = attempt(0);
    await repos.attempts.add(a);
    const prev = emptyLearner();
    const next: LearnerState = { ...applyAttempt(prev, a).state };
    await repos.commitReview({ changed: [{ ...a, result: 0, graded: 'ai' }], prev, next });
    expect((await repos.attempts.all())[0]?.result).toBe(0);
    expect(Object.keys((await repos.learner.load()).progress)).toEqual(['used-to']);

    // the progress write fails -> the attempt write is rolled back with it
    const failing = { ...mem, tx: (stores: never, mode: never, fn: never) => mem.tx(stores, mode, async (t) => (fn as (t: unknown) => Promise<unknown>)({ ...t, put: (s: string, v: unknown) => (s === 'progress' ? Promise.reject(new Error('quota')) : t.put(s as never, v)) })) };
    const bad = createRepos(failing as never);
    await expect(bad.commitReview({ changed: [{ ...a, result: 2 }], prev: next, next: { ...next, progress: { 'used-to': { ...next.progress['used-to']!, level: 7 } } } })).rejects.toThrow('quota');
    expect((await repos.attempts.all())[0]?.result).toBe(0);
  });
});
