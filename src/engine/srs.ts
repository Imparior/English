// Spaced repetition per construction x track. Pure: callers pass `now` (ms).
// Rules (contract): intervals 1, 3, 7, 14, 30, 60 days; clean no-hint check -> next interval; with hint -> stay;
// fail -> back 1-2; consistently easy (3 clean "easy" results in a row) -> skip one interval.
import { type Attempt, DAY_MS, type Result, type Track, isClean, skillKey } from './types';

export const INTERVALS_DAYS = [1, 3, 7, 14, 30, 60] as const;
export const MAX_IDX = INTERVALS_DAYS.length - 1;
/** Clean easy results in a row (before the current one) that allow skipping one interval. */
export const EASY_STREAK_TO_SKIP = 2;

export interface SkillState {
  constructionId: string;
  track: Track;
  /** Index into INTERVALS_DAYS: the interval that was scheduled by the last review. */
  intervalIdx: number;
  /** ms, next review is allowed from here. */
  due: number;
  /** Clean attempts in a row. */
  streak: number;
  lapses: number;
  /** ms of the last attempt. */
  last: number;
  /** Reviews counted so far (extension of the contract, used by stats). */
  reps: number;
  /** Clean easy (result 3) attempts in a row (extension, drives the skip rule). */
  easy: number;
}

export type SkillMap = Record<string, SkillState>;

export interface ReviewOutcome {
  state: SkillState;
  /** Change of intervalIdx: -2..+2 (+2 only when `skipped`). 0 for the first attempt. */
  moved: number;
  skipped: boolean;
  /** The attempt came before `due`: it cannot advance the interval. */
  early: boolean;
  first: boolean;
}

export const dueIn = (idx: number) => (INTERVALS_DAYS[Math.max(0, Math.min(MAX_IDX, idx))] as number) * DAY_MS;

/** Apply one attempt to a skill state (state may be undefined for the first attempt). Pure. */
export function review(
  prev: SkillState | undefined,
  a: { constructionId: string; track: Track; result: Result; hints: number; ts: number },
): ReviewOutcome {
  const clean = isClean(a);
  const base: SkillState = prev ?? {
    constructionId: a.constructionId, track: a.track, intervalIdx: 0, due: a.ts, streak: 0, lapses: 0, last: a.ts, reps: 0, easy: 0,
  };
  const first = !prev;
  const early = !first && a.ts < base.due;
  let idx = base.intervalIdx;
  let skipped = false;
  let streak = base.streak;
  let easy = base.easy;
  let lapses = base.lapses;

  if (first) {
    // First sight: schedule the shortest interval whatever the result; a failure counts as a lapse.
    if (a.result === 0) lapses++;
  } else if (a.result === 0) {
    idx = Math.max(0, idx - (idx >= 3 ? 2 : 1));
    lapses++;
  } else if (clean && !early) {
    if (a.result === 3 && base.easy >= EASY_STREAK_TO_SKIP && idx + 2 <= MAX_IDX) {
      idx += 2;
      skipped = true;
    } else idx = Math.min(MAX_IDX, idx + 1);
  } // else: hint, partial, or early success -> stay
  streak = clean ? streak + 1 : 0;
  easy = clean && a.result === 3 && !skipped ? easy + 1 : 0; // a skip uses the streak up

  // An early success must not push the due date further out; everything else reschedules from now.
  const due = early && clean ? base.due : a.ts + dueIn(idx);
  const state: SkillState = { ...base, intervalIdx: idx, due, streak, lapses, last: a.ts, reps: base.reps + 1, easy };
  return { state, moved: idx - base.intervalIdx, skipped, early, first };
}

/** Which attempts feed the SRS: everything except the first meaning screen and the placement diagnostic. */
export const feedsSrs = (a: Pick<Attempt, 'phase'>) => a.phase !== 'learn' && a.phase !== 'diagnostic';

export function applyToSkills(skills: SkillMap, a: Attempt): { skills: SkillMap; outcome: ReviewOutcome | null } {
  if (!feedsSrs(a)) return { skills, outcome: null };
  const key = skillKey(a.constructionId, a.track);
  const outcome = review(skills[key], a);
  return { skills: { ...skills, [key]: outcome.state }, outcome };
}

export const isDue = (s: SkillState, now: number) => s.due <= now;

/** Due states, the most overdue (relative to its interval) first; ties by key for determinism. */
export function dueStates(skills: SkillMap, now: number): SkillState[] {
  return Object.entries(skills)
    .filter(([, s]) => isDue(s, now))
    .map(([k, s]) => ({ k, s, over: (now - s.due) / dueIn(s.intervalIdx) }))
    .sort((x, y) => y.over - x.over || (x.k < y.k ? -1 : 1))
    .map((x) => x.s);
}
