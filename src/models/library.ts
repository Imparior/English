// Library (pure): constructions grouped by unit, with the ladder stage and the next review per construction, a search and five filters.
import type { Construction } from '../content';
import { type ContentIndex, type LearnerState, dueStates, isOwned, isWeak, stageOf } from '../engine';
import { inDays } from '../session';

export type LibFilter = 'all' | 'due' | 'weak' | 'new' | 'done';
export const FILTER_LABELS: Record<LibFilter, string> = { all: 'Все', due: 'К повторению', weak: 'Слабые', new: 'Новые', done: 'Освоены' };

export interface LibRow {
  id: string;
  pattern: string;
  meaningRu: string;
  unit: number;
  /** Ladder stage 1..8 (1 for a construction nobody has touched yet). */
  stage: number;
  introduced: boolean;
  due: boolean;
  weak: boolean;
  owned: boolean;
  /** "сегодня", "завтра", "через 3 дня", "новая" or "". */
  next: string;
}
export interface LibGroup { unit: number; rows: LibRow[] }
export interface LibModel {
  groups: LibGroup[];
  /** Rows shown (after search and filter). */
  shown: number;
  total: number;
  counts: Record<LibFilter, number>;
  /** First row id of the first group (the list | detail layout always has one picked). */
  firstId: string | null;
}

const norm = (s: string) => s.toLowerCase().replace(/ё/g, 'е').replace(/\s+/g, ' ').trim();

export function libRow(c: Construction, learner: LearnerState, now: number): LibRow {
  const p = learner.progress[c.id];
  const skills = Object.values(learner.skills).filter((s) => s.constructionId === c.id);
  const nextDue = skills.length ? Math.min(...skills.map((s) => s.due)) : null;
  const due = nextDue !== null && nextDue <= now;
  return {
    id: c.id, pattern: c.pattern, meaningRu: c.meaningRu, unit: c.unit, stage: p ? stageOf(p) : 1, introduced: !!p, due,
    weak: !!p && isWeak(p), owned: !!p && isOwned(p),
    next: !p ? 'новая' : nextDue === null ? '' : due ? 'сегодня' : inDays(nextDue, now),
  };
}

export function libraryModel(i: { content: ContentIndex; learner: LearnerState; query: string; filter: LibFilter; now: number }): LibModel {
  const all = i.content.constructions.map((c) => libRow(c, i.learner, i.now));
  const q = norm(i.query);
  const hit = (r: LibRow) => !q || norm(r.pattern).includes(q) || norm(r.meaningRu).includes(q) || r.id.includes(q);
  const pass: Record<LibFilter, (r: LibRow) => boolean> = { all: () => true, due: (r) => r.due, weak: (r) => r.weak, new: (r) => !r.introduced, done: (r) => r.owned };
  const counts = { all: all.length, due: all.filter(pass.due).length, weak: all.filter(pass.weak).length, new: all.filter(pass.new).length, done: all.filter(pass.done).length };
  const rows = all.filter((r) => hit(r) && pass[i.filter](r));
  const byUnit = new Map<number, LibRow[]>();
  for (const r of rows) { const l = byUnit.get(r.unit); if (l) l.push(r); else byUnit.set(r.unit, [r]); }
  const groups = [...byUnit.entries()].sort((a, b) => a[0] - b[0]).map(([unit, rs]) => ({ unit, rows: rs }));
  return { groups, shown: rows.length, total: all.length, counts, firstId: groups[0]?.rows[0]?.id ?? null };
}

// ---- Dueness helper shared with the badge ---------------------------------------------------------------------------------------
export const dueCount = (learner: LearnerState, now: number) => new Set(dueStates(learner.skills, now).map((s) => s.constructionId)).size;
