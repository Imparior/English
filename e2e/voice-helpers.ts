// Helpers for the voice e2e: the fake microphone file, seeding a session with voice tasks and a log with typed answers.
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Page } from '@playwright/test';
import { type Attempt, applyAttempt, emptyLearner, type LearnerState } from '../src/engine';
import { acceptedOf, evaluateTyped, toAttempt, type ResolvedTask } from '../src/session';
import { loadContent } from './helpers';

/** Fake microphone: a 160 Hz harmonic "voice", 4 syllables/s, with silences (looped by Chromium). */
export function voiceWav(): string {
  const sr = 48000;
  const parts: [number, boolean][] = [[0.5, false], [1.5, true], [0.6, false], [1.0, true], [0.4, false]];
  const n = Math.round(parts.reduce((s, [d]) => s + d, 0) * sr);
  const pcm = new Int16Array(n);
  let i = 0, phase = 0;
  for (const [dur, on] of parts) {
    const len = Math.round(dur * sr);
    for (let k = 0; k < len; k++, i++) {
      if (!on) continue;
      const t = k / sr;
      phase += (2 * Math.PI * 160) / sr;
      let s = 0;
      for (let h = 1; h <= 8; h++) s += Math.sin(h * phase) / h;
      const env = (0.5 - 0.5 * Math.cos(2 * Math.PI * 4 * t)) * Math.min(1, k / 480, (len - k) / 480);
      pcm[i] = Math.round(0.25 * env * s * 32767 / 2.7);
    }
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  Buffer.from(pcm.buffer).copy(buf, 44);
  const path = join(tmpdir(), 'english-e2e-voice8.wav');
  writeFileSync(path, buf);
  return path;
}

export const MIC_ARGS = ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${voiceWav()}`];

const T0 = Date.now();

/** Write rows straight into the app's IndexedDB (the app must have opened the database once: load the page first), then the caller reloads. */
export async function putRows(page: Page, rows: Partial<Record<'attempts' | 'sessions' | 'progress' | 'skills' | 'meta', unknown[]>>) {
  await page.evaluate(async (data) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('english-trainer'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    for (const [store, list] of Object.entries(data)) {
      await new Promise<void>((res, rej) => {
        const tx = db.transaction(store, 'readwrite');
        for (const v of list as unknown[]) tx.objectStore(store).put(v);
        tx.oncomplete = () => res(); tx.onerror = () => rej(tx.error);
      });
    }
    db.close();
  }, rows as Record<string, unknown[]>);
}

/** A session whose queue is the given voice tasks. Returns the content ids used. */
export function voiceSession(modes: ('F' | 'G' | 'H')[]) {
  const { index } = loadContent();
  const cid = [...index.questionsOf.keys()].find((id) => index.topicsOf.has(id) && (index.examplesOf.get(id)?.length ?? 0) > 0)!;
  const q = index.questionsOf.get(cid)![0]!;
  const t = index.topicsOf.get(cid)![0]!;
  const ex = index.examplesOf.get(cid)![0]!;
  const queue = modes.map((m, i) => ({
    id: `e2e:${i}`, kind: 'new', section: m === 'F' ? 'shadowing' : 'freeVoice', constructionId: cid, track: 'speak', mode: m, phase: 'practice', stage: 3, difficulty: ex.difficulty, estSeconds: 60, reason: 'e2e',
    ...(m === 'F' ? { exampleId: ex.id } : { itemId: m === 'G' ? q.id : t.id }),
  }));
  const session = { id: 'se2e', plannedMinutes: 20, createdAt: T0, queue, cursor: 0, wrapupSeconds: 0, status: 'active', startedAt: T0, results: [], wrapupAdded: false, attemptCounter: 0 };
  return { session, cid, question: q, topic: t, example: ex };
}

/** Typed B answers as the trainer saves them: [exact match (template says right), wrong self-graded 1, wrong self-graded 3]. */
export function typedLog(): { attempts: Attempt[]; state: LearnerState } {
  const { index } = loadContent();
  const ex = [...index.examples.values()].filter((e) => e.altEn.length >= 1).slice(0, 3);
  const typed = [ex[0]!.en, `wrong ${ex[1]!.en.split(' ').reverse().join(' ')}`, 'completely different words here'];
  let state = emptyLearner();
  const attempts: Attempt[] = [];
  typed.forEach((text, i) => {
    const e = ex[i]!;
    const task = { id: `t${i}`, kind: 'new', section: 'production', constructionId: e.constructionIds[0]!, track: 'produce', mode: 'B', phase: 'check', stage: 5, difficulty: e.difficulty, estSeconds: 40, reason: '', exampleId: e.id } as const;
    const rt: ResolvedTask = { task, construction: index.byId.get(task.constructionId)!, example: e };
    const ev = evaluateTyped({ text, accepted: acceptedOf(e), hintsUsed: [], latencyMs: 3000, durationMs: 9000, fastMs: 20000, promptRu: e.ru, promptEn: e.en, ...(i > 0 ? { selfGrade: (i === 1 ? 1 : 3) as 1 | 3, errorTags: [] } : {}) });
    const a = toAttempt(rt, ev.outcome!, { sessionId: 'seed', counter: i, ts: T0 - 3_600_000 + i * 60_000, attemptNo: 1 });
    attempts.push(a);
    state = applyAttempt(state, a).state;
  });
  return { attempts, state };
}
