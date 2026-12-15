import { describe, expect, it } from 'vitest';
import { singleFlight } from './single-flight';

const gate = () => { let go!: (v?: unknown) => void; let fail!: (e: Error) => void; const p = new Promise((res, rej) => { go = res; fail = rej; }); return { p, go, fail }; };

describe('singleFlight (M1: double tap on Дальше)', () => {
  it('two taps 15 ms apart run the action once and both get the same result', async () => {
    const f = singleFlight<number>();
    const g = gate();
    let calls = 0;
    const act = async () => { calls++; await g.p; return 42; };
    const a = f.run(act);
    await new Promise((r) => setTimeout(r, 15));
    const b = f.run(act);
    expect(b).toBe(a);
    g.go();
    expect(await Promise.all([a, b])).toEqual([42, 42]);
    expect(await f.run(act)).toBe(42);
    expect(calls).toBe(1);
  });

  it('a failure is not remembered: the retry runs the action again', async () => {
    const f = singleFlight<string>();
    let calls = 0;
    await expect(f.run(async () => { calls++; throw new Error('QuotaExceededError'); })).rejects.toThrow('Quota');
    expect(f.done).toBe(false);
    expect(await f.run(async () => { calls++; return 'ok'; })).toBe('ok');
    expect(f.done).toBe(true);
    expect(calls).toBe(2);
  });

  it('a run that finishes after reset() does not mark the next task as done', async () => {
    const f = singleFlight<number>();
    const g = gate();
    const old = f.run(async () => { await g.p; return 1; });
    f.reset(); // the screen moved on while the old run was still going
    g.go();
    await old;
    expect(f.done).toBe(false);
    expect(await f.run(async () => 2)).toBe(2);
  });

  it('reset starts over for the next task', async () => {
    const f = singleFlight<number>();
    await f.run(async () => 1);
    f.reset();
    expect(await f.run(async () => 2)).toBe(2);
  });
});
