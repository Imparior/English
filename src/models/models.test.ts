import { describe, expect, it } from 'vitest';
import { pack } from '../content/data';
import { type Attempt, DAY_MS, applyAttempt, emptyLearner, indexContent, makeAttemptId, replayLog } from '../engine';
import type { StoredSession } from '../storage';
import { constructionModel, historyMonths, historyModel, libraryModel, minutesLabel, statsModel, weakModel } from './index';

const content = indexContent(pack);
const NOW = new Date(2026, 11, 15, 12, 0, 0).getTime();
const day = (n: number, h = 10) => new Date(2026, 11, 15 - n, h, 0, 0).getTime();
const CID = content.constructions[0]!.id;
const CID2 = content.constructions[1]!.id;

let n = 0;
const att = (o: Partial<Attempt> = {}): Attempt => {
  const ts = o.ts ?? day(0);
  return {
    id: makeAttemptId(ts, o.sessionId ?? 's1', n++), ts, sessionId: 's1', constructionId: CID, mode: 'B', track: 'produce', phase: 'check', hints: 0, result: 2, graded: 'auto', errorTags: [],
    latencyMs: 3000, durationMs: 60_000, difficulty: 2, attemptNo: 1, answerText: 'I used to run.', promptRu: 'Раньше я бегал.', ...o,
  };
};
const sess = (id: string, startedAt: number, o: Partial<StoredSession> = {}): StoredSession => ({
  id, plannedMinutes: 10, createdAt: startedAt, queue: [], cursor: 0, wrapupSeconds: 0, status: 'done', startedAt, endedAt: startedAt + 600_000, results: [], wrapupAdded: true, attemptCounter: 0, ...o,
});

// 5 days of checks: 4 days ago .. today, mixed tracks and results
function log(): Attempt[] {
  const out: Attempt[] = [];
  for (let d = 4; d >= 0; d--) {
    out.push(att({ ts: day(d), track: 'read', mode: 'A' }));
    out.push(att({ ts: day(d) + 1000, track: 'listen', mode: 'E', result: d === 2 ? 0 : 2 }));
    out.push(att({ ts: day(d) + 2000, result: d === 1 ? 1 : 3, errorTags: d === 1 ? ['verb-form'] : [], hints: d === 3 ? 1 : 0 }));
  }
  // older period: one week before the 7-day window
  out.push(att({ ts: day(9), track: 'read', mode: 'A', result: 0 }), att({ ts: day(10), track: 'read', mode: 'A', result: 2 }), att({ ts: day(10) + 1000, result: 2 }));
  return out.sort((a, b) => a.ts - b.ts);
}

