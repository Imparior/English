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

/** `diagnostic`: an answer given in the placement diagnostic. It is saved in the log (so an AI review can see it) but never counts as a
 * check or a delayed check: it does not move the ladder, the SRS, the weak-spot memory or the stats, and it does not introduce a construction. */
export type Phase = 'learn' | 'practice' | 'check' | 'delayed' | 'diagnostic';
export type Graded = 'auto' | 'self' | 'ai';
/** 0 failed, 1 partly right / needed heavy help, 2 correct, 3 correct and easy. */
export type Result = 0 | 1 | 2 | 3;

/** What the checker said about the typed answer: it matched one accepted variant, or it did not (the learner then graded himself). */
export type AutoVerdict = 'match' | 'no-match';

/** Verdict of an AI reviewer about a typed answer (never a number). */
export const AI_VERDICTS = ['correct', 'acceptable', 'incorrect'] as const;
/** correct = right and natural; acceptable = understandable and grammatical but not the natural choice; incorrect = wrong. */
export type AiVerdict = (typeof AI_VERDICTS)[number];

/** A verdict from an AI (Claude / ChatGPT) about one saved answer, pasted back by the learner. */
export interface AiReview {
  verdict: AiVerdict;
  /** A natural correction of the learner's sentence (English), when the verdict is not `correct`. */
  correctedEn?: string;
  /** Short Russian explanation. */
  noteRu?: string;
  errorTags?: string[];
  /** ms, passed in by the caller (no clock in the engine). */
  reviewedAt: number;
  /** Who reviewed, e.g. "ChatGPT" or "Claude". */
  reviewer?: string;
}

/** One hint the learner used (what kind and, when known, the text that was shown). */
export interface HintUse {
  kind: string;
  text?: string;
}

/** One step of a multi-step task (transformation set D): the learner's own answer per step. */
export interface AttemptStep {
  promptRu?: string;
  promptEn?: string;
  answerText: string;
  acceptedSnapshot?: string[];
  autoVerdict?: AutoVerdict;
}

/** What the attempt looked like before an AI review replaced it (kept for audit and for re-reviews). */
export interface PreReview {
  result: Result;
  graded: Graded;
  errorTags: string[];
}

export interface Attempt {
  /** Stable unique id, made by the caller with `makeAttemptId` (deterministic from ts + sessionId + counter). AI reviews point at it. Old logs may lack it. */
  id?: string;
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
  /** Snapshot of the task text shown (Russian / English), so later content edits do not change history. */
  promptRu?: string;
  promptEn?: string;
  /** The exact text the learner typed (or the transcript he confirmed). Never normalized. */
  answerText?: string;
  /** Per step answers of a multi-step task (mode D). `answerText` then holds the last or joined answer. */
  steps?: AttemptStep[];
  /** The accepted variants the answer was compared to, as they were at that time. */
  acceptedSnapshot?: string[];
  autoVerdict?: AutoVerdict;
  /** Comprehension (A, E): the meaning blocks (English text) the learner tapped as not understood. Empty = understood everything. */
  unclearBlocks?: string[];
  /** Result the learner gave after seeing the variants (0..3). Stays when an AI review replaces `result`. */
  selfGrade?: Result;
  hintsUsed?: HintUse[];
  /** AI verdict. Once present, `result`, `errorTags` and `graded: 'ai'` come from it and the old values are in `preReview`. */
  aiReview?: AiReview;
  preReview?: PreReview;
}

/** Deterministic attempt id from the time, the session and a per-session counter (no clock, no randomness). Safe characters only, max 64. */
export function makeAttemptId(ts: number, sessionId: string, counter: number): string {
  const sid = sessionId.replace(/[^A-Za-z0-9_]/g, '_').slice(0, 30);
  return `a-${Math.max(0, Math.floor(ts))}-${sid}-${Math.max(0, Math.floor(counter))}`;
}

/** Give ids to old attempts that have none (deterministic: counter = position per session and ts). Existing ids are kept. */
export function ensureAttemptIds(attempts: Attempt[]): Attempt[] {
  const counters = new Map<string, number>();
  return attempts.map((a) => {
    if (a.id) return a;
    const k = `${a.ts}|${a.sessionId}`;
    const n = counters.get(k) ?? 0;
    counters.set(k, n + 1);
    return { ...a, id: makeAttemptId(a.ts, a.sessionId, n) };
  });
}

/** Modes that count for the delayed check (ladder stage 8 and retention): the learner produces the sentence himself (B, C, D typed; G, H spoken).
 * Reading (A), listening (E) and shadowing (F) are plain reviews: seeing or hearing the construction again is not retention of using it. */
export const DELAYED_MODES: readonly Mode[] = ['B', 'C', 'D', 'G', 'H'];
export const isDelayedMode = (m: Mode) => DELAYED_MODES.includes(m);

/** Hint kind of the construction card that stage 1-4 produce tasks (mode C) show by themselves. Not something the learner asked for. */
export const STAGE_CARD_HINT = 'stage-card';

/** A clean attempt: correct and no hint. */
export const isClean = (a: { result: number; hints: number }) => a.result >= 2 && a.hints === 0;
export const isPass = (a: { result: number }) => a.result >= 2;

export const skillKey = (constructionId: string, track: Track) => `${constructionId}|${track}`;
