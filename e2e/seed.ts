// Seeds the app's IndexedDB with a believable log (attempts with full answers, sessions, learner state) for the stage 9 screens.
import type { Page } from '@playwright/test';
import { type Attempt, DAY_MS, makeAttemptId, replayLog } from '../src/engine';
import { loadContent } from './helpers';

const { index } = loadContent();
export const C1 = index.constructions[0]!;
export const C2 = index.constructions[1]!;
export const C3 = index.constructions[2]!;
export const WRONG_ANSWER = '  I am use to lived there, isn’t it?  ';
export const RIGHT_ANSWER = 'I got used to it.';

const NOW = () => Date.now();
const at = (daysAgo: number, h = 10, m = 0) => { const d = new Date(NOW() - daysAgo * DAY_MS); d.setHours(h, m, 0, 0); return d.getTime(); };

export function seedAttempts(): Attempt[] {
  const out: Attempt[] = [];
  let n = 0;
  const add = (daysAgo: number, o: Partial<Attempt>) => {
    // never in the future (the test may run before 10:00)
    const ts = Math.min(at(daysAgo, 10, n), NOW() - 1000 + n);
    const sessionId = `seed-${daysAgo}`;
    out.push({
      id: makeAttemptId(ts, sessionId, n++), ts, sessionId, constructionId: C1.id, mode: 'B', track: 'produce', phase: 'check', hints: 0, result: 2, graded: 'auto', errorTags: [],
      latencyMs: 2500, durationMs: 90_000, difficulty: 2, attemptNo: 1, topic: 'daily', promptRu: 'Раньше я жил в Москве.', promptEn: 'I used to live in Moscow.',
      answerText: 'I used to live in Moscow.', acceptedSnapshot: ['I used to live in Moscow.'], autoVerdict: 'match', hintsUsed: [], ...o,
    });
  };
  for (const d of [5, 4, 3, 2, 1, 0]) {
    add(d, { track: 'read', mode: 'A', answerText: undefined, promptRu: undefined, promptEn: 'I used to live in Moscow.', graded: 'self', autoVerdict: undefined });
    add(d, { track: 'listen', mode: 'E', answerText: undefined, result: d === 3 ? 0 : 2, graded: 'self', autoVerdict: undefined });
    add(d, { constructionId: C2.id, promptRu: 'Я привык к этому.', promptEn: RIGHT_ANSWER, answerText: RIGHT_ANSWER, acceptedSnapshot: [RIGHT_ANSWER] });
  }
  add(1, { result: 1, graded: 'self', autoVerdict: 'no-match', answerText: WRONG_ANSWER, errorTags: ['verb-form'], selfGrade: 1, hints: 0 });
  add(0, { constructionId: C3.id, result: 0, graded: 'self', autoVerdict: 'no-match', answerText: 'wrong thing', errorTags: ['tense'] });
  add(0, { constructionId: C3.id, result: 0, graded: 'self', autoVerdict: 'no-match', answerText: 'another wrong', errorTags: ['tense', 'article'] });
  return out.sort((a, b) => a.ts - b.ts);
}

/** Write attempts, sessions and the learner state replayed from them. Call after the app opened the database once. */
export async function seedDb(page: Page, attempts: Attempt[] = seedAttempts()) {
  const learner = replayLog(attempts, {}, NOW());
  const sessions = [...new Set(attempts.map((a) => a.sessionId))].map((id) => {
    const xs = attempts.filter((a) => a.sessionId === id);
    return { id, plannedMinutes: 10, createdAt: xs[0]!.ts, queue: [], cursor: 0, wrapupSeconds: 0, status: 'done', startedAt: xs[0]!.ts, endedAt: xs[xs.length - 1]!.ts + 60_000, results: [], wrapupAdded: true, attemptCounter: xs.length };
  });
  const skills = Object.entries(learner.skills).map(([key, s]) => ({ ...s, key }));
  await page.evaluate(async (data) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('english-trainer'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const stores = ['attempts', 'sessions', 'progress', 'skills', 'seen', 'meta'];
    const tx = db.transaction(stores, 'readwrite');
    for (const [name, rows] of Object.entries(data)) for (const r of rows) tx.objectStore(name).put(r);
    await new Promise<void>((res, rej) => { tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error); });
    db.close();
  }, {
    attempts, sessions, progress: Object.values(learner.progress), skills, seen: Object.entries(learner.seen).map(([id, ts]) => ({ id, ts })),
    meta: [{ key: 'diagnostic', value: { at: attempts[0]!.ts, seed: 1, skipped: true, answers: [], startLevels: {}, units: [], recordingIds: [] } }],
  });
  return learner;
}
