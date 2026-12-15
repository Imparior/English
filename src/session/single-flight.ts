// "Do it once" for an async action that a double tap can start twice (M1): while it runs every caller gets the SAME promise,
// after it succeeded every caller gets its value without running it again, after it failed the next call runs it again (retry).
export interface SingleFlight<T> {
  run(fn: () => Promise<T>): Promise<T>;
  /** Forget the value and the running promise (a new task starts). */
  reset(): void;
  readonly done: boolean;
}

export function singleFlight<T>(): SingleFlight<T> {
  let inflight: Promise<T> | null = null;
  let value: { v: T } | null = null;
  return {
    run(fn) {
      if (value) return Promise.resolve(value.v);
      if (inflight) return inflight;
      const p: Promise<T> = fn().then(
        (v) => { value = { v }; inflight = null; return v; },
        (e: unknown) => { if (inflight === p) inflight = null; throw e; },
      );
      inflight = p;
      return p;
    },
    reset() { inflight = null; value = null; },
    get done() { return value !== null; },
  };
}
