// Backup: one JSON file with every store except the audio blobs (recordings keep their metadata only).
// Import is defensive: the file is untrusted text. Parse -> size / version check -> deep clean (no __proto__) -> per-store row
// validation (bad rows are counted and dropped) -> preview (what is new, what would be updated) -> merge or replace.
// Merge never deletes local data; an item that exists on both sides keeps the newer one (a tie keeps the local one).
// Merge writes attempts, sessions, seen and meta only; progress and skills are rebuilt from the merged log (`rebuildLearner`) in the same transaction.
// Replace clears the six progress stores and writes the file; recordings (audio) are never touched.
import { type Attempt, type ConstructionProgress, type LearnerState, replayLog } from '../engine';
import { type Backend, SCHEMA_VERSION, type StoreName } from './backend';
import type { RecordingMeta } from './db';
import { type MetaRow, type Rec, type SeenRow, type SkillRow, attemptRow, isRec, metaRow, progressRow, recordingRow, seenRow, sessionRow, skillRow } from './rows';
import type { DiagnosticRecord, StoredSession } from './types';

export { cleanSettings } from './rows';
export type { MetaRow, SeenRow, SkillRow } from './rows';

export const BACKUP_APP = 'english-trainer';
export const BACKUP_KIND = 'backup';
/** Biggest file text the import accepts (characters). */
export const MAX_BACKUP_CHARS = 120_000_000;
/** Longest string kept in an imported record. The app itself clips answers far below this; the cap only stops absurd files. */
const MAX_STRING = 100_000;
const MAX_DEPTH = 10;

export interface BackupStores {
  attempts: Attempt[];
  sessions: StoredSession[];
  progress: ConstructionProgress[];
  skills: SkillRow[];
  seen: SeenRow[];
  meta: MetaRow[];
  /** Metadata only, no audio. */
  recordings: RecordingMeta[];
}
export type BackupStore = keyof BackupStores;
export const BACKUP_STORES: BackupStore[] = ['attempts', 'sessions', 'progress', 'skills', 'seen', 'meta', 'recordings'];
/** The stores an import writes (recordings are metadata in the file and are not restored: there is no audio behind them). */
export const WRITABLE_STORES = ['attempts', 'sessions', 'progress', 'skills', 'seen', 'meta'] as const satisfies readonly StoreName[];
type Writable = (typeof WRITABLE_STORES)[number];

export interface BackupFile {
  app: typeof BACKUP_APP;
  kind: typeof BACKUP_KIND;
  schemaVersion: number;
  exportedAt: number;
  stores: BackupStores;
}

export const META_LAST_BACKUP = 'lastBackup';
/** Meta rows a backup carries. `lastBackup` is local bookkeeping and never travels. */
const META_KEYS = ['settings', 'diagnostic'];

// ---- export -----------------------------------------------------------------------------------------------------------------------

/** Read every store. Recordings come back as metadata (the blob is dropped). */
export async function readStores(backend: Backend): Promise<BackupStores> {
  return backend.tx(['attempts', 'sessions', 'progress', 'skills', 'seen', 'meta', 'recordings'], 'r', async (tx) => {
    const recs = await tx.getAll<RecordingMeta & { blob?: unknown }>('recordings');
    return {
      attempts: (await tx.getAll<Attempt>('attempts')).sort((a, b) => a.ts - b.ts),
      sessions: await tx.getAll<StoredSession>('sessions'),
      progress: await tx.getAll<ConstructionProgress>('progress'),
      skills: await tx.getAll<SkillRow>('skills'),
      seen: await tx.getAll<SeenRow>('seen'),
      meta: (await tx.getAll<MetaRow>('meta')).filter((m) => META_KEYS.includes(m.key)),
      recordings: recs.map(({ blob: _blob, ...m }) => m as RecordingMeta).sort((a, b) => a.ts - b.ts),
    };
  });
}

