// Records the storage layer keeps (besides recordings, see db.ts). Contract: docs/ARCHITECTURE.md.
import type { Result, Session, SessionMinutes, Attempt, ProbeResult, UnitOutcome } from '../engine';

export type ThemePref = 'auto' | 'light' | 'dark';

export interface Settings {
  theme: ThemePref;
  reduceMotion: boolean;
  /** Playback rate of the listening trainer (0.6 .. 1.15). */
  ttsRate: number;
  defaultMinutes: SessionMinutes;
  /** Mode E: show the text at once instead of after listening. */
  showListeningText: boolean;
  /** Voice of the examples: pre-rendered neural audio (when it exists) or the system voice. */
  ttsVoice: 'neural' | 'system';
}
export const DEFAULT_SETTINGS: Settings = { theme: 'auto', reduceMotion: false, ttsRate: 1, defaultMinutes: 20, showListeningText: false, ttsVoice: 'system' };

/** What happened with one task of a session (the queue itself stays as planned). */
export interface TaskResult {
  taskId: string;
  /** Absent when the task was skipped. */
  attemptId?: string;
  skipped?: boolean;
  result?: Result;
  hints?: number;
  /** Ladder level of the construction before and after the attempt (for the session summary). */
  levelFrom?: number;
  levelTo?: number;
  at: number;
}

export interface StoredSession extends Session {
  status: 'active' | 'done' | 'abandoned';
  startedAt: number;
  endedAt?: number;
  results: TaskResult[];
  /** The error wrap-up tasks were appended once. */
  wrapupAdded: boolean;
  /** Counter for `makeAttemptId` (attempts made in this session so far). */
  attemptCounter: number;
}

/** One answered probe of the diagnostic, with the full answer record. */
export interface DiagnosticAnswer extends ProbeResult {
  at: number;
  skipped?: boolean;
  /** The option picked (read, listen) or the text typed (produce). */
  answerText?: string;
  promptRu?: string;
  promptEn?: string;
  acceptedSnapshot?: string[];
  correct?: boolean;
  /** Id of the attempt (phase `diagnostic`) written for a typed answer, so the AI review queue sees it. */
  attemptId?: string;
}

export interface DiagnosticRecord {
  at: number;
  /** Seed of the probe selection: the same plan can be rebuilt after a reload. */
  seed: number;
  /** Not finished yet (answers so far are kept). */
  partial?: boolean;
  /** The learner chose to skip it: no start levels. */
  skipped: boolean;
  answers: DiagnosticAnswer[];
  startLevels: Record<string, number>;
  units: UnitOutcome[];
  recordingIds: string[];
}

/** What the listening task E saves besides the engine's `Attempt` fields (M10): how many times the phrase was played, and whether the English text was on screen
 * while he listened (shown before the first play, or the "show the text at once" setting). Shown text is also recorded as a hint. */
export interface ListeningFacts { plays?: number; textShown?: boolean }

export type { Attempt };
