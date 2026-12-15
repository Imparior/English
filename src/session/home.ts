// Home screen model (pure): plan rows, due / new counts, streak, week, weak spots, last session, which state to show.
import {
  type Attempt, type ContentIndex, type LearnerState, type Section, type SessionMinutes, isClean, isWeak, dueStates, sectionSeconds, unlockable, weakness,
} from '../engine';
import type { DiagnosticRecord, StoredSession } from '../storage';
import { dayStart, plural, shortDate, weekdayDate, weekdayShort } from './format';
import { summarize } from './summary';
import { tagRu } from './tags';

export type HomeState = 'plan' | 'first' | 'resume' | 'done' | 'unlimited';

export interface PlanRow { section: Section; icon: string; name: string; count?: string; minutes: string; soon?: boolean }
export interface WeakRow { constructionId: string; pattern: string; why: string }
export interface HomeModel {
  state: HomeState;
  minutes: SessionMinutes;
  plan: PlanRow[];
  dueCount: number;
  newCount: number;
  streak: number;
  week: { label: string; state: 'on' | 'today' | 'off' }[];
  weak: WeakRow[];
  weakTotal: number;
  last: { title: string; sub: string; sessionId: string } | null;
  resume: { done: number; total: number; leftMin: number } | null;
  today: { minutes: number; tasks: number } | null;
  hasDiagnostic: boolean;
}

/** Sections shown on the plan; voice sections are not playable yet (stage 8). */
const PLAN: { section: Section; icon: string; name: string; soon?: boolean }[] = [
  { section: 'review', icon: 'redo', name: 'Повторение' }, { section: 'new', icon: 'plus', name: 'Новое' }, { section: 'listening', icon: 'ear', name: 'Слух' },
  { section: 'production', icon: 'pen', name: 'Письменно' }, { section: 'shadowing', icon: 'speak', name: 'Шэдоуинг', soon: true },
  { section: 'freeVoice', icon: 'chat', name: 'Свободная речь', soon: true }, { section: 'wrapup', icon: 'target', name: 'Разбор ошибок' },
];

/** Consecutive days with at least one attempt, counted back from today (or from yesterday while today is still empty). */
export function streakDays(attempts: Attempt[], now: number): number {
  const days = new Set(attempts.map((a) => dayStart(a.ts)));
  let d = dayStart(now);
  if (!days.has(d)) d -= 86_400_000;
  let n = 0;
  while (days.has(d)) { n++; d = dayStart(d - 43_200_000); }
  return n;
}

export function weekStrip(attempts: Attempt[], now: number): HomeModel['week'] {
  const days = new Set(attempts.map((a) => dayStart(a.ts)));
  const today = dayStart(now);
  return Array.from({ length: 7 }, (_, i) => {
    const d = dayStart(today - (6 - i) * 86_400_000 + 43_200_000);
    return { label: weekdayShort(d), state: d === today ? 'today' : days.has(d) ? 'on' : 'off' } as const;
  });
}

export function weakRows(content: ContentIndex, learner: LearnerState, attempts: Attempt[], now: number, limit = 3): { rows: WeakRow[]; total: number } {
  const since = now - 30 * 86_400_000;
  const weak = Object.values(learner.progress).filter((p) => isWeak(p)).sort((a, b) => weakness(b) - weakness(a) || (a.constructionId < b.constructionId ? -1 : 1));
  const rows = weak.slice(0, limit).map((p): WeakRow => {
    const mine = attempts.filter((a) => a.constructionId === p.constructionId && a.ts >= since && !isClean(a));
    const tags = new Map<string, number>();
    for (const a of mine) for (const t of a.errorTags) tags.set(t, (tags.get(t) ?? 0) + 1);
    const top = [...tags.entries()].sort((a, b) => b[1] - a[1])[0];
    const errs = mine.filter((a) => a.result <= 1).length;
    const why = [errs > 0 ? `${errs} ${plural(errs, 'ошибка', 'ошибки', 'ошибок')}` : `${mine.length} без чистого ответа`, top ? tagRu(top[0]).toLowerCase() : ''].filter(Boolean).join(' · ');
    return { constructionId: p.constructionId, pattern: content.byId.get(p.constructionId)?.pattern ?? p.constructionId, why };
  });
  return { rows, total: weak.length };
}

export function homeModel(i: {
  content: ContentIndex; learner: LearnerState; attempts: Attempt[]; sessions: StoredSession[]; diagnostic: DiagnosticRecord | undefined;
  minutes: SessionMinutes; defaultMinutes: SessionMinutes; now: number;
}): HomeModel {
  const { content, learner, attempts, sessions, now } = i;
  const active = sessions.find((s) => s.status === 'active');
  const hasDiagnostic = !!i.diagnostic && !i.diagnostic.partial;
  const dueCount = dueStates(learner.skills, now).length;
  const newCount = unlockable(content, learner).length;
  const todayStart = dayStart(now);
  const doneToday = sessions.filter((s) => s.status === 'done' && s.startedAt >= todayStart);
  const todayMinutes = doneToday.reduce((m, s) => m + Math.max(1, Math.round(((s.endedAt ?? s.startedAt) - s.startedAt) / 60000)), 0);
  const planned = doneToday.reduce((m, s) => m + (s.plannedMinutes === 'unlimited' ? 1e6 : s.plannedMinutes), 0);
  const goal = i.defaultMinutes === 'unlimited' ? 1 : i.defaultMinutes;
  const lastDone = sessions.find((s) => s.status === 'done' && s.results.some((r) => !r.skipped));

  let state: HomeState = 'plan';
  if (active && active.cursor > 0) state = 'resume';
  else if (!hasDiagnostic && !active) state = 'first';
  else if (doneToday.length && planned >= goal) state = 'done';
  else if (i.minutes === 'unlimited') state = 'unlimited';

  const plan = PLAN.map((p): PlanRow => {
    const secs = sectionSeconds(i.minutes, p.section);
    return {
      section: p.section, icon: p.icon, name: p.name, soon: !!p.soon,
      minutes: p.soon ? 'скоро' : i.minutes === 'unlimited' ? '' : `${Math.max(1, Math.round(secs / 60))} мин`,
      ...(p.section === 'review' && dueCount > 0 ? { count: `${dueCount} ${plural(dueCount, 'карточка', 'карточки', 'карточек')}` } : {}),
      ...(p.section === 'new' && newCount > 0 ? { count: `${newCount} ${plural(newCount, 'конструкция', 'конструкции', 'конструкций')}` } : {}),
    };
  });
  const weak = weakRows(content, learner, attempts, now);
  const sum = lastDone ? summarize(lastDone, attempts, content, learner, now) : null;
  return {
    state, minutes: i.minutes, plan, dueCount, newCount, streak: streakDays(attempts, now), week: weekStrip(attempts, now), weak: weak.rows, weakTotal: weak.total,
    last: lastDone && sum ? {
      title: `${weekdayDate(lastDone.startedAt)} · ${sum.minutes} мин`, sessionId: lastDone.id,
      sub: `${sum.tasks} ${plural(sum.tasks, 'задание', 'задания', 'заданий')} · ${sum.clean} без подсказки`,
    } : null,
    resume: active ? { done: active.cursor, total: active.queue.length, leftMin: Math.max(1, Math.round(active.queue.slice(active.cursor).reduce((a, t) => a + t.estSeconds, 0) / 60)) } : null,
    today: doneToday.length ? { minutes: todayMinutes, tasks: doneToday.reduce((n, s) => n + s.results.filter((r) => !r.skipped).length, 0) } : null,
    hasDiagnostic,
  };
}
export { shortDate };