describe('statsModel', () => {
  const learner = replayLog(log(), {}, NOW);
  const base = { content, learner, attempts: log(), sessions: [] as StoredSession[], now: NOW };

  it('indicators are counts "N из M" computed from the checks of the period', () => {
    const m = statsModel({ ...base, period: 'week' });
    const by = Object.fromEntries(m.indicators.map((r) => [r.key, r]));
    expect(m.indicators.map((r) => r.key)).toEqual(['passive', 'produce', 'speak', 'grammar', 'speed', 'noHint', 'retention']);
    // 5 days x (read + listen) = 10 passive checks, one listen miss
    expect(by.passive?.value).toBe('9 из 10');
    expect(by.produce?.value).toBe('4 из 5'); // the d=1 attempt has result 1
    expect(by.speak?.value).toBe('—');
    expect(by.grammar?.value).toBe('13 из 15'); // the listen miss and the result-1 attempt are not clean grammar
    expect(by.noHint?.value).toBe('14 из 15');
    expect(by.retention?.value).toBe('—');
    expect(by.speed?.value).toBe('3,0 с');
    for (const r of m.indicators) expect(r.value).not.toMatch(/%/);
  });

  it('compares with the previous period by counts and reports the change direction', () => {
    const m = statsModel({ ...base, period: 'week' });
    const passive = m.indicators.find((r) => r.key === 'passive')!;
    expect(passive.delta).toBe('было 1 из 2');
    expect(passive.deltaKind).toBe('pos'); // 0.9 vs 0.5
    expect(statsModel({ ...base, period: 'all' }).indicators[0]?.delta).toBe('');
  });

  it('all-time counts everything', () => {
    const m = statsModel({ ...base, period: 'all' });
    expect(m.indicators.find((r) => r.key === 'passive')?.value).toBe('10 из 12');
  });

  it('empty state: fewer than 3 days with checks', () => {
    expect(statsModel({ ...base, period: 'week' }).empty).toBe(false);
    const few = [att({ ts: day(0) }), att({ ts: day(1) })];
    expect(statsModel({ ...base, attempts: few, period: 'week' }).empty).toBe(true);
    expect(statsModel({ ...base, attempts: [], period: 'week' }).empty).toBe(true);
    // practice-only days are not checks
    expect(statsModel({ ...base, attempts: [0, 1, 2, 3].map((d) => att({ ts: day(d), phase: 'practice' })), period: 'week' }).empty).toBe(true);
  });

  it('unverified hint counts answers graded by templates or self', () => {
    const attempts = [...log(), att({ ts: day(0) + 5000, graded: 'ai', aiReview: { verdict: 'correct', reviewedAt: NOW } })];
    const m = statsModel({ ...base, attempts, period: 'week' });
    expect(m.unverified).toEqual({ count: 15, of: 16 });
    expect(statsModel({ ...base, attempts: [], period: 'week' }).unverified).toBeNull();
  });

  it('activity: 7 daily bars ending today, minutes summed per local day, quiet under 10 minutes', () => {
    const m = statsModel({ ...base, period: 'week' }).activity;
    expect(m.bars).toHaveLength(7);
    expect(m.bars[6]?.minutes).toBe(3); // three 60 s attempts today
    expect(m.bars[0]?.minutes).toBe(0);
    expect(m.bars[6]?.quiet).toBe(true);
    expect(m.totalMinutes).toBe(15);
    expect(m.totalLabel).toBe('15 мин');
    expect(m.ticks).toEqual([0, m.max / 2, m.max]);
    expect(statsModel({ ...base, period: 'month' }).activity.bars).toHaveLength(30);
    expect(minutesLabel(166)).toBe('2 ч 46 мин');
  });

  it('ladder distribution counts constructions by stage', () => {
    const l = emptyLearner();
    const m = statsModel({ ...base, learner: applyAttempt(l, att({ phase: 'learn', result: 2 })).state, period: 'week' }).ladder;
    expect(m.counts).toHaveLength(8);
    expect(m.counts.reduce((a, b) => a + b, 0)).toBe(1);
    expect(m.total).toBe(content.constructions.length);
    expect(m.introduced).toBe(1);
  });
});

describe('weakModel', () => {
  it('lists constructions with errors in 30 days, most errors first, with tag counts; ignores old errors and learn attempts', () => {
    const attempts = [
      att({ constructionId: CID, result: 0, errorTags: ['verb-form', 'article'], ts: day(1) }), att({ constructionId: CID, result: 1, errorTags: ['verb-form'], ts: day(2) }),
      att({ constructionId: CID2, result: 0, errorTags: ['tense'], ts: day(3) }),
      att({ constructionId: content.constructions[2]!.id, result: 0, ts: day(40) }),
      att({ constructionId: content.constructions[3]!.id, result: 0, phase: 'learn', ts: day(1) }),
    ];
    const w = weakModel({ content, learner: emptyLearner(), attempts, now: NOW });
    expect(w.rows.map((r) => r.constructionId)).toEqual([CID, CID2]);
    expect(w.rows[0]).toMatchObject({ errors: 2, why: '2 ошибки · форма глагола' });
    expect(w.rows[0]?.tags.map((t) => [t.tag, t.n])).toEqual([['verb-form', 2], ['article', 1]]);
    expect(w.total).toBe(2);
  });
  it('empty when nothing went wrong', () => expect(weakModel({ content, learner: emptyLearner(), attempts: log().filter((a) => a.result >= 2), now: NOW }).rows).toEqual([]));
});

