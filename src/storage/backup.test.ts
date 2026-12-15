import { describe, expect, it } from 'vitest';
import { type Attempt, makeAttemptId } from '../engine';
import { SCHEMA_VERSION } from './backend';
import { applyImport, backupFileName, buildBackup, cleanJson, lastBackupAt, markBackup, parseBackup, previewImport, readStores, serializeBackup } from './backup';
import { memoryBackend } from './memory';
import { createRepos } from './repos';
import type { StoredSession } from './types';

const T0 = 1_800_000_000_000;
const LONG = 'I used to run every morning, and I really enjoyed it. '.repeat(15).trim();
const attempt = (n: number, o: Partial<Attempt> = {}): Attempt => ({
  id: makeAttemptId(T0 + n, 's1', n), ts: T0 + n, sessionId: 's1', constructionId: 'used-to', exampleId: 'used-to.01', mode: 'B', track: 'produce', phase: 'check',
  hints: 0, result: 2, graded: 'auto', errorTags: [], latencyMs: 4000, durationMs: 9000, difficulty: 2, attemptNo: n + 1, topic: 'daily',
  promptRu: 'Раньше я бегал каждое утро.', promptEn: 'I used to run every morning.', answerText: `  ${LONG}  Ёё "кавычки" \n`, acceptedSnapshot: ['I used to run every morning.'],
  autoVerdict: 'match', hintsUsed: [{ kind: 'first-word', text: 'I' }], ...o,
});
const session = (o: Partial<StoredSession> = {}): StoredSession => ({
  id: 's1', plannedMinutes: 5, createdAt: T0, queue: [], cursor: 0, wrapupSeconds: 0, status: 'done', startedAt: T0, endedAt: T0 + 60_000, results: [], wrapupAdded: true, attemptCounter: 2, ...o,
});

async function seeded() {
  const db = memoryBackend();
  const repos = createRepos(db);
  await repos.attempts.putMany([attempt(0), attempt(1, { result: 0, graded: 'self', answerText: 'I am used for run', errorTags: ['verb-form'], selfGrade: 1 })]);
  await repos.sessions.put(session());
  await repos.settings.patch({ theme: 'dark', ttsRate: 0.75, defaultMinutes: 10 });
  const next = { skills: { 'used-to|produce': { constructionId: 'used-to', track: 'produce' as const, intervalIdx: 1, due: T0 + 3 * 86_400_000, streak: 2, lapses: 0, last: T0 + 1, reps: 2, easy: 0 } },
    progress: { 'used-to': { constructionId: 'used-to', level: 4, startLevel: 0, enteredAt: T0, window: [], holds: 0, homeTopics: [], recent: [{ result: 2, clean: true }], advances: 4, backs: 0, lastTs: T0 + 1 } },
    seen: { 'used-to': T0 } };
  await repos.learner.save({ skills: {}, progress: {}, seen: {} }, next);
  await db.tx(['recordings'], 'rw', (t) => t.put('recordings', { id: 'r1', ts: T0, durationMs: 3000, mime: 'audio/webm', size: 12, label: 'take', blob: new Uint8Array([1, 2, 3]) }));
  return { db, repos };
}

