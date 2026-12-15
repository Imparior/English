// In-memory backend with the same migrations as IndexedDB (unit tests, and a fallback when IndexedDB is missing).
import { type Backend, MIGRATIONS, type Migration, type StoreDef, type StoreName, type Tx, type UpgradeCtx, runMigrations } from './backend';

export interface MemorySnapshot {
  version: number;
  keyPaths: Record<string, string>;
  data: Record<string, Record<string, unknown>>;
}

export interface MemoryBackend extends Backend {
  snapshot(): MemorySnapshot;
  readonly version: number;
}

/** Open (and upgrade) an in-memory database. Pass a snapshot of an older version to test a migration. */
export function memoryBackend(from?: MemorySnapshot, migrations: Migration[] = MIGRATIONS): MemoryBackend {
  const keyPaths: Record<string, string> = { ...(from?.keyPaths ?? {}) };
  const data: Record<string, Map<string, unknown>> = {};
  for (const [s, rows] of Object.entries(from?.data ?? {})) data[s] = new Map(Object.entries(rows).map(([k, v]) => [k, structuredClone(v)]));
  const keyOf = (store: string, v: any) => {
    const k = v?.[keyPaths[store] as string];
    if (k === undefined || k === null) throw new Error(`DataError: no key for ${store}`);
    return String(k);
  };
  const ctx: UpgradeCtx = {
    hasStore: (n) => n in keyPaths,
    createStore(name: string, def: StoreDef) { keyPaths[name] = def.keyPath; data[name] ??= new Map(); },
    mapAll(store, fn) {
      const m = data[store] as Map<string, unknown>;
      for (const [k, v] of [...m]) m.set(k, fn(v));
    },
  };
  const version = runMigrations(ctx, from?.version ?? 0, migrations);
  const table = (s: string) => {
    const m = data[s];
    if (!m) throw new Error(`no such store: ${s}`);
    return m;
  };
  return {
    version,
    snapshot: () => ({
      version, keyPaths: { ...keyPaths },
      data: Object.fromEntries(Object.entries(data).map(([s, m]) => [s, Object.fromEntries([...m].map(([k, v]) => [k, structuredClone(v)]))])),
    }),
    async tx(stores: StoreName[], mode, fn) {
      for (const s of stores) table(s);
      // writes go to a scratch copy and are committed only when `fn` succeeds (an aborted IndexedDB transaction rolls back too)
      const scratch = new Map<string, Map<string, unknown>>(stores.map((s) => [s, new Map(table(s))]));
      const t = (s: StoreName) => {
        if (!scratch.has(s)) throw new Error(`store ${s} is not part of this transaction`);
        return scratch.get(s) as Map<string, unknown>;
      };
      const api: Tx = {
        get: async (s, k) => structuredClone(t(s).get(k)) as any,
        getAll: async (s) => [...t(s).values()].map((v) => structuredClone(v)) as any,
        put: async (s, v) => { if (mode === 'r') throw new Error('read-only transaction'); t(s).set(keyOf(s, v), structuredClone(v)); },
        delete: async (s, k) => { if (mode === 'r') throw new Error('read-only transaction'); t(s).delete(k); },
        clear: async (s) => { if (mode === 'r') throw new Error('read-only transaction'); t(s).clear(); },
      };
      const out = await fn(api);
      if (mode === 'rw') for (const [s, m] of scratch) data[s] = m;
      return out;
    },
  };
}
