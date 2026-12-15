// Extra fields of a saved Recording (contract: docs/ARCHITECTURE.md "Recording"). All optional: stage 1 rows have none of them.
// The audio blob stays in `RecordingRow.blob`; `analysis` is the compact summary of the analyzer run (no contours, no score).

export interface AnalysisSummary {
  v: 1;
  analyzedAt: number;
  /** Start of speech from the start of the recording, ms (null = not measured). */
  latencyMs: number | null;
  speechSpanMs: number | null;
  phonationMs: number | null;
  pauseCount: number | null;
  totalPauseMs: number | null;
  longestPauseMs: number | null;
  syllableCount: number | null;
  /** Syllables per second, pauses included / excluded. */
  speechRate: number | null;
  articulationRate: number | null;
  pitchMedianHz: number | null;
  /** Semitones, 5-95 percentile. */
  pitchRangeSt: number | null;
  finalDirection: 'rise' | 'fall' | 'level' | null;
  finalChangeSt: number | null;
  peakDbfs: number | null;
  snrDb: number | null;
  flags: string[];
  /** What could not be measured and why (stable analyzer codes). */
  notMeasured: { field: string; code: string }[];
  /** Set when the take was compared to the learner's own earlier take (never to a TTS voice). */
  comparison?: { to: 'own-take'; recordingId: string; durationRatio: number; pitchDistanceSt: number | null; pitchCorrelation: number | null; timingDeviationMs: number };
}

export interface RecordingExtra {
  /** Session task id (`TaskScreen`), attempt id once saved, session id. */
  taskId?: string;
  attemptId?: string;
  sessionId?: string;
  /** F shadowing, G quick answer, H free speech, D diagnostic voice sample. */
  mode?: string;
  /** The text the learner repeated (F) or read aloud (diagnostic). */
  referenceText?: string;
  promptRu?: string;
  promptEn?: string;
  constructionIds?: string[];
  attemptNo?: number;
  hints?: number;
  analysis?: AnalysisSummary;
  /** Constructions the learner marked as used while talking (G, H), by id. */
  used?: string[];
  /** True while the recording waits for an AI review (H). */
  queued?: boolean;
  /** Set when the learner pasted an AI report about this recording. */
  aiReport?: { at: number; reviewer?: string; summary?: string };
}