describe('backup round trip', () => {
  it('export -> JSON text -> parse -> replace into an empty database gives the same data, full answerText byte for byte', async () => {
    const { db, repos } = await seeded();
    const text = serializeBackup(buildBackup(await readStores(db), T0 + 5));
    const parsed = parseBackup(text);
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.dropped.attempts).toBe(0);
    const fresh = memoryBackend();
    await applyImport(fresh, parsed.file, 'replace');
    const a = await createRepos(fresh).attempts.all();
    expect(a).toEqual(await repos.attempts.all());
    expect(a[0]?.answerText).toBe(`  ${LONG}  Ёё "кавычки" \n`);
    expect(await createRepos(fresh).learner.load()).toEqual(await repos.learner.load());
    expect(await createRepos(fresh).sessions.all()).toEqual(await repos.sessions.all());
    expect(await createRepos(fresh).settings.get()).toEqual(await repos.settings.get());
  });

  it('recordings travel as metadata only: no blob in the file, and import does not create audio rows', async () => {
    const { db } = await seeded();
    const stores = await readStores(db);
    expect(stores.recordings).toEqual([{ id: 'r1', ts: T0, durationMs: 3000, mime: 'audio/webm', size: 12, label: 'take' }]);
    const text = serializeBackup(buildBackup(stores, T0));
    expect(text).not.toContain('blob');
    const parsed = parseBackup(text);
    if (!parsed.ok) throw new Error('parse');
    expect(parsed.file.stores.recordings).toHaveLength(1);
    const fresh = memoryBackend();
    await applyImport(fresh, parsed.file, 'replace');
    expect(await fresh.tx(['recordings'], 'r', (t) => t.getAll('recordings'))).toEqual([]);
  });

  it('the last-backup stamp stays local: not in the file, kept by replace', async () => {
    const { db } = await seeded();
    await markBackup(db, T0 + 9);
    expect(await lastBackupAt(db)).toBe(T0 + 9);
    const file = buildBackup(await readStores(db), T0 + 10);
    expect(file.stores.meta.map((m) => m.key).sort()).toEqual(['settings']);
    await applyImport(db, file, 'replace');
    expect(await lastBackupAt(db)).toBe(T0 + 9);
  });

  it('file name has the local date', () => {
    expect(backupFileName(new Date(2026, 11, 5, 12).getTime())).toBe('english-backup-2026-12-05.json');
  });
});

describe('merge', () => {
  it('adds new items, never deletes local ones, the later item wins, a tie keeps local', async () => {
    const { db: a } = await seeded();
    const b = memoryBackend();
    const rb = createRepos(b);
    // b: attempt 1 reviewed by an AI later (newer stamp), attempt 2 new; skill is older; session same
    await rb.attempts.putMany([
      attempt(0, { answerText: 'DIFFERENT but same stamp' }),
      attempt(1, { result: 2, graded: 'ai', errorTags: [], aiReview: { verdict: 'acceptable', reviewedAt: T0 + 1000, reviewer: 'ChatGPT' }, preReview: { result: 0, graded: 'self', errorTags: ['verb-form'] } }),
      attempt(2, { answerText: 'only in the file' }),
    ]);
    await b.tx(['skills', 'progress'], 'rw', async (t) => {
      await t.put('skills', { key: 'used-to|produce', constructionId: 'used-to', track: 'produce', intervalIdx: 0, due: T0, streak: 0, lapses: 1, last: T0 - 5, reps: 1, easy: 0 });
      await t.put('skills', { key: 'been|read', constructionId: 'been', track: 'read', intervalIdx: 0, due: T0, streak: 0, lapses: 0, last: T0, reps: 1, easy: 0 });
    });
    const parsed = parseBackup(serializeBackup(buildBackup(await readStores(b), T0 + 99)));
    if (!parsed.ok) throw new Error('parse');
    const before = await readStores(a);
    const prev = previewImport(before, parsed.file);
    expect(prev.attempts).toMatchObject({ inFile: 3, added: 1, updated: 1, same: 1, local: 2 });
    expect(prev.skills).toMatchObject({ added: 1, updated: 0, same: 1 });
    expect(prev.total.added).toBe(2);

    await applyImport(a, parsed.file, 'merge');
    const ra = createRepos(a);
    const all = await ra.attempts.all();
    expect(all).toHaveLength(3);
    expect(all.find((x) => x.id === makeAttemptId(T0, 's1', 0))?.answerText).toContain('I used to run every morning'); // tie: local kept
    expect(all.find((x) => x.id === makeAttemptId(T0 + 1, 's1', 1))?.aiReview?.verdict).toBe('acceptable'); // later review wins
    expect(all.find((x) => x.answerText === 'only in the file')).toBeTruthy();
    const learner = await ra.learner.load();
    expect(learner.skills['used-to|produce']?.intervalIdx).toBe(1); // local, newer
    expect(learner.skills['been|read']).toBeTruthy();
    expect(learner.progress['used-to']).toBeTruthy(); // never deleted
    expect((await ra.settings.get()).theme).toBe('dark'); // settings stay the device's own
  });

  it('merging the same file twice changes nothing the second time', async () => {
    const { db } = await seeded();
    const file = buildBackup(await readStores(db), T0);
    const other = memoryBackend();
    await applyImport(other, file, 'merge');
    const once = await readStores(other);
    await applyImport(other, file, 'merge');
    expect(await readStores(other)).toEqual(once);
    expect(previewImport(once, file).total).toEqual({ added: 0, updated: 0 });
  });

  it('replace erases what the file does not have (and only that mode does)', async () => {
    const { db } = await seeded();
    const other = memoryBackend();
    await createRepos(other).attempts.add(attempt(7, { answerText: 'local only' }));
    const file = buildBackup(await readStores(db), T0);
    await applyImport(other, file, 'replace');
    const ids = (await createRepos(other).attempts.all()).map((a) => a.answerText);
    expect(ids).not.toContain('local only');
    expect(ids).toHaveLength(2);
  });
});

