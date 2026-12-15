// Stats screen model (pure): the 7 indicators as counts ("41 из 48", never an invented percent), activity bars, ladder distribution,
// weak spots, last sessions. Everything is computed from the attempt log of the chosen period; callers pass `now`.
import { type Attempt, type ContentIndex, DAY_MS, type LearnerState, STAGES, isPass, stageOf } from '../engine';
import { dayStart, decimal, plural } from '../session';
import { aggregate, median } from '../stats';
import type { StoredSession } from '../storage';
import { type HistoryRow, historyModel } from './history';
import { type WeakRow, weakModel } from './weak';

export type Period = 'week' | 'month' | 'all';
export const PERIOD_DAYS: Record<Period, number | null> = { week: 7, month: 30, all: null };
export const PERIOD_ITEMS: { value: Period; label: string }[] = [{ value: 'week', label: '7 дней' }, { value: 'month', label: '30 дней' }, { value: 'all', label: 'Всё время' }];
/** Fewer distinct days with checks than this: the screen says "too little data" instead of showing numbers. */
export const MIN_CHECK_DAYS = 3;

export interface IndicatorRow {
  key: 'passive' | 'produce' | 'speak' | 'grammar' | 'speed' | 'noHint' | 'retention';
  title: string;
  sub: string;
  /** "41 из 48", "1,9 с" or "—" when there is nothing to count. */
  value: string;
  /** Previous period for comparison ("было 38 из 50"); empty when there is none. */
  delta: string;
  deltaKind: 'pos' | 'neg' | 'mut';
  /** Points for the sparkline (higher = better), null when fewer than two buckets have data. */
  spark: number[] | null;
  n: number;
}

export interface ActivityBar { label: string; minutes: number; quiet: boolean }
export interface StatsModel {
  period: Period;
  /** Fewer than MIN_CHECK_DAYS days with checks in the whole log. */
  empty: boolean;
  indicators: IndicatorRow[];
  /** "12 ответов ещё не проверено AI" hint: counts in the period, null when nothing was graded. */
  unverified: { count: number; of: number } | null;
  activity: { bars: ActivityBar[]; totalMinutes: number; totalLabel: string; max: number; ticks: number[]; note: string };
  /** Constructions per ladder stage 1..8 (those with progress). */
  ladder: { counts: number[]; names: string[]; introduced: number; total: number };
  weak: { rows: WeakRow[]; total: number };
  history: { rows: HistoryRow[]; total: number };
}

const isCheck = (a: Attempt) => a.phase === 'check' || a.phase === 'delayed';
const nonLearn = (a: Attempt) => a.phase !== 'learn' && a.phase !== 'diagnostic';
const within = (as: Attempt[], from: number, to: number) => as.filter((a) => a.ts >= from && a.ts < to);

/** "2 ч 46 мин" / "35 мин" / "0 мин". */
export function minutesLabel(min: number): string {
  const m = Math.round(min);
  return m >= 60 ? `${Math.floor(m / 60)} ч${m % 60 ? ` ${m % 60} мин` : ''}` : `${m} мин`;
}

