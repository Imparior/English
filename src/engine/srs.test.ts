import { describe, expect, it } from 'vitest';
import { DAY_MS, type Result } from './types';
import { INTERVALS_DAYS, MAX_IDX, type SkillMap, dueStates, review } from './srs';

const T0 = 1_800_000_000_000;
const att = (ts: number, result: Result, hints = 0) => ({ constructionId: 'c1', track: 'produce' as const, result, hints, ts });

describe('srs', () => {
  it('intervals are 1,3,7,14,30,60 days', () => expect([...INTERVALS_DAYS]).toEqual([1, 3, 7, 14, 30, 60]));

  it('first attempt schedules 1 day, a failure counts as lapse', () => {
    const ok = review(undefined, att(T0, 2));
    expect(ok.state.intervalIdx).toBe(0);
    expect(ok.state.due).toBe(T0 + DAY_MS);
    expect(ok.first).toBe(true);
    expect(review(undefined, att(T0, 0)).state.lapses).toBe(1);
  });

  it('clean on-time reviews climb one level at a time up to 60 days', () => {
    let s = review(undefined, att(T0, 2)).state;
    const seen = [s.intervalIdx];
    for (let i = 0; i < 8; i++) {
      const o = review(s, att(s.due, 2));
      expect(o.moved).toBeLessThanOrEqual(1);
      s = o.state;
      seen.push(s.intervalIdx);
    }
    expect(seen).toEqual([0, 1, 2, 3, 4, 5, 5, 5, 5]);
    expect(s.due - s.last).toBe(60 * DAY_MS);
  });

  it('a hint keeps the level, a partial answer keeps it too', () => {
    const s0 = { ...review(undefined, att(T0, 2)).state, intervalIdx: 2, due: T0 };
    expect(review(s0, att(T0 + 1, 2, 1)).state.intervalIdx).toBe(2);
    expect(review(s0, att(T0 + 1, 1)).state.intervalIdx).toBe(2);
    expect(review(s0, att(T0 + 1, 2, 1)).state.streak).toBe(0);
  });

  it('a failure goes back 1 (short intervals) or 2 (long intervals), never below 0', () => {
    const at = (idx: number) => ({ ...review(undefined, att(T0, 2)).state, intervalIdx: idx, due: T0 });
    expect(review(at(2), att(T0, 0)).state.intervalIdx).toBe(1);
    expect(review(at(5), att(T0, 0)).state.intervalIdx).toBe(3);
    expect(review(at(0), att(T0, 0)).state.intervalIdx).toBe(0);
    expect(review(at(4), att(T0, 0)).state.lapses).toBe(1);
  });

  it('three clean easy results in a row skip one interval, once', () => {
    let s = review(undefined, att(T0, 3)).state;
    const moves: number[] = [];
    for (let i = 0; i < 3; i++) {
      const o = review(s, att(s.due, 3));
      moves.push(o.moved);
      s = o.state;
    }
    expect(moves).toEqual([1, 2, 1]); // easy x3 in a row (first attempt included) -> skip once, streak is used up
    expect(s.intervalIdx).toBe(4);
    expect(Math.max(...moves)).toBeLessThanOrEqual(2);
  });

  it('an early review cannot advance and does not postpone the due date', () => {
    const s0 = review(undefined, att(T0, 2)).state;
    const o = review(s0, att(T0 + 1000, 2));
    expect(o.early).toBe(true);
    expect(o.moved).toBe(0);
    expect(o.state.due).toBe(s0.due);
    expect(o.state.streak).toBe(2);
    // but an early failure still goes back
    const s1 = { ...s0, intervalIdx: 3, due: T0 + 10 * DAY_MS };
    expect(review(s1, att(T0 + DAY_MS, 0)).state.intervalIdx).toBe(1);
  });

  it('idx stays within range for random sequences', () => {
    let s = review(undefined, att(T0, 2)).state;
    let t = T0;
    let x = 12345;
    for (let i = 0; i < 500; i++) {
      x = (x * 1103515245 + 12345) & 0x7fffffff;
      t = s.due + (x % 3 === 0 ? -1000 : 1000);
      const o = review(s, att(t, (x >> 4) % 4 as Result, (x >> 8) % 2));
      expect(o.state.intervalIdx).toBeGreaterThanOrEqual(0);
      expect(o.state.intervalIdx).toBeLessThanOrEqual(MAX_IDX);
      expect(o.moved).toBeLessThanOrEqual(o.skipped ? 2 : 1);
      expect(o.moved).toBeGreaterThanOrEqual(-2);
      s = o.state;
    }
  });

  it('dueStates lists only due states, most overdue first', () => {
    const mk = (id: string, due: number, idx: number) => ({ constructionId: id, track: 'read' as const, intervalIdx: idx, due, streak: 0, lapses: 0, last: 0, reps: 1, easy: 0 });
    const skills: SkillMap = { 'a|read': mk('a', T0 - DAY_MS, 0), 'b|read': mk('b', T0 - 2 * DAY_MS, 4), 'c|read': mk('c', T0 + 1, 0) };
    expect(dueStates(skills, T0).map((s) => s.constructionId)).toEqual(['a', 'b']);
  });
});
