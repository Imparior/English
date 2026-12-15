// IndexedDB backend. One shared connection; migrations run in `onupgradeneeded`.
import { type Backend, MIGRATIONS, type Migration, type StoreName, type Tx, type UpgradeCtx, SCHEMA_VERSION, runMigrations } from './backend';

export const DB_NAME = 'english-trainer';

function upgradeCtx(db: IDBDatabase, txn: IDBTransaction): UpgradeCtx {
  return {
    hasStore: (n) => db.objectStoreNames.contains(n),
    createStore(name, def) {
      const s = db.createObjectStore(name, { keyPath: def.keyPath });
      for (const i of def.indexes ?? []) s.createIndex(i.name, i.keyPath);
    },
    mapAll(store, fn) {
      const req = txn.objectStore(store).openCursor();
      req.onsuccess = () => {
        const cur = req.result;
        if (!cur) return;
        cur.update(fn(cur.value));
        cur.continue();
      };
    },
  };
}

/** Window event the app listens to: the database was closed under this tab (a newer version opened in another tab). */
export const DB_STALE_EVENT = 'et-db-stale';
function announceStale() {
  if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') window.dispatchEvent(new Event(DB_STALE_EVENT));
}

export function openIdb(name = DB_NAME, migrations: Migration[] = MIGRATIONS): Promise<IDBDatabase> {
  const version = Math.max(...migrations.map((m) => m.to));
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, version);
    req.onupgradeneeded = (e) => runMigrations(upgradeCtx(req.result, req.transaction as IDBTransaction), e.oldVersion, migrations);
    req.onsuccess = () => {
      const db = req.result;
      // another tab opened a newer version: let it upgrade, and tell the app this tab has to be reloaded
      db.onversionchange = () => { db.close(); announceStale(); };
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB upgrade is blocked by another tab'));
  });
}

const wrap = <T>(r: IDBRequest<T>) => new Promise<T>((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

export function idbBackend(open: () => Promise<IDBDatabase>): Backend {
  let conn: Promise<IDBDatabase> | null = null;
  const db = () => {
    // An explicit `close()` (the versionchange handler) fires no `close` event, so the cached connection is dropped on `versionchange` too.
    conn ??= open().then((d) => {
      const drop = () => { conn = null; };
      d.addEventListener('close', drop);
      d.addEventListener('versionchange', drop);
      return d;
    }, (e) => { conn = null; throw e; });
    return conn;
  };
  return {
    async tx(stores, mode, fn) {
      const d = await db();
      const t = d.transaction(stores, mode === 'rw' ? 'readwrite' : 'readonly');
      const done = new Promise<void>((res, rej) => { t.oncomplete = () => res(); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error ?? new Error('transaction aborted')); });
      const api: Tx = {
        get: (s: StoreName, k: string) => wrap(t.objectStore(s).get(k)) as Promise<any>,
        getAll: (s: StoreName) => wrap(t.objectStore(s).getAll()) as Promise<any>,
        put: (s: StoreName, v: unknown) => wrap(t.objectStore(s).put(v)).then(() => undefined),
        delete: (s: StoreName, k: string) => wrap(t.objectStore(s).delete(k)).then(() => undefined),
        clear: (s: StoreName) => wrap(t.objectStore(s).clear()).then(() => undefined),
      };
      try {
        const out = await fn(api);
        await done;
        return out;
      } catch (e) {
        try { t.abort(); } catch { /* already finished */ }
        done.catch(() => undefined);
        throw e;
      }
    },
  };
}

export const defaultBackend: Backend = idbBackend(() => openIdb());
export { SCHEMA_VERSION };
