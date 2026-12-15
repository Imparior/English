// Session runner (pure): builds the queue with the planner, moves the cursor, adds the error wrap-up, finishes. The caller saves the
// returned session after EVERY task (resume).
import {
  type Attempt, type ContentIndex, type LearnerState, type Rnd, type SessionMinutes, type Task, planSession, planWrapup,
} from '../engine';
import type { StoredSession, TaskResult } from '../storage';
import { type DeviceCaps, isPlayable } from './task';

export function newSessionId(now: number): string {
  return `s${now.toString(36)}`;
}

export interface StartInput {
  content: ContentIndex;
  learner: LearnerState;
  minutes: SessionMinutes;
  now: number;
  rnd: Rnd;
  /** Without an English voice the listening task E is not planned. */
  caps?: DeviceCaps;
}

/** Plan a session. Tasks of modes the app cannot play yet (F, G, H) are dropped, so a 5-minute plan is made of A-E tasks only. */
export function startSession(i: StartInput): StoredSession {
  const id = newSessionId(i.now);
  const planned = planSession({ content: i.content, state: i.learner, minutes: i.minutes, now: i.now, rnd: i.rnd, sessionId: id });
  return {
    ...planned, queue: planned.queue.filter((t) => isPlayable(t.mode, i.caps)), cursor: 0,
    status: 'active', startedAt: i.now, results: [], wrapupAdded: false, attemptCounter: 0,
  };
}

export const currentTask = (s: StoredSession): Task | null => s.queue[s.cursor] ?? null;
export const isFinished = (s: StoredSession) => s.status !== 'active';
export const doneCount = (s: StoredSession) => Math.min(s.cursor, s.queue.length);

/** Seconds left by the planner's estimates (the "12:40" of the SessionBar). Unlimited sessions have no estimate. */
export function remainingSeconds(s: StoredSession): number | null {
  if (s.plannedMinutes === 'unlimited') return null;
  return s.queue.slice(s.cursor).reduce((a, t) => a + t.estSeconds, 0);
}

/** Record what happened with a task (attempt id, result, ladder move) WITHOUT moving the cursor: the learner is still looking at the review. */
export function recordTask(s: StoredSession, result: TaskResult): StoredSession {
  return {
    ...s, results: [...s.results.filter((r) => r.taskId !== result.taskId), result],
    attemptCounter: s.attemptCounter + (result.attemptId ? 1 : 0),
  };
}

/** True when the current task already has a recorded result (the app was closed on its review): it must not be asked twice. */
export const currentIsRecorded = (s: StoredSession): boolean => {
  const t = currentTask(s);
  return !!t && s.results.some((r) => r.taskId === t.id);
};

export interface MoveInput {
  session: StoredSession;
  now: number;
  content: ContentIndex;
  /** Learner state after the last task and the whole attempt log, for the wrap-up. */
  learner: LearnerState;
  attempts: Attempt[];
  rnd: Rnd;
  caps?: DeviceCaps;
}

/** Move to the next task; at the end of the queue add the error wrap-up once, then finish. */
export function moveNext(i: MoveInput): StoredSession {
  const s = i.session;
  let next: StoredSession = { ...s, cursor: s.cursor + 1 };
  if (next.cursor >= next.queue.length && !next.wrapupAdded) {
    const extra = planWrapup(
      { content: i.content, state: i.learner, minutes: s.plannedMinutes, now: i.now, rnd: i.rnd, sessionId: `${s.id}w` }, s,
      i.attempts.filter((a) => a.sessionId === s.id),
    ).filter((t) => isPlayable(t.mode, i.caps));
    next = { ...next, wrapupAdded: true, queue: [...next.queue, ...extra] };
  }
  if (next.cursor >= next.queue.length) next = { ...next, status: 'done', endedAt: i.now };
  return next;
}

/** End the session now (the learner chose to) and keep what was done. */
export const finishNow = (s: StoredSession, now: number): StoredSession => (s.status === 'active' ? { ...s, status: 'done', endedAt: now } : s);
/** "Начать заново": the old session stays in the log of sessions as abandoned. */
export const abandon = (s: StoredSession, now: number): StoredSession => (s.status === 'active' ? { ...s, status: 'abandoned', endedAt: now } : s);

/** Status word of a finished task for the SessionQueue rows. */
export function resultWord(r: TaskResult | undefined): { kind: 'pos' | 'neg' | 'acc' | 'mut'; word: string } | null {
  if (!r) return null;
  if (r.skipped) return { kind: 'mut', word: 'Пропущено' };
  if ((r.result ?? 0) <= 1) return { kind: 'neg', word: 'Ошибка' };
  if ((r.hints ?? 0) > 0) return { kind: 'acc', word: 'С подсказкой' };
  return { kind: 'pos', word: r.result === 3 ? 'Верно' : 'Верно' };
}