describe('historyModel', () => {
  const sessions = [sess('s1', day(0, 9)), sess('s2', day(1, 9)), sess('old', new Date(2026, 10, 20, 9).getTime()), sess('empty', day(2)), sess('live', day(0, 11), { status: 'active' })];
  const attempts = [att({ sessionId: 's1' }), att({ sessionId: 's1', hints: 1 }), att({ sessionId: 's2' }), att({ sessionId: 'old', durationMs: 20 * 60_000 }), att({ sessionId: 'live' })];

  it('rows: finished sessions with attempts only, newest first, clean of tasks', () => {
    const h = historyModel({ sessions, attempts });
    expect(h.rows.map((r) => r.sessionId)).toEqual(['s1', 's2', 'old']);
    expect(h.rows[0]).toMatchObject({ sub: '2 мин · 2 задания', value: '1 из 2', title: 'Вт, 15 дек · 09:00' });
  });
  it('months group with count and total time, and the limit hides the rest', () => {
    const rows = historyModel({ sessions, attempts }).rows;
    const { months, hidden } = historyMonths(rows);
    expect(months.map((m) => [m.label, m.sessions, m.minutes])).toEqual([['ДЕКАБРЬ', 2, 3], ['НОЯБРЬ', 1, 20]]);
    expect(hidden).toBe(0);
    const cut = historyMonths(rows, 2);
    expect(cut.months).toHaveLength(1);
    expect(cut.hidden).toBe(1);
  });
});

describe('libraryModel', () => {
  const learner = replayLog(log(), {}, NOW);
  it('groups by unit in order and counts the filters', () => {
    const m = libraryModel({ content, learner, query: '', filter: 'all', now: NOW });
    expect(m.total).toBe(content.constructions.length);
    expect(m.shown).toBe(m.total);
    expect(m.groups.map((g) => g.unit)).toEqual([...new Set(content.constructions.map((c) => c.unit))].sort((a, b) => a - b));
    expect(m.counts.new).toBe(m.total - Object.keys(learner.progress).length);
    expect(m.firstId).toBe(m.groups[0]?.rows[0]?.id);
  });
  it('search matches the pattern and the Russian meaning, ignoring case and ё', () => {
    const c = content.constructions[0]!;
    const word = c.pattern.split(' ')[0]!.toUpperCase();
    expect(libraryModel({ content, learner, query: word, filter: 'all', now: NOW }).groups.flatMap((g) => g.rows).some((r) => r.id === c.id)).toBe(true);
    const ru = c.meaningRu.split(' ')[0]!;
    expect(libraryModel({ content, learner, query: ru, filter: 'all', now: NOW }).groups.flatMap((g) => g.rows).some((r) => r.id === c.id)).toBe(true);
    const none = libraryModel({ content, learner, query: 'subjunctive-zzz', filter: 'all', now: NOW });
    expect(none.shown).toBe(0);
    expect(none.groups).toEqual([]);
  });
  it('filters: new = no progress, due = a skill is due, next review label', () => {
    const m = libraryModel({ content, learner, query: '', filter: 'new', now: NOW });
    expect(m.groups.flatMap((g) => g.rows).every((r) => !r.introduced && r.next === 'новая')).toBe(true);
    const later = libraryModel({ content, learner, query: '', filter: 'due', now: NOW + 40 * DAY_MS });
    expect(later.shown).toBeGreaterThan(0);
    expect(later.groups[0]?.rows[0]?.next).toBe('сегодня');
    const soon = libraryModel({ content, learner, query: '', filter: 'all', now: NOW }).groups.flatMap((g) => g.rows).find((r) => r.id === CID);
    expect(soon?.introduced).toBe(true);
  });
});

describe('constructionModel', () => {
  it('has the construction, examples, 4 skills, confusables and the learner\'s exact answers, newest first', () => {
    const attempts = [att({ ts: day(2), answerText: '  I am used for run!  ' }), att({ ts: day(1), answerText: 'I used to run.', result: 3 }), att({ constructionId: CID2, answerText: 'other' })];
    const learner = replayLog(attempts, {}, NOW);
    const m = constructionModel({ content, learner, attempts, id: CID, now: NOW })!;
    expect(m.construction.id).toBe(CID);
    expect(m.skills.map((s) => s.track)).toEqual(['read', 'listen', 'produce', 'speak']);
    expect(m.skills[2]?.intervalDays).not.toBeNull();
    expect(m.skills[0]?.due).toBe('не начато');
    expect(m.recent.map((r) => r.answer)).toEqual(['I used to run.', '  I am used for run!  ']);
    expect(m.attemptsTotal).toBe(2);
    expect(m.examples.length).toBe((content.examplesOf.get(CID) ?? []).length);
  });
  it('unknown id gives null', () => expect(constructionModel({ content, learner: emptyLearner(), attempts: [], id: 'nope', now: NOW })).toBeNull());
});
