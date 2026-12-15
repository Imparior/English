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
  let gen = 0;
  return {
    run(fn) {
      if (value) return Promise.resolve(value.v);
      if (inflight) return inflight;
      const mine = gen;
      // a run that finishes after `reset()` (the screen already moved to the next task) must not mark the NEW task as done
      const p: Promise<T> = fn().then(
        (v) => { if (mine === gen) { value = { v }; inflight = null; } return v; },
        (e: unknown) => { if (mine === gen && inflight === p) inflight = null; throw e; },
      );
      inflight = p;
      return p;
    },
    reset() { gen++; inflight = null; value = null; },
    get done() { return value !== null; },
  };
}
