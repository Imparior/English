// Weak spots (pure): constructions with errors in the last 30 days, plus the ones the engine flags as weak, most errors first.
import { type Attempt, type ContentIndex, DAY_MS, type LearnerState, isWeak, weakness } from '../engine';
import { plural, tagRu } from '../session';

export interface WeakTag { tag: string; ru: string; n: number }
export interface WeakRow {
  constructionId: string;
  pattern: string;
  meaningRu: string;
  /** "6 ошибок · форма глагола". */
  why: string;
  errors: number;
  tags: WeakTag[];
}

export function weakModel(i: { content: ContentIndex; learner: LearnerState; attempts: Attempt[]; now: number }): { rows: WeakRow[]; total: number } {
  const since = i.now - 30 * DAY_MS;
  const recent = i.attempts.filter((a) => a.phase !== 'learn' && a.phase !== 'diagnostic' && a.ts >= since);
  const ids = new Set<string>();
  for (const a of recent) if (a.result <= 1) ids.add(a.constructionId);
  for (const p of Object.values(i.learner.progress)) if (isWeak(p)) ids.add(p.constructionId);
  const rows = [...ids].filter((id) => i.content.byId.has(id)).map((id): WeakRow => {
    const c = i.content.byId.get(id)!;
    const mine = recent.filter((a) => a.constructionId === id);
    const errs = mine.filter((a) => a.result <= 1).length;
    const tags = new Map<string, number>();
    for (const a of mine) for (const t of a.errorTags) tags.set(t, (tags.get(t) ?? 0) + 1);
    const list = [...tags.entries()].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).map(([tag, n]) => ({ tag, ru: tagRu(tag), n }));
    const top = list[0];
    const unclean = mine.filter((a) => a.hints > 0 || a.result < 2).length;
    const head = errs > 0 ? `${errs} ${plural(errs, 'ошибка', 'ошибки', 'ошибок')}` : `${unclean} без чистого ответа`;
    return { constructionId: id, pattern: c.pattern, meaningRu: c.meaningRu, why: [head, top ? top.ru.toLowerCase() : ''].filter(Boolean).join(' · '), errors: errs, tags: list };
  });
  const w = (r: WeakRow) => { const p = i.learner.progress[r.constructionId]; return p ? weakness(p) : 0; };
  rows.sort((a, b) => b.errors - a.errors || w(b) - w(a) || (a.constructionId < b.constructionId ? -1 : 1));
  return { rows, total: rows.length };
}
