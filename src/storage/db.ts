// IndexedDB wrapper. Schema is versioned; add migrations in `upgrade`.
export interface RecordingMeta {
  id: string; ts: number; durationMs: number; mime: string; size: number; label: string;
}
export interface RecordingRow extends RecordingMeta { blob: Blob }

const DB_NAME = 'english-trainer';
const DB_VERSION = 1;

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains('recordings')) db.createObjectStore('recordings', { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const r = fn(db.transaction('recordings', mode).objectStore('recordings'));
    r.onsuccess = () => { resolve(r.result); db.close(); };
    r.onerror = () => { reject(r.error); db.close(); };
  });
}

export const saveRecording = (row: RecordingRow) => tx('readwrite', (s) => s.put(row)).then(() => undefined);
export const getRecording = (id: string) => tx<RecordingRow | undefined>('readonly', (s) => s.get(id));
export const deleteRecording = (id: string) => tx('readwrite', (s) => s.delete(id)).then(() => undefined);
export async function listRecordings(): Promise<RecordingRow[]> {
  const all = await tx<RecordingRow[]>('readonly', (s) => s.getAll());
  return all.sort((a, b) => b.ts - a.ts);
}

export async function requestPersistence(): Promise<boolean> {
  return (await navigator.storage?.persist?.()) ?? false;
}
export async function storageUsage(): Promise<{ usage: number; quota: number; persisted: boolean }> {
  const e = (await navigator.storage?.estimate?.()) ?? {};
  return { usage: e.usage ?? 0, quota: e.quota ?? 0, persisted: (await navigator.storage?.persisted?.()) ?? false };
}