export const buildBackup = (stores: BackupStores, now: number): BackupFile => ({ app: BACKUP_APP, kind: BACKUP_KIND, schemaVersion: SCHEMA_VERSION, exportedAt: now, stores });

export const serializeBackup = (file: BackupFile): string => JSON.stringify(file);

const pad = (n: number) => String(n).padStart(2, '0');
export function backupFileName(now: number): string {
  const d = new Date(now);
  return `english-backup-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}.json`;
}

export async function markBackup(backend: Backend, now: number): Promise<void> {
  await backend.tx(['meta'], 'rw', (tx) => tx.put('meta', { key: META_LAST_BACKUP, value: now }));
}
export async function lastBackupAt(backend: Backend): Promise<number | null> {
  const row = await backend.tx(['meta'], 'r', (tx) => tx.get<MetaRow>('meta', META_LAST_BACKUP));
  return typeof row?.value === 'number' ? row.value : null;
}

// ---- parse + validate -------------------------------------------------------------------------------------------------------------

export type ParseErrorCode = 'size' | 'json' | 'format' | 'newer' | 'empty';
export type ParseResult =
  | { ok: true; file: BackupFile; /** Rows dropped as invalid, per store. */ dropped: Record<BackupStore, number> }
  | { ok: false; code: ParseErrorCode; detail?: string };

const UNSAFE = new Set(['__proto__', 'constructor', 'prototype']);

/** Deep copy of plain JSON data only: no functions, no non-finite numbers, no `__proto__` / `constructor` / `prototype` keys, bounded depth and string length. */
export function cleanJson(v: unknown, depth = 0): unknown {
  if (v === null || typeof v === 'boolean') return v;
  if (typeof v === 'number') return Number.isFinite(v) ? v : undefined;
  if (typeof v === 'string') return v.length > MAX_STRING ? v.slice(0, MAX_STRING) : v;
  if (depth >= MAX_DEPTH) return undefined;
  if (Array.isArray(v)) return v.map((x) => cleanJson(x, depth + 1)).filter((x) => x !== undefined);
  if (typeof v === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (UNSAFE.has(k)) continue;
      const c = cleanJson(x, depth + 1);
      if (c !== undefined) out[k] = c;
    }
    return out;
  }
  return undefined;
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

const ROW: { [K in BackupStore]: (r: Rec) => BackupStores[K][number] | null } = {
  attempts: attemptRow, sessions: sessionRow, progress: progressRow, skills: skillRow, seen: seenRow, meta: metaRow, recordings: recordingRow,
};
const KEY_OF: { [K in BackupStore]: (r: BackupStores[K][number]) => string } = {
  attempts: (r) => r.id as string, sessions: (r) => r.id, progress: (r) => r.constructionId, skills: (r) => r.key, seen: (r) => r.id, meta: (r) => r.key, recordings: (r) => r.id,
};

export function parseBackup(text: string): ParseResult {
  if (text.length > MAX_BACKUP_CHARS) return { ok: false, code: 'size' };
  let raw: unknown;
  try { raw = JSON.parse(text); } catch (e) { return { ok: false, code: 'json', detail: String(e) }; }
  const v = cleanJson(raw);
  if (!isRec(v) || v.app !== BACKUP_APP || v.kind !== BACKUP_KIND || !isRec(v.stores)) return { ok: false, code: 'format' };
  if (!num(v.schemaVersion) || v.schemaVersion < 1 || !Number.isInteger(v.schemaVersion)) return { ok: false, code: 'format', detail: 'schemaVersion' };
  if (v.schemaVersion > SCHEMA_VERSION) return { ok: false, code: 'newer', detail: String(v.schemaVersion) };
  const stores = {} as BackupStores;
  const dropped = {} as Record<BackupStore, number>;
  for (const s of BACKUP_STORES) {
    const rows = Array.isArray(v.stores[s]) ? (v.stores[s] as unknown[]) : [];
    const seen = new Map<string, unknown>();
    let bad = 0;
    for (const r of rows) {
      const ok = isRec(r) ? (ROW[s] as (r: Rec) => unknown)(r) : null;
      if (!ok) { bad++; continue; }
      seen.set((KEY_OF[s] as (r: unknown) => string)(ok), ok);
    }
    (stores as unknown as Record<string, unknown[]>)[s] = [...seen.values()];
    dropped[s] = bad;
  }
  if (WRITABLE_STORES.every((s) => stores[s].length === 0)) return { ok: false, code: 'empty' };
  return { ok: true, dropped, file: { app: BACKUP_APP, kind: BACKUP_KIND, schemaVersion: v.schemaVersion, exportedAt: num(v.exportedAt) ? v.exportedAt : 0, stores } };
}

