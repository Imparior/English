// Construction detail (pure): explanation, pitfall, examples, ladder stage, the four skills, confusable constructions, recent attempts.
import type { Construction, Example } from '../content';
import { type Attempt, type ContentIndex, INTERVALS_DAYS, type LearnerState, STAGES, TRACKS, type Track, skillKey } from '../engine';
import { clock, inDays, weekdayDate } from '../session';
import { type LibRow, libRow } from './library';

export const TRACK_META: Record<Track, { name: string; modes: string }> = {
  read: { name: 'Чтение', modes: 'A' }, listen: { name: 'Слух', modes: 'E' }, produce: { name: 'Письменно', modes: 'B, C, D' }, speak: { name: 'Речь', modes: 'F, G, H' },
};

export interface SkillRow { track: Track; name: string; modes: string; /** Interval of the last review in days, null when the skill has not started. */ intervalDays: number | null; reps: number; due: string; isDue: boolean }
export interface RecentAttempt {
  id: string;
  when: string;
  mode: Attempt['mode'];
  result: Attempt['result'];
  hints: number;
  phase: Attempt['phase'];
  /** Exactly what the learner typed (never normalized), or null for tasks without a typed answer. */
  answer: string | null;
  promptRu: string | null;
  aiVerdict: string | null;
}
export interface ConstructionModel {
  construction: Construction;
  row: LibRow;
  stageName: string;
  examples: Example[];
  skills: SkillRow[];
  confused: Construction[];
  recent: RecentAttempt[];
  attemptsTotal: number;
}

export const stageTitle = (stage: number) => (STAGES[stage - 1]?.ru ?? '').replace(/^./, (c) => c.toUpperCase());
const AI_RU: Record<string, string> = { correct: 'AI: верно', acceptable: 'AI: допустимо', incorrect: 'AI: неверно' };

export function constructionModel(i: { content: ContentIndex; learner: LearnerState; attempts: Attempt[]; id: string; now: number; recentLimit?: number }): ConstructionModel | null {
  const c = i.content.byId.get(i.id);
  if (!c) return null;
  const row = libRow(c, i.learner, i.now);
  const mine = i.attempts.filter((a) => a.constructionId === c.id).sort((a, b) => b.ts - a.ts);
  return {
    construction: c, row, stageName: stageTitle(row.stage),
    examples: i.content.examplesOf.get(c.id) ?? [],
    skills: TRACKS.map((track): SkillRow => {
      const s = i.learner.skills[skillKey(c.id, track)];
      return {
        track, name: TRACK_META[track].name, modes: TRACK_META[track].modes,
        intervalDays: s ? (INTERVALS_DAYS[Math.max(0, Math.min(INTERVALS_DAYS.length - 1, s.intervalIdx))] as number) : null, reps: s?.reps ?? 0,
        due: s ? (s.due <= i.now ? 'сегодня' : inDays(s.due, i.now)) : 'не начато', isDue: !!s && s.due <= i.now,
      };
    }),
    confused: c.confusedWith.map((id) => i.content.byId.get(id)).filter((x): x is Construction => !!x),
    recent: mine.slice(0, i.recentLimit ?? 8).map((a) => ({
      id: a.id ?? `${a.ts}`, when: `${weekdayDate(a.ts)} ${clock(a.ts)}`, mode: a.mode, result: a.result, hints: a.hints, phase: a.phase,
      answer: a.steps?.length ? a.steps.map((s) => s.answerText).join(' / ') : a.answerText ?? null, promptRu: a.promptRu ?? null,
      aiVerdict: a.aiReview ? AI_RU[a.aiReview.verdict] ?? null : null,
    })),
    attemptsTotal: mine.length,
  };
}

/** Status word of one attempt (the mockup's «С ошибкой» / «Верно»). */
export function attemptWord(r: { result: number; hints: number }): { kind: 'pos' | 'neg' | 'acc'; word: string } {
  if (r.result === 0) return { kind: 'neg', word: 'Неверно' };
  if (r.result === 1) return { kind: 'acc', word: 'С ошибкой' };
  return r.hints > 0 ? { kind: 'acc', word: 'С подсказкой' } : { kind: 'pos', word: 'Верно' };
}
