// Session summary (pure): what the Итоги screen shows, computed from the session, its attempts and the learner state after it.
import { type Attempt, type ContentIndex, type LearnerState, type Mode, MODES, isClean, stageOf } from '../engine';
import type { StoredSession } from '../storage';
import { dayStart, daysBetween, inDays, shortDate, weekdayShort } from './format';
import { tagRu } from './tags';

export interface SessionSummary {
  /** Tasks with an attempt (skipped ones do not count). */
  tasks: number;
  clean: number;
  minutes: number;
  byMode: { mode: Mode; n: number; clean: number }[];
  moves: { constructionId: string; pattern: string; from: number; to: number }[];
  errorTags: { tag: string; ru: string; n: number }[];
  upcoming: { label: string; count: number }[];
}

export function summarize(session: StoredSession, attempts: Attempt[], content: ContentIndex, learner: LearnerState, now: number): SessionSummary {
  const mine = attempts.filter((a) => a.sessionId === session.id);
  const byMode = MODES.map((mode) => {
    const xs = mine.filter((a) => a.mode === mode);
    return { mode, n: xs.length, clean: xs.filter(isClean).length };
  }).filter((m) => m.n > 0);
  const first = new Map<string, number>();
  const last = new Map<string, number>();
  for (const r of session.results) {
    const t = session.queue.find((q) => q.id === r.taskId);
    if (!t || r.levelFrom === undefined || r.levelTo === undefined) continue;
    if (!first.has(t.constructionId)) first.set(t.constructionId, r.levelFrom);
    last.set(t.constructionId, r.levelTo);
  }
  const moves = [...last.entries()]
    .map(([id, to]) => ({ constructionId: id, pattern: content.byId.get(id)?.pattern ?? id, from: first.get(id) ?? 0, to }))
    .filter((m) => m.to > m.from);
  const tagCount = new Map<string, number>();
  for (const a of mine) for (const t of a.errorTags) tagCount.set(t, (tagCount.get(t) ?? 0) + 1);
  const errorTags = [...tagCount.entries()].sort((a, b) => b[1] - a[1]).map(([tag, n]) => ({ tag, ru: tagRu(tag), n }));
  const ms = mine.reduce((s, a) => s + a.durationMs, 0);
  return {
    tasks: mine.length, clean: mine.filter(isClean).length, minutes: Math.max(1, Math.round(ms / 60000)), byMode, moves, errorTags,
    upcoming: upcomingReviews(learner, now),
  };
}

/** Reviews due in the next days: "Завтра 9", "Чт, 18 дек 6" (first three days that have any). */
export function upcomingReviews(learner: LearnerState, now: number): { label: string; count: number }[] {
  const byDay = new Map<number, number>();
  for (const s of Object.values(learner.skills)) {
    const d = daysBetween(now, s.due);
    if (d >= 1 && d <= 14) byDay.set(d, (byDay.get(d) ?? 0) + 1);
  }
  return [...byDay.entries()].sort((a, b) => a[0] - b[0]).slice(0, 3).map(([d, count]) => ({
    label: d === 1 ? 'Завтра' : `${weekdayShort(dayStart(now) + d * 86_400_000 + 43_200_000)}, ${shortDate(dayStart(now) + d * 86_400_000 + 43_200_000)}`, count,
  }));
}

export const stageNumber = (level: number) => stageOf({ level });
export { inDays };
