// Learner state = SRS skills + ladder progress + example history. One reducer for every attempt.
import { type ConstructionProgress, type Decision, newProgress, stepProgress } from './adaptive';
import { type ReviewOutcome, type SkillMap, applyToSkills } from './srs';
import type { Attempt } from './types';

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
