// Learner state = SRS skills + ladder progress + example history. One reducer for every attempt.
import { type ConstructionProgress, type Decision, newProgress, stepProgress } from './adaptive';
import { type ReviewOutcome, type SkillMap, applyToSkills } from './srs';
import { type AttemptReview, reviewAttempt } from './check';
import type { Attempt, Result } from './types';

export interface LearnerState {
  skills: SkillMap;
  progress: Record<string, ConstructionProgress>;
  /** ms of the last time each example was shown (planner prefers unseen / old ones). */
  seen: Record<string, number>;
}

export const emptyLearner = (): LearnerState => ({ skills: {}, progress: {}, seen: {} });

export interface ApplyResult {
  state: LearnerState;
  decision: Decision;
  srs: ReviewOutcome | null;
}

/** Introduce a construction (creates its ladder entry). startLevel > 0 comes from the diagnostic. */
export function introduce(state: LearnerState, constructionId: string, now: number, startLevel = 0): LearnerState {
  if (state.progress[constructionId]) return state;
  return { ...state, progress: { ...state.progress, [constructionId]: newProgress(constructionId, now, startLevel) } };
}

export function applyAttempt(state: LearnerState, a: Attempt): ApplyResult {
  if (a.phase === 'diagnostic') {
    // a diagnostic answer is in the log for the AI review; it never opens a construction or moves a level
    const seen = a.exampleId ? { ...state.seen, [a.exampleId]: a.ts } : state.seen;
    return { state: { ...state, seen }, decision: 'ignored', srs: null };
  }
  const withP = introduce(state, a.constructionId, a.ts);
  const step = stepProgress(withP.progress[a.constructionId] as ConstructionProgress, a);
  const { skills, outcome } = applyToSkills(withP.skills, a);
  const seen = a.exampleId ? { ...withP.seen, [a.exampleId]: a.ts } : withP.seen;
  return {
    state: { skills, progress: { ...withP.progress, [a.constructionId]: step.progress }, seen },
    decision: step.decision,
    srs: outcome,
  };
}

/** Rebuild the whole state from a log (sorted by ts) and optional diagnostic start levels. */
export function replayLog(attempts: Attempt[], startLevels: Record<string, number> = {}, now = 0): LearnerState {
  let s = emptyLearner();
  for (const [id, lvl] of Object.entries(startLevels)) if (lvl > 0) s = introduce(s, id, now, lvl);
  for (const a of [...attempts].sort((x, y) => x.ts - y.ts)) s = applyAttempt(s, a).state;
  return s;
}

/** Apply diagnostic start levels: introduces constructions at their level (owned ones skip ladder stages). */
export function applyDiagnostic(state: LearnerState, startLevels: Record<string, number>, now: number): LearnerState {
  let s = state;
  for (const [id, lvl] of Object.entries(startLevels)) if (lvl > 0) s = introduce(s, id, now, lvl);
  return s;
}

// ---- AI reviews ----------------------------------------------------------------------------------------------

export interface ReviewApplyOptions {
  /** Diagnostic start levels (id -> level). Default: read from `state.progress[id].startLevel`. */
  startLevels?: Record<string, number>;
  /** When the diagnostic introduced constructions (ms). Default: the first attempt of the construction. Only matters for constructions that started above level 0. */
  diagnosticAt?: number;
}

export interface ReviewApplyResult {
  state: LearnerState;
  /** The log with the reviewed attempts replaced (same order, same length). */
  attempts: Attempt[];
  /** Ids that were applied. */
  applied: string[];
  /** Reviews that could not be applied (the id is not in the log). */
  skipped: { id: string; reason: 'unknown-id' }[];
  /** Attempts whose result changed. */
  changes: { id: string; constructionId: string; before: Result; after: Result }[];
}

/** Replay the attempts of ONE construction (in ts order, ties in log order) and return its ladder progress and skill states. Other constructions are untouched. */
export function replayConstruction(constructionId: string, attempts: Attempt[], opts: ReviewApplyOptions & { startLevel?: number } = {}): LearnerState {
  const mine = attempts.filter((a) => a.constructionId === constructionId);
  let s = emptyLearner();
  const lvl = opts.startLevel ?? opts.startLevels?.[constructionId] ?? 0;
  if (lvl > 0) s = introduce(s, constructionId, opts.diagnosticAt ?? Math.min(...mine.map((a) => a.ts)), lvl);
  for (const a of [...mine].sort((x, y) => x.ts - y.ts)) s = applyAttempt(s, a).state;
  return s;
}

/** Apply AI reviews to the log and re-derive the affected constructions' ladder progress and SRS skills from the log (not incrementally).
 * Everything else in `state` (other constructions, `seen`) is kept as is. Pure: `reviewedAt` comes with the review. */
export function applyAiReviews(state: LearnerState, attempts: Attempt[], reviews: AttemptReview[], opts: ReviewApplyOptions = {}): ReviewApplyResult {
  const byId = new Map<string, AttemptReview>();
  for (const r of reviews) if (!byId.has(r.id)) byId.set(r.id, r);
  const applied: string[] = [];
  const changes: ReviewApplyResult['changes'] = [];
  const touched = new Set<string>();
  const next = attempts.map((a) => {
    const r = a.id !== undefined ? byId.get(a.id) : undefined;
    if (!r || a.id === undefined) return a;
    const b = reviewAttempt(a, r);
    applied.push(a.id);
    touched.add(a.constructionId);
    if (b.result !== a.result) changes.push({ id: a.id, constructionId: a.constructionId, before: a.result, after: b.result });
    return b;
  });
  const skipped = [...byId.keys()].filter((id) => !applied.includes(id)).map((id) => ({ id, reason: 'unknown-id' as const }));
  let skills = state.skills;
  let progress = state.progress;
  for (const id of touched) {
    const startLevel = opts.startLevels?.[id] ?? state.progress[id]?.startLevel ?? 0;
    const re = replayConstruction(id, next, { ...(opts.diagnosticAt !== undefined ? { diagnosticAt: opts.diagnosticAt } : {}), startLevel });
    const kept = Object.fromEntries(Object.entries(skills).filter(([k]) => !k.startsWith(`${id}|`)));
    skills = { ...kept, ...re.skills };
    progress = { ...progress, [id]: re.progress[id] as ConstructionProgress };
  }
  return { state: { skills, progress, seen: state.seen }, attempts: next, applied, skipped, changes };
}

/** One review. See `applyAiReviews`. */
export const applyAiReview = (state: LearnerState, attempts: Attempt[], review: AttemptReview, opts: ReviewApplyOptions = {}): ReviewApplyResult =>
  applyAiReviews(state, attempts, [review], opts);