// ---- merge plan + preview ------------------------------------------------------------------------------------------------------------

/** When was this item last touched. The bigger stamp wins a merge; a tie keeps the local item. */
const STAMP = {
  attempts: (a: Attempt) => Math.max(a.ts, a.aiReview?.reviewedAt ?? 0),
  sessions: (s: StoredSession) => Math.max(s.endedAt ?? 0, s.startedAt, ...s.results.map((r) => r.at)),
  seen: (s: SeenRow) => s.ts,
  meta: (m: MetaRow) => (m.key === 'diagnostic' && isRec(m.value) && num(m.value.at) ? m.value.at : 0),
};

/** The stores a merge copies row by row. Progress and skills are not here on purpose: a row-by-row pick by timestamp can set the ladder back and leave it out of step
 * with the log (audit H1), so they are rebuilt from the merged log instead. */
export const MERGED_STORES = ['attempts', 'sessions', 'seen', 'meta'] as const satisfies readonly Writable[];
/** The stores whose content follows from the log (+ the diagnostic start levels) and are rebuilt after a merge. */
export const DERIVED_STORES = ['progress', 'skills'] as const;
type Merged = (typeof MERGED_STORES)[number];

export interface StorePlan<T> {
  /** Items that are not here yet. */
  added: T[];
  /** Items that exist here and the file has a newer version of. */
  updated: T[];
  /** Items in the file that are not newer (nothing changes). */
  same: number;
}
export type MergePlan = { [K in Merged]: StorePlan<BackupStores[K][number]> };

export function planMerge(local: Pick<BackupStores, Merged>, incoming: Pick<BackupStores, Merged>): MergePlan {
  const plan = {} as MergePlan;
  for (const s of MERGED_STORES) {
    const keyOf = KEY_OF[s] as (r: unknown) => string;
    const stamp = STAMP[s] as (r: unknown) => number;
    const have = new Map((local[s] as unknown[]).map((r) => [keyOf(r), r]));
    const p: StorePlan<unknown> = { added: [], updated: [], same: 0 };
    for (const r of incoming[s] as unknown[]) {
      const mine = have.get(keyOf(r));
      if (!mine) p.added.push(r);
      // settings are the device's own: the file only fills a gap
      else if (s === 'meta' && keyOf(r) === 'settings') p.same++;
      else if (stamp(r) > stamp(mine)) p.updated.push(r);
      else p.same++;
    }
    (plan as unknown as Record<string, unknown>)[s] = p;
  }
  return plan;
}

export interface StorePreview { inFile: number; added: number; updated: number; same: number; local: number }
export type ImportPreview = Record<BackupStore, StorePreview> & { total: { added: number; updated: number } };

export function previewImport(local: BackupStores, file: BackupFile): ImportPreview {
  const plan = planMerge(local, file.stores);
  const out = {} as ImportPreview;
  let added = 0;
  let updated = 0;
  for (const s of BACKUP_STORES) {
    const p = (plan as Record<string, StorePlan<unknown> | undefined>)[s];
    const inFile = file.stores[s].length;
    // progress, skills (rebuilt from the log) and recordings (metadata only) are not merged row by row
    out[s] = p
      ? { inFile, added: p.added.length, updated: p.updated.length, same: p.same, local: local[s].length }
      : { inFile, added: 0, updated: 0, same: inFile, local: local[s].length };
    added += out[s].added;
    updated += out[s].updated;
  }
  out.total = { added, updated };
  return out;
}