interface Def {
  key: IndicatorRow['key'];
  title: string;
  sub: string;
  /** The attempts this indicator counts. */
  base: (a: Attempt) => boolean;
  good: (a: Attempt) => boolean;
}
const DEFS: Def[] = [
  { key: 'passive', title: 'Понимание', sub: 'чтение и слух · проверки', base: (a) => isCheck(a) && (a.track === 'read' || a.track === 'listen'), good: isPass },
  { key: 'produce', title: 'Письменно', sub: 'перевод, конструкции, трансформации', base: (a) => isCheck(a) && a.track === 'produce', good: isPass },
  { key: 'speak', title: 'Речь', sub: 'шэдоуинг, ответы, свободная речь', base: (a) => isCheck(a) && a.track === 'speak', good: isPass },
  { key: 'grammar', title: 'Грамматика', sub: 'попытки без грамматических ошибок', base: nonLearn, good: (a) => a.errorTags.length === 0 && a.result >= 2 },
  { key: 'noHint', title: 'Без подсказок', sub: 'попытки без подсказки', base: nonLearn, good: (a) => a.hints === 0 },
  { key: 'retention', title: 'Удержание', sub: 'отложенные проверки через 3+ дня', base: (a) => a.phase === 'delayed', good: isPass },
];
const count = (as: Attempt[], d: Def) => { const b = as.filter(d.base); return { n: b.length, pass: b.filter(d.good).length }; };
const fmt = (c: { n: number; pass: number }) => (c.n ? `${c.pass} из ${c.n}` : '—');
const speedOf = (as: Attempt[]) => median(as.filter((a) => nonLearn(a) && isPass(a) && a.latencyMs > 0).map((a) => a.latencyMs));
const sec = (ms: number) => `${decimal(ms / 1000)} с`;

/** Up to 7 points of ratio per equal slice of the window (empty slices are skipped); null when fewer than 2 points. */
function sparkOf(as: Attempt[], from: number, to: number, value: (xs: Attempt[]) => number | null): number[] | null {
  const step = (to - from) / 7;
  const pts: number[] = [];
  for (let i = 0; i < 7; i++) {
    const v = value(within(as, from + i * step, i === 6 ? to + 1 : from + (i + 1) * step));
    if (v !== null) pts.push(v);
  }
  return pts.length >= 2 ? pts : null;
}

function indicatorRows(log: Attempt[], period: Period, now: number): IndicatorRow[] {
  const days = PERIOD_DAYS[period];
  const first = log.length ? (log[0] as Attempt).ts : now;
  const from = days === null ? first : now - days * DAY_MS;
  const cur = within(log, from, now + 1);
  const prev = days === null ? [] : within(log, from - days * DAY_MS, from);
  const rows: IndicatorRow[] = DEFS.map((d) => {
    const c = count(cur, d);
    const p = count(prev, d);
    const ratio = (x: { n: number; pass: number }) => (x.n ? x.pass / x.n : null);
    const r = ratio(c);
    const pr = ratio(p);
    const diff = r !== null && pr !== null ? r - pr : 0;
    return {
      key: d.key, title: d.title, sub: d.sub, value: fmt(c), n: c.n,
      delta: p.n ? `было ${fmt(p)}` : '', deltaKind: !p.n || Math.abs(diff) < 0.02 ? 'mut' : diff > 0 ? 'pos' : 'neg',
      spark: sparkOf(cur, from, now, (xs) => ratio(count(xs, d))),
    };
  });
  const ms = speedOf(cur);
  const pms = speedOf(prev);
  const speed: IndicatorRow = {
    key: 'speed', title: 'Скорость', sub: 'медиана до первого слова', value: ms === null ? '—' : sec(ms), n: cur.filter(nonLearn).length,
    delta: pms !== null ? `было ${sec(pms)}` : '', deltaKind: ms === null || pms === null || Math.abs(ms - pms) < pms * 0.05 ? 'mut' : ms < pms ? 'pos' : 'neg',
    // shorter is better, so the line goes up when the time goes down
    spark: sparkOf(cur, from, now, (xs) => { const m = speedOf(xs); return m === null ? null : -m; }),
  };
  // order of the mockup: Понимание, Письменно, Речь, Грамматика, Скорость, Без подсказок, Удержание
  const by = new Map(rows.map((r) => [r.key, r]));
  return (['passive', 'produce', 'speak', 'grammar'] as const).map((k) => by.get(k) as IndicatorRow).concat(speed, by.get('noHint') as IndicatorRow, by.get('retention') as IndicatorRow);
}

function niceMax(v: number): number {
  return [15, 30, 60, 120, 240, 480, 960].find((m) => m >= v) ?? Math.ceil(v / 60) * 60;
}

