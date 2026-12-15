// Recordings store (blobs). Schema version and migrations: backend.ts; IndexedDB connection: idb.ts.
import { defaultBackend } from './idb';
import type { RecordingExtra } from './recording-types';
export type { AnalysisSummary, RecordingExtra } from './recording-types';

export interface RecordingMeta extends RecordingExtra {
  id: string; ts: number; durationMs: number; mime: string; size: number; label: string;
}
export interface RecordingRow extends RecordingMeta { blob: Blob }

const tx = <T>(mode: 'r' | 'rw', fn: (t: import('./backend').Tx) => Promise<T>) => defaultBackend.tx(['recordings'], mode, fn);

export const saveRecording = (row: RecordingRow) => tx('rw', (t) => t.put('recordings', row));
export const getRecording = (id: string) => tx('r', (t) => t.get<RecordingRow>('recordings', id));
export const deleteRecording = (id: string) => tx('rw', (t) => t.delete('recordings', id));
export async function listRecordings(): Promise<RecordingRow[]> {
  const all = await tx('r', (t) => t.getAll<RecordingRow>('recordings'));
  return all.sort((a, b) => b.ts - a.ts);
}

export async function requestPersistence(): Promise<boolean> {
  return (await navigator.storage?.persist?.()) ?? false;
}
export async function storageUsage(): Promise<{ usage: number; quota: number; persisted: boolean }> {
  const e = (await navigator.storage?.estimate?.()) ?? {};
  return { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted: (await navigator.storage?.persisted?.()) ?? false };
}

/** Merge fields into a saved recording (e.g. the analysis summary, the attempt id). Returns the new row, or undefined when it is gone. */
export async function patchRecording(id: string, patch: Partial<RecordingMeta>): Promise<RecordingRow | undefined> {
  return tx('rw', async (t) => {
    const row = await t.get<RecordingRow>('recordings', id);
    if (!row) return undefined;
    const next = { ...row, ...patch, id };
    await t.put('recordings', next);
    return next;
  });
}

/** Newest saved recording of a task type whose `referenceText` equals the text (F shadowing: the learner's own earlier take of the same phrase). */
export async function findRecordingByReference(mode: string, referenceText: string): Promise<RecordingRow | undefined> {
  return (await listRecordings()).find((r) => r.mode === mode && r.referenceText === referenceText);
}