// ---- rebuild the learner state from the log ---------------------------------------------------------------------------------------------

/** Start levels of a finished diagnostic (a partial or skipped one gave none) and the time it introduced them. */
export function diagnosticStart(rec: DiagnosticRecord | undefined): { startLevels: Record<string, number>; at: number } {
  if (!rec || rec.partial || rec.skipped) return { startLevels: {}, at: 0 };
  return { startLevels: rec.startLevels ?? {}, at: rec.at };
}

/** Progress and skills as the log says: `replayLog(attempts, startLevels)`. This is the one source of truth after a merge. */
export function rebuildLearner(attempts: Attempt[], diagnostic: DiagnosticRecord | undefined): LearnerState {
  const { startLevels, at } = diagnosticStart(diagnostic);
  // diagnostic answers sit in the log for review only: they never move a level (the start levels already carry them)
  return replayLog(attempts.filter((a) => a.phase !== 'diagnostic'), startLevels, at);
}

// ---- apply ------------------------------------------------------------------------------------------------------------------------------

export type ImportMode = 'merge' | 'replace';

/** Write the file into the database in ONE transaction (all or nothing). Recordings (audio) are never touched.
 * Merge: attempts, sessions, seen and meta are merged; then progress and skills are rebuilt from the merged log and the merged diagnostic in the same transaction. */
export async function applyImport(backend: Backend, file: BackupFile, mode: ImportMode): Promise<{ written: number }> {
  return backend.tx([...WRITABLE_STORES], 'rw', async (tx) => {
    let written = 0;
    if (mode === 'replace') {
      const keep = await tx.get<MetaRow>('meta', META_LAST_BACKUP);
      for (const s of WRITABLE_STORES) await tx.clear(s);
      if (keep) await tx.put('meta', keep);
      for (const s of WRITABLE_STORES) for (const r of file.stores[s]) { await tx.put(s, r); written++; }
      return { written };
    }
    const local = { attempts: [], sessions: [], seen: [], meta: [] } as unknown as Pick<BackupStores, Merged>;
    for (const s of MERGED_STORES) (local as unknown as Record<string, unknown[]>)[s] = await tx.getAll(s);
    const plan = planMerge(local, file.stores);
    for (const s of MERGED_STORES) for (const r of [...plan[s].added, ...plan[s].updated]) { await tx.put(s, r); written++; }

    // the merged log and diagnostic -> progress and skills
    const byId = new Map(local.attempts.map((a) => [a.id as string, a]));
    for (const a of [...plan.attempts.added, ...plan.attempts.updated]) byId.set(a.id as string, a);
    const diagRow = [...plan.meta.added, ...plan.meta.updated].find((m) => m.key === 'diagnostic') ?? local.meta.find((m) => m.key === 'diagnostic');
    const state = rebuildLearner([...byId.values()].sort((a, b) => a.ts - b.ts), diagRow?.value as DiagnosticRecord | undefined);
    // never delete local data: a local progress row the log does not explain (no attempt, no start level) stays with its skills
    const oldProgress = await tx.getAll<ConstructionProgress>('progress');
    const oldSkills = await tx.getAll<SkillRow>('skills');
    await tx.clear('progress');
    await tx.clear('skills');
    for (const p of Object.values(state.progress)) { await tx.put('progress', p); written++; }
    for (const [key, sk] of Object.entries(state.skills)) { await tx.put('skills', { ...sk, key } satisfies SkillRow); written++; }
    const orphans = new Set(oldProgress.filter((p) => !state.progress[p.constructionId]).map((p) => p.constructionId));
    for (const p of oldProgress) if (orphans.has(p.constructionId)) await tx.put('progress', p);
    for (const k of oldSkills) if (orphans.has(k.constructionId) && !state.skills[k.key]) await tx.put('skills', k);
    return { written };
  });
}
