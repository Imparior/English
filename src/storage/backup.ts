// Backup: one JSON file with every store except the audio blobs (recordings keep their metadata only).
// Import is defensive: the file is untrusted text. Parse -> size / version check -> deep clean (no __proto__) -> per-store row
// validation (bad rows are counted and dropped) -> preview (what is new, what would be updated) -> merge or replace.
// Merge never deletes local data; an item that exists on both sides keeps the newer one (a tie keeps the local one).
// Replace clears the six progress stores and writes the file; recordings (audio) are never touched.
import { AI_VERDICTS, type Attempt, type ConstructionProgress, MODES, TRACKS, type SkillState } from '../engine';
import { type Backend, SCHEMA_VERSION, type StoreName } from './backend';
import type { RecordingMeta } from './db';
import type { Settings, StoredSession } from './types';

export const BACKUP_APP = 'english-trainer';
export const BACKUP_KIND = 'backup';
/** Biggest file text the import accepts (characters). */
export const MAX_BACKUP_CHARS = 120_000_000;
/** Longest string kept in an imported record. The app itself clips answers far below this; the cap only stops absurd files. */
const MAX_STRING = 100_000;
const MAX_DEPTH = 10;

export type SkillRow = SkillState & { key: string };
export interface MetaRow { key: string; value: unknown }
export interface SeenRow { id: string; ts: number }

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

type Rec = Record<string, unknown>;
const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
const str = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 300;
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);

function attemptRow(r: Rec): Attempt | null {
  if (!str(r.id) || !num(r.ts) || !str(r.sessionId) || !str(r.constructionId)) return null;
  if (!oneOf(MODES, r.mode) || !oneOf(TRACKS, r.track) || !oneOf(['learn', 'practice', 'check', 'delayed'], r.phase)) return null;
  if (!oneOf([0, 1, 2, 3].map(String), String(r.result)) || !oneOf(['auto', 'self', 'ai'], r.graded)) return null;
  const aiReview = isRec(r.aiReview) && oneOf(AI_VERDICTS, r.aiReview.verdict) && num(r.aiReview.reviewedAt) ? r.aiReview : undefined;
  const out: Rec = {
    ...r, hints: num(r.hints) ? r.hints : 0, errorTags: strings(r.errorTags), latencyMs: num(r.latencyMs) ? r.latencyMs : 0,
    durationMs: num(r.durationMs) ? r.durationMs : 0, difficulty: num(r.difficulty) ? r.difficulty : 1, attemptNo: num(r.attemptNo) ? r.attemptNo : 1,
  };
  if (!aiReview) delete out.aiReview;
  return out as unknown as Attempt;
}
const sessionRow = (r: Rec): StoredSession | null =>
  str(r.id) && oneOf(['active', 'done', 'abandoned'], r.status) && num(r.startedAt) && Array.isArray(r.queue) && num(r.cursor) && Array.isArray(r.results)
    ? ({ wrapupAdded: false, attemptCounter: 0, ...r } as unknown as StoredSession) : null;
const progressRow = (r: Rec): ConstructionProgress | null =>
  str(r.constructionId) && num(r.level) && r.level >= 0 && r.level <= 8 && Array.isArray(r.window) && Array.isArray(r.recent) ? (r as unknown as ConstructionProgress) : null;
const skillRow = (r: Rec): SkillRow | null =>
  str(r.key) && str(r.constructionId) && oneOf(TRACKS, r.track) && num(r.due) && num(r.intervalIdx) ? (r as unknown as SkillRow) : null;
const seenRow = (r: Rec): SeenRow | null => (str(r.id) && num(r.ts) ? { id: r.id, ts: r.ts } : null);
const recordingRow = (r: Rec): RecordingMeta | null =>
  str(r.id) && num(r.ts) && num(r.durationMs) && num(r.size) && typeof r.mime === 'string'
    ? { id: r.id, ts: r.ts, durationMs: r.durationMs, mime: r.mime, size: r.size, label: typeof r.label === 'string' ? r.label : '' } : null;

/** Whitelist of the settings the app knows, each checked for type and range. Unknown keys are dropped. */
export function cleanSettings(v: unknown): Partial<Settings> {
  if (!isRec(v)) return {};
  const out: Partial<Settings> = {};
  if (oneOf(['auto', 'light', 'dark'], v.theme)) out.theme = v.theme;
  if (typeof v.reduceMotion === 'boolean') out.reduceMotion = v.reduceMotion;
  if (num(v.ttsRate) && v.ttsRate >= 0.5 && v.ttsRate <= 2) out.ttsRate = v.ttsRate;
  if (v.defaultMinutes === 'unlimited' || (typeof v.defaultMinutes === 'number' && [5, 10, 20, 30, 60].includes(v.defaultMinutes))) out.defaultMinutes = v.defaultMinutes as Settings['defaultMinutes'];
  if (typeof v.showListeningText === 'boolean') out.showListeningText = v.showListeningText;
  if (oneOf(['neural', 'system'], v.ttsVoice)) out.ttsVoice = v.ttsVoice;
  return out;
}
const metaRow = (r: Rec): MetaRow | null => {
  if (r.key === 'settings') return { key: 'settings', value: cleanSettings(r.value) };
  if (r.key === 'diagnostic' && isRec(r.value) && num(r.value.at) && Array.isArray(r.value.answers)) return { key: 'diagnostic', value: r.value };
  return null;
};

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
const STAMP: { [K in Writable]: (r: BackupStores[K][number]) => number } = {
  attempts: (a) => Math.max(a.ts, a.aiReview?.reviewedAt ?? 0),
  sessions: (s) => Math.max(s.endedAt ?? 0, s.startedAt, ...s.results.map((r) => r.at)),
  progress: (p) => p.lastTs,
  skills: (s) => s.last,
  seen: (s) => s.ts,
  meta: (m) => (m.key === 'diagnostic' && isRec(m.value) && num(m.value.at) ? m.value.at : 0),
};

export interface StorePlan<T> {
  /** Items that are not here yet. */
  added: T[];
  /** Items that exist here and the file has a newer version of. */
  updated: T[];
  /** Items in the file that are not newer (nothing changes). */
  same: number;
}
export type MergePlan = { [K in Writable]: StorePlan<BackupStores[K][number]> };

export function planMerge(local: BackupStores, incoming: BackupStores): MergePlan {
  const plan = {} as MergePlan;
  for (const s of WRITABLE_STORES) {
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
    const p = (plan as Record<string, StorePlan<unknown>>)[s];
    const inFile = file.stores[s].length;
    out[s] = p
      ? { inFile, added: p.added.length, updated: p.updated.length, same: p.same, local: local[s].length }
      : { inFile, added: 0, updated: 0, same: inFile, local: local[s].length };
    added += out[s].added;
    updated += out[s].updated;
  }
  out.total = { added, updated };
  return out;
}

// ---- apply ------------------------------------------------------------------------------------------------------------------------------

export type ImportMode = 'merge' | 'replace';

/** Write the file into the database in ONE transaction (all or nothing). Recordings (audio) are never touched. */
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
    const local: BackupStores = { attempts: [], sessions: [], progress: [], skills: [], seen: [], meta: [], recordings: [] };
    for (const s of WRITABLE_STORES) (local as unknown as Record<string, unknown[]>)[s] = await tx.getAll(s);
    const plan = planMerge(local, file.stores);
    for (const s of WRITABLE_STORES) for (const r of [...plan[s].added, ...plan[s].updated]) { await tx.put(s, r); written++; }
    return { written };
  });
}
