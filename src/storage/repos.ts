// Repos over a Backend: attempt log (full, no cap), sessions, learner state, settings, diagnostic.
import { type Attempt, type LearnerState, type SkillState, type ConstructionProgress, ensureAttemptIds, emptyLearner } from '../engine';
import type { Backend, StoreName, Tx } from './backend';
import { DEFAULT_SETTINGS, type DiagnosticRecord, type Settings, type StoredSession } from './types';

interface MetaRow<T> { key: string; value: T }
type SkillRow = SkillState & { key: string };

const META_SETTINGS = 'settings';
const META_DIAGNOSTIC = 'diagnostic';

const putMeta = <T>(tx: Tx, key: string, value: T) => tx.put('meta', { key, value } satisfies MetaRow<T>);

/** Write only what changed between two learner states (objects are replaced, not mutated, by the engine). */
async function writeLearner(tx: Tx, prev: LearnerState, next: LearnerState) {
  for (const [id, p] of Object.entries(next.progress)) if (prev.progress[id] !== p) await tx.put('progress', p);
  for (const [id, p] of Object.entries(prev.progress)) if (!next.progress[id]) await tx.delete('progress', p.constructionId ?? id);
  for (const [k, s] of Object.entries(next.skills)) if (prev.skills[k] !== s) await tx.put('skills', { ...s, key: k } satisfies SkillRow);
  for (const [id, ts] of Object.entries(next.seen)) if (prev.seen[id] !== ts) await tx.put('seen', { id, ts });
}

export function createRepos(backend: Backend) {
  const attempts = {
    add: (a: Attempt) => backend.tx(['attempts'], 'rw', (tx) => tx.put('attempts', a)),
    /** Replace many (AI review apply, backup merge). */
    putMany: (list: Attempt[]) => backend.tx(['attempts'], 'rw', async (tx) => { for (const a of list) await tx.put('attempts', a); }),
    /** The whole log in time order. Old rows without an id get one (`ensureAttemptIds`). */
    async all(): Promise<Attempt[]> {
      const rows = await backend.tx(['attempts'], 'r', (tx) => tx.getAll<Attempt>('attempts'));
      return ensureAttemptIds(rows.sort((a, b) => a.ts - b.ts));
    },
    async bySession(sessionId: string): Promise<Attempt[]> {
      return (await attempts.all()).filter((a) => a.sessionId === sessionId);
    },
    count: () => backend.tx(['attempts'], 'r', async (tx) => (await tx.getAll('attempts')).length),
  };

  const sessions = {
    put: (s: StoredSession) => backend.tx(['sessions'], 'rw', (tx) => tx.put('sessions', s)),
    get: (id: string) => backend.tx(['sessions'], 'r', (tx) => tx.get<StoredSession>('sessions', id)),
    async all(): Promise<StoredSession[]> {
      return (await backend.tx(['sessions'], 'r', (tx) => tx.getAll<StoredSession>('sessions'))).sort((a, b) => b.startedAt - a.startedAt);
    },
    /** The unfinished session, if any (the newest when more than one). */
    async active(): Promise<StoredSession | undefined> {
      return (await sessions.all()).find((s) => s.status === 'active');
    },
  };

  const learner = {
    async load(): Promise<LearnerState> {
      const [progress, skills, seen] = await backend.tx(['progress', 'skills', 'seen'], 'r', async (tx) => [
        await tx.getAll<ConstructionProgress>('progress'), await tx.getAll<SkillRow>('skills'), await tx.getAll<{ id: string; ts: number }>('seen'),
      ] as const);
      const s = emptyLearner();
      for (const p of progress) s.progress[p.constructionId] = p;
      for (const { key, ...rest } of skills) s.skills[key] = rest as SkillState;
      for (const r of seen) s.seen[r.id] = r.ts;
      return s;
    },
    save: (prev: LearnerState, next: LearnerState) => backend.tx(['progress', 'skills', 'seen'], 'rw', (tx) => writeLearner(tx, prev, next)),
  };

  const settings = {
    async get(): Promise<Settings> {
      const row = await backend.tx(['meta'], 'r', (tx) => tx.get<MetaRow<Partial<Settings>>>('meta', META_SETTINGS));
      return { ...DEFAULT_SETTINGS, ...(row?.value ?? {}) };
    },
    async patch(p: Partial<Settings>): Promise<Settings> {
      return backend.tx(['meta'], 'rw', async (tx) => {
        const row = await tx.get<MetaRow<Partial<Settings>>>('meta', META_SETTINGS);
        const next = { ...DEFAULT_SETTINGS, ...(row?.value ?? {}), ...p };
        await putMeta(tx, META_SETTINGS, next);
        return next;
      });
    },
  };

  const diagnostic = {
    async get(): Promise<DiagnosticRecord | undefined> {
      return (await backend.tx(['meta'], 'r', (tx) => tx.get<MetaRow<DiagnosticRecord>>('meta', META_DIAGNOSTIC)))?.value;
    },
    /** Saves the result and the start levels it gave in ONE transaction (learner state changes with it). */
    save: (rec: DiagnosticRecord, prev: LearnerState, next: LearnerState) =>
      backend.tx(['meta', 'progress', 'skills', 'seen'], 'rw', async (tx) => { await putMeta(tx, META_DIAGNOSTIC, rec); await writeLearner(tx, prev, next); }),
    /** Intermediate save (answers so far) so a reload does not lose them. */
    savePartial: (rec: DiagnosticRecord, attempt?: Attempt) =>
      backend.tx(['meta', 'attempts'], 'rw', async (tx) => { await putMeta(tx, META_DIAGNOSTIC, rec); if (attempt) await tx.put('attempts', attempt); }),
  };

  /** The one write after every task: attempt + learner delta + session cursor, atomically (a crash cannot leave the attempt without the session step). */
  async function commitTask(o: { attempt?: Attempt; prev: LearnerState; next: LearnerState; session: StoredSession }) {
    const stores: StoreName[] = ['attempts', 'sessions', 'progress', 'skills', 'seen'];
    await backend.tx(stores, 'rw', async (tx) => {
      if (o.attempt) await tx.put('attempts', o.attempt);
      await writeLearner(tx, o.prev, o.next);
      await tx.put('sessions', o.session);
    });
  }

  /** Apply an AI review (or undo it): the changed attempts and the learner delta in ONE transaction, so a crash cannot leave reviewed attempts with the old progress. */
  async function commitReview(o: { changed: Attempt[]; prev: LearnerState; next: LearnerState }) {
    await backend.tx(['attempts', 'progress', 'skills', 'seen'], 'rw', async (tx) => {
      for (const a of o.changed) await tx.put('attempts', a);
      await writeLearner(tx, o.prev, o.next);
    });
  }

  return { attempts, sessions, learner, settings, diagnostic, commitTask, commitReview, backend };
}
export type Repos = ReturnType<typeof createRepos>;
