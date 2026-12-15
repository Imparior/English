// Storage backend abstraction: repos talk to `Backend`, never to IndexedDB directly.
// Two implementations: `idbBackend` (browser) and `memoryBackend` (tests, same migrations).

export const STORE_NAMES = ['recordings', 'attempts', 'sessions', 'progress', 'skills', 'seen', 'meta'] as const;
export type StoreName = (typeof STORE_NAMES)[number];

export interface Tx {
  get<T>(store: StoreName, key: string): Promise<T | undefined>;
  getAll<T>(store: StoreName): Promise<T[]>;
  put(store: StoreName, value: unknown): Promise<void>;
  delete(store: StoreName, key: string): Promise<void>;
  clear(store: StoreName): Promise<void>;
}

export interface Backend {
  /** Run `fn` in one transaction over `stores`. Inside `fn` only await calls on `tx` (an IndexedDB transaction ends when the microtask queue is empty). */
  tx<T>(stores: StoreName[], mode: 'r' | 'rw', fn: (tx: Tx) => Promise<T>): Promise<T>;
}

// ---- schema + migrations --------------------------------------------------------------------------------------

export interface StoreDef {
  keyPath: string;
  indexes?: { name: string; keyPath: string }[];
}

/** What a migration may do while the database is being upgraded. */
export interface UpgradeCtx {
  hasStore(name: string): boolean;
  createStore(name: string, def: StoreDef): void;
  /** Rewrite every record of a store (return the new value). Runs inside the upgrade transaction. */
  mapAll(store: string, fn: (value: any) => unknown): void;
}

export interface Migration {
  /** Version the database has after this migration ran. Versions are consecutive: 1, 2, 3 ... */
  to: number;
  name: string;
  up(ctx: UpgradeCtx): void;
}

const ATTEMPT_INDEXES = [{ name: 'ts', keyPath: 'ts' }, { name: 'sessionId', keyPath: 'sessionId' }, { name: 'constructionId', keyPath: 'constructionId' }];

/**
 * v1: recordings (stage 1).
 * v2: learner state (progress, skills, seen), full attempt log, sessions, meta (settings, diagnostic). Stage 7.
 * Add the next migration here, bump nothing else: `SCHEMA_VERSION` follows the list.
 */
export const MIGRATIONS: Migration[] = [
  { to: 1, name: 'recordings', up: (c) => { if (!c.hasStore('recordings')) c.createStore('recordings', { keyPath: 'id' }); } },
  {
    to: 2, name: 'learner, attempts, sessions, meta',
    up: (c) => {
      if (!c.hasStore('attempts')) c.createStore('attempts', { keyPath: 'id', indexes: ATTEMPT_INDEXES });
      if (!c.hasStore('sessions')) c.createStore('sessions', { keyPath: 'id', indexes: [{ name: 'startedAt', keyPath: 'startedAt' }] });
      if (!c.hasStore('progress')) c.createStore('progress', { keyPath: 'constructionId' });
      if (!c.hasStore('skills')) c.createStore('skills', { keyPath: 'key' });
      if (!c.hasStore('seen')) c.createStore('seen', { keyPath: 'id' });
      if (!c.hasStore('meta')) c.createStore('meta', { keyPath: 'key' });
    },
  },
];
export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1]!.to;

/** Run the migrations a database at `from` still needs. */
export function runMigrations(ctx: UpgradeCtx, from: number, list: Migration[] = MIGRATIONS): number {
  let v = from;
  for (const m of [...list].sort((a, b) => a.to - b.to)) {
    if (m.to > v) { m.up(ctx); v = m.to; }
  }
  return v;
}
