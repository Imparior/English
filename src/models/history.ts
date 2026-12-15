// History (pure): finished sessions grouped by month. A session without any attempt is not shown.
import { type Attempt, isClean } from '../engine';
import { clock, plural, weekdayShort } from '../session';
import type { StoredSession } from '../storage';

export interface HistoryRow {
  sessionId: string;
  /** "Пн, 15 дек · 09:20" */
  title: string;
  /** "20 мин · 18 заданий" */
  sub: string;
  value: string;
  startedAt: number;
  tasks: number;
  clean: number;
  minutes: number;
}
export interface HistoryMonth { key: string; label: string; sessions: number; minutes: number; rows: HistoryRow[] }

const MONTHS = ['ЯНВАРЬ', 'ФЕВРАЛЬ', 'МАРТ', 'АПРЕЛЬ', 'МАЙ', 'ИЮНЬ', 'ИЮЛЬ', 'АВГУСТ', 'СЕНТЯБРЬ', 'ОКТЯБРЬ', 'НОЯБРЬ', 'ДЕКАБРЬ'];
const SHORT = ['янв', 'фев', 'мар', 'апр', 'мая', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек'];

export function historyRows(i: { sessions: StoredSession[]; attempts: Attempt[] }): HistoryRow[] {
  const by = new Map<string, Attempt[]>();
  for (const a of i.attempts) { const l = by.get(a.sessionId); if (l) l.push(a); else by.set(a.sessionId, [a]); }
  return i.sessions
    .filter((s) => s.status !== 'active' && (by.get(s.id)?.length ?? 0) > 0)
    .sort((a, b) => b.startedAt - a.startedAt)
    .map((s): HistoryRow => {
      const xs = by.get(s.id) as Attempt[];
      const minutes = Math.max(1, Math.round(xs.reduce((n, a) => n + a.durationMs, 0) / 60_000));
      const clean = xs.filter(isClean).length;
      const d = new Date(s.startedAt);
      return {
        sessionId: s.id, startedAt: s.startedAt, tasks: xs.length, clean, minutes,
        title: `${weekdayShort(s.startedAt)}, ${d.getDate()} ${SHORT[d.getMonth()]} · ${clock(s.startedAt)}`,
        sub: `${minutes} мин · ${xs.length} ${plural(xs.length, 'задание', 'задания', 'заданий')}`,
        value: `${clean} из ${xs.length}`,
      };
    });
}

export function historyModel(i: { sessions: StoredSession[]; attempts: Attempt[] }): { rows: HistoryRow[]; total: number } {
  const rows = historyRows(i);
  return { rows, total: rows.length };
}

/** Rows grouped by calendar month, newest first. `limit` cuts the list by session count (the "Показать ещё" button raises it). */
export function historyMonths(rows: HistoryRow[], limit = Infinity): { months: HistoryMonth[]; hidden: number } {
  const months: HistoryMonth[] = [];
  const all = new Map<string, HistoryRow[]>();
  for (const r of rows) { const d = new Date(r.startedAt); const k = `${d.getFullYear()}-${String(d.getMonth()).padStart(2, '0')}`; const l = all.get(k); if (l) l.push(r); else all.set(k, [r]); }
  let shown = 0;
  for (const [key, list] of all) {
    const take = list.slice(0, Math.max(0, limit - shown));
    shown += take.length;
    if (!take.length) continue;
    const m = Number(key.slice(5));
    months.push({ key, label: MONTHS[m] as string, sessions: list.length, minutes: list.reduce((n, r) => n + r.minutes, 0), rows: take });
  }
  return { months, hidden: Math.max(0, rows.length - shown) };
}