function activityOf(log: Attempt[], period: Period, now: number): StatsModel['activity'] {
  const today = dayStart(now);
  const dayAt = (back: number) => dayStart(today - back * DAY_MS + DAY_MS / 2);
  const firstDay = log.length ? dayStart((log[0] as Attempt).ts) : today;
  const spanDays = Math.round((today - firstDay) / DAY_MS) + 1;
  const daily = period === 'week' || (period === 'all' && spanDays <= 30);
  const nDaily = period === 'week' ? 7 : period === 'month' ? 30 : Math.max(7, spanDays);
  const bars: ActivityBar[] = [];
  const minutesIn = (from: number, to: number) => log.filter((a) => a.ts >= from && a.ts < to).reduce((s, a) => s + a.durationMs, 0) / 60_000;
  if (period === 'week' || period === 'month' || daily) {
    for (let i = nDaily - 1; i >= 0; i--) {
      const d = dayAt(i);
      const m = minutesIn(d, dayStart(d + 1.5 * DAY_MS));
      const date = new Date(d);
      const label = period === 'week' || nDaily <= 7 ? ['Вс', 'Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб'][date.getDay()] as string : i % 7 === 0 ? String(date.getDate()) : '';
      bars.push({ label, minutes: Math.round(m * 10) / 10, quiet: m < 10 });
    }
  } else {
    const nWeeks = Math.min(26, Math.ceil(spanDays / 7));
    for (let w = nWeeks - 1; w >= 0; w--) {
      const to = dayStart(dayAt(w * 7) + 1.5 * DAY_MS);
      const from = dayAt(w * 7 + 6);
      const m = minutesIn(from, to);
      bars.push({ label: w % 4 === 0 ? String(new Date(from).getDate()) : '', minutes: Math.round(m * 10) / 10, quiet: false });
    }
  }
  const total = bars.reduce((s, b) => s + b.minutes, 0);
  const max = niceMax(Math.max(0, ...bars.map((b) => b.minutes)));
  return {
    bars, totalMinutes: total, totalLabel: minutesLabel(total), max, ticks: [0, max / 2, max],
    note: daily ? 'Минуты по дням. Серым: меньше 10 минут.' : 'Минуты по неделям.',
  };
}

export function statsModel(i: { content: ContentIndex; learner: LearnerState; attempts: Attempt[]; sessions: StoredSession[]; period: Period; now: number }): StatsModel {
  const log = [...i.attempts].sort((a, b) => a.ts - b.ts);
  const checkDays = new Set(log.filter(isCheck).map((a) => dayStart(a.ts))).size;
  const days = PERIOD_DAYS[i.period];
  const inPeriod = days === null ? log : log.filter((a) => a.ts >= i.now - days * DAY_MS);
  const ver = aggregate(inPeriod, { now: i.now }).indicators.verification;
  const counts = Array.from({ length: 8 }, () => 0);
  const introduced = Object.values(i.learner.progress);
  for (const p of introduced) counts[stageOf(p) - 1] = (counts[stageOf(p) - 1] ?? 0) + 1;
  const weak = weakModel({ content: i.content, learner: i.learner, attempts: log, now: i.now });
  const hist = historyModel({ sessions: i.sessions, attempts: log });
  return {
    period: i.period, empty: checkDays < MIN_CHECK_DAYS,
    indicators: indicatorRows(log, i.period, i.now),
    unverified: ver.n > 0 && ver.templateOrSelf > 0 ? { count: ver.templateOrSelf, of: ver.n } : null,
    activity: activityOf(log, i.period, i.now),
    ladder: { counts, names: STAGES.map((s) => s.ru.replace(/^./, (c) => c.toUpperCase())), introduced: introduced.length, total: i.content.constructions.length },
    weak: { rows: weak.rows.slice(0, 3), total: weak.total },
    history: { rows: hist.rows.slice(0, 4), total: hist.total },
  };
}

export const answersWord = (n: number) => plural(n, 'ответ', 'ответа', 'ответов');
