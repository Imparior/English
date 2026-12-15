// Shared engine types (contract: docs/ARCHITECTURE.md). Pure data, no behavior.
import type { Difficulty, Topic } from '../content/types';

export const DAY_MS = 86_400_000;
export type Rnd = () => number;

export const TRACKS = ['read', 'listen', 'produce', 'speak'] as const;
/** read (A) + listen (E) = passive; produce (B, C, D) + speak (F, G, H) = active. */
export type Track = (typeof TRACKS)[number];
export const isPassive = (t: Track) => t === 'read' || t === 'listen';

/** A comprehension, B reverse translation, C construction drill, D transformation, E listening, F shadowing, G quick answer, H free speech. */
export const MODES = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
export type Mode = (typeof MODES)[number];
export const TRACK_OF_MODE: Record<Mode, Track> = { A: 'read', E: 'listen', B: 'produce', C: 'produce', D: 'produce', F: 'speak', G: 'speak', H: 'speak' };

export type Phase = 'learn' | 'practice' | 'check' | 'delayed';
export type Graded = 'auto' | 'self' | 'ai';
/** 0 failed, 1 partly right / needed heavy help, 2 correct, 3 correct and easy. */
export type Result = 0 | 1 | 2 | 3;

export interface Attempt {
  ts: number;
  sessionId: string;
  constructionId: string;
  /** Example used by modes A, B, C, E, F. */
  exampleId?: string;
  /** Transform set (D), question (G) or speech topic (H) id. */
  itemId?: string;
  mode: Mode;
  track: Track;
  phase: Phase;
  hints: number;
  result: Result;
  graded: Graded;
  errorTags: string[];
  latencyMs: number;
  durationMs: number;
  difficulty: Difficulty;
  attemptNo: number;
  recordingId?: string;
  /** Topic of the example, used by ladder stage 6 (other topic). */
  topic?: Topic;
}

/** A clean attempt: correct and no hint. */
export const isClean = (a: { result: number; hints: number }) => a.result >= 2 && a.hints === 0;
export const isPass = (a: { result: number }) => a.result >= 2;

export const skillKey = (constructionId: string, track: Track) => `${constructionId}|${track}`;