describe('validation', () => {
  const good = () => JSON.parse(serializeBackup(buildBackup({ attempts: [attempt(0)], sessions: [session()], progress: [], skills: [], seen: [], meta: [], recordings: [] }, T0)));

  it('rejects text that is not JSON, not a backup, empty, too new', () => {
    expect(parseBackup('{oops')).toMatchObject({ ok: false, code: 'json' });
    expect(parseBackup('[1,2]')).toMatchObject({ ok: false, code: 'format' });
    expect(parseBackup(JSON.stringify({ app: 'other', kind: 'backup', schemaVersion: 1, stores: {} }))).toMatchObject({ ok: false, code: 'format' });
    expect(parseBackup(JSON.stringify({ ...good(), stores: { attempts: [] } }))).toMatchObject({ ok: false, code: 'empty' });
    expect(parseBackup(JSON.stringify({ ...good(), schemaVersion: SCHEMA_VERSION + 1 }))).toMatchObject({ ok: false, code: 'newer' });
    expect(parseBackup(JSON.stringify({ ...good(), schemaVersion: 'x' }))).toMatchObject({ ok: false, code: 'format' });
  });

  it('drops __proto__ / constructor / prototype keys at any depth and never pollutes Object.prototype', () => {
    const evil = '{"app":"english-trainer","kind":"backup","schemaVersion":2,"__proto__":{"polluted":1},"stores":{"attempts":[' +
      JSON.stringify(attempt(0)).replace(/^\{/, '{"__proto__":{"polluted":2},"constructor":{"x":1},') + '],"sessions":[],"meta":[{"key":"settings","value":{"theme":"dark","__proto__":{"polluted":3}}}]}}';
    const r = parseBackup(evil);
    expect(r.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    if (!r.ok) return;
    const a = r.file.stores.attempts[0] as unknown as Record<string, unknown>;
    expect(Object.keys(a)).not.toContain('__proto__');
    expect(Object.keys(a)).not.toContain('constructor');
    expect(a.answerText).toContain('I used to run');
    expect(cleanJson({ a: { prototype: 1, b: [{ constructor: 1, c: 2 }] } })).toEqual({ a: { b: [{ c: 2 }] } });
  });

  it('counts and drops invalid rows, keeps the valid ones, whitelists settings', () => {
    const f = good();
    f.stores.attempts.push({ id: 'x', ts: 'no' }, { ...attempt(5), mode: 'Z' }, { ...attempt(6), result: 9 }, 'junk', { ...attempt(7), id: 'a-7' });
    f.stores.meta = [{ key: 'settings', value: { theme: 'neon', reduceMotion: true, ttsRate: 99, defaultMinutes: 20, evil: 1 } }, { key: 'lastBackup', value: 1 }, { key: 'other', value: 1 }];
    const r = parseBackup(JSON.stringify(f));
    if (!r.ok) throw new Error('parse');
    expect(r.dropped.attempts).toBe(4);
    expect(r.file.stores.attempts.map((a) => a.id)).toEqual([makeAttemptId(T0, 's1', 0), 'a-7']);
    expect(r.dropped.meta).toBe(2);
    expect(r.file.stores.meta).toEqual([{ key: 'settings', value: { reduceMotion: true, defaultMinutes: 20 } }]);
  });

  it('duplicate ids in the file collapse to one', () => {
    const f = good();
    f.stores.attempts.push(attempt(0, { answerText: 'second copy' }));
    const r = parseBackup(JSON.stringify(f));
    if (!r.ok) throw new Error('parse');
    expect(r.file.stores.attempts).toHaveLength(1);
  });

  it('a bad file does not touch the database (nothing is written before parse succeeds)', async () => {
    const { db } = await seeded();
    const before = await readStores(db);
    expect(parseBackup('nope').ok).toBe(false);
    expect(await readStores(db)).toEqual(before);
  });
});
