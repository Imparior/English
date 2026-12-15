import { describe, expect, it } from 'vitest';
import { idbBackend } from './idb';

/** A connection that never works but can be asked to fire `versionchange`, like a database another tab wants to upgrade. */
class FakeDb extends EventTarget {
  closed = false;
  close() { this.closed = true; }
  transaction(): never { throw new Error('fake: no transactions'); }
}

describe('idb connection reset (L3)', () => {
  it('reopens the database after versionchange instead of reusing the dead connection', async () => {
    const dbs: FakeDb[] = [];
    const backend = idbBackend(async () => { const d = new FakeDb(); dbs.push(d); return d as unknown as IDBDatabase; });
    await expect(backend.tx(['meta'], 'r', async () => 1)).rejects.toThrow('fake');
    await expect(backend.tx(['meta'], 'r', async () => 1)).rejects.toThrow('fake');
    expect(dbs).toHaveLength(1); // one shared connection
    dbs[0]!.dispatchEvent(new Event('versionchange'));
    await expect(backend.tx(['meta'], 'r', async () => 1)).rejects.toThrow('fake');
    expect(dbs).toHaveLength(2);
  });

  it('also reopens after a close event', async () => {
    const dbs: FakeDb[] = [];
    const backend = idbBackend(async () => { const d = new FakeDb(); dbs.push(d); return d as unknown as IDBDatabase; });
    await expect(backend.tx(['meta'], 'r', async () => 1)).rejects.toThrow();
    dbs[0]!.dispatchEvent(new Event('close'));
    await expect(backend.tx(['meta'], 'r', async () => 1)).rejects.toThrow();
    expect(dbs).toHaveLength(2);
  });
});
