import { type LearnerState, stageOf } from '../../engine';

/** Ladder stage 1..8 of a construction (1 when it has no progress yet). */
export const stageNumberOf = (l: LearnerState, id: string): number => { const p = l.progress[id]; return p ? stageOf(p) : 1; };
