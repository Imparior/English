// Turning what the learner did into a full Attempt (the answer record of docs/ARCHITECTURE.md). Pure: the caller passes timestamps and the counter.
import {
  type SkillState, review as srsReview,
  type Attempt, type AttemptStep, type AutoVerdict, type CheckOutcome, type Graded, type HintUse, type Result, type Task,
  answerFields, autoResult, checkAnswer, gradeComprehension, makeAttemptId, sanitizeTags,
} from '../engine';
import type { Example } from '../content';
import type { ListeningFacts } from '../storage';
import { inDays } from './format';
import { FAST_MS, type ResolvedTask } from './task';

/** What a trainer hands over when a task is finished. `hints` of the attempt = `hintsUsed.length`. */
export interface Outcome {
  result: Result;
  graded: Graded;
  errorTags: string[];
  answerText?: string;
  acceptedSnapshot?: string[];
  autoVerdict?: AutoVerdict;
  /** Index of the self-grade button pressed (0 Неверно, 1 С ошибкой, 2 Почти, 3 Верно); `result` is derived from it (`selfResult`). */
  selfGrade?: Result;
  hintsUsed: HintUse[];
  steps?: AttemptStep[];
  unclearBlocks?: string[];
  promptRu?: string;
  promptEn?: string;
  /** Voice tasks (F, G, H): the saved recording. */
  recordingId?: string;
  /** Listening (E): number of plays and whether the text was shown while listening. */
  plays?: number;
  textShown?: boolean;
  latencyMs: number;
  durationMs: number;
}

export interface AttemptCtx {
  sessionId: string;
  /** Attempts already made in this session (makeAttemptId counter). */
  counter: number;
  ts: number;
  /** 1-based count of attempts on this construction x mode so far + 1. */
  attemptNo: number;
}

export function toAttempt(rt: ResolvedTask, o: Outcome, c: AttemptCtx): Attempt & ListeningFacts {
  const { task, example } = rt;
  const a: Attempt & ListeningFacts = {
    id: makeAttemptId(c.ts, c.sessionId, c.counter), ts: c.ts, sessionId: c.sessionId, constructionId: task.constructionId,
    mode: task.mode, track: task.track, phase: task.phase, hints: o.hintsUsed.length, result: o.result, graded: o.graded,
    errorTags: sanitizeTags(o.errorTags), latencyMs: Math.max(0, Math.round(o.latencyMs)), durationMs: Math.max(0, Math.round(o.durationMs)),
    difficulty: task.difficulty, attemptNo: c.attemptNo, hintsUsed: o.hintsUsed,
  };
  if (example) { a.exampleId = example.id; a.topic = example.topic; }
  if (task.itemId && (task.mode === 'D' || task.mode === 'G' || task.mode === 'H')) a.itemId = task.itemId;
  if (o.promptRu !== undefined) a.promptRu = o.promptRu;
  if (o.promptEn !== undefined) a.promptEn = o.promptEn;
  if (o.recordingId !== undefined) a.recordingId = o.recordingId;
  if (o.plays !== undefined) a.plays = Math.max(0, Math.min(1000, Math.round(o.plays)));
  if (o.textShown !== undefined) a.textShown = o.textShown;
  if (o.answerText !== undefined) a.answerText = o.answerText;
  if (o.acceptedSnapshot) a.acceptedSnapshot = o.acceptedSnapshot;
  if (o.autoVerdict) a.autoVerdict = o.autoVerdict;
  if (o.selfGrade !== undefined) a.selfGrade = o.selfGrade;
  if (o.steps) a.steps = o.steps;
  if (o.unclearBlocks) a.unclearBlocks = o.unclearBlocks;
  return a;
}

/** The four self-grade buttons. `selfGrade` stores the INDEX of the pressed button; the engine result is derived from it (audit H2).
 * Неверно 0 -> 0, С ошибкой 1 -> 1, Почти 1 -> 1 (a hold: not a clean pass), Верно 2 -> 2. A self grade never gives 3 ("easy" comes from a fast, hint-free auto match). */
export type SelfGrade = 0 | 1 | 2 | 3;
export const SELF_GRADE_LABELS: readonly string[] = ['Неверно', 'С ошибкой', 'Почти', 'Верно'];
export const SELF_GRADE_RESULT: Record<SelfGrade, Result> = { 0: 0, 1: 1, 2: 1, 3: 2 };
export const selfResult = (g: SelfGrade): Result => SELF_GRADE_RESULT[g];
/** Error tags are asked for (and kept) for every grade below "Верно". */
export const keepsTags = (g: SelfGrade) => g < 3;

export interface TypedInput {
  text: string;
  accepted: string[];
  hintsUsed: HintUse[];
  latencyMs: number;
  durationMs: number;
  fastMs: number;
  /** Set once the learner graded himself (needed when nothing matched): the index of the pressed button, see `SelfGrade`. */
  selfGrade?: SelfGrade;
  /** The learner pressed "Не знаю". The text (maybe empty, maybe a full answer he did not trust) is stored verbatim; the result is 0, graded by himself, whatever the text is. */
  gaveUp?: boolean;
  errorTags?: string[];
  promptRu?: string;
  promptEn?: string;
}
export interface TypedEvaluation {
  check: CheckOutcome;
  /** null while the learner still has to grade himself. */
  outcome: Outcome | null;
}

/** Auto-check a typed answer (B, C): a match is graded by the engine (2, 3 when fast and without hints); no match waits for the self grade. */
export function evaluateTyped(i: TypedInput): TypedEvaluation {
  const check = checkAnswer(i.text, i.accepted);
  const base = {
    ...answerFields(i.text, i.accepted, check), hintsUsed: i.hintsUsed, latencyMs: i.latencyMs, durationMs: i.durationMs,
    ...(i.promptRu !== undefined ? { promptRu: i.promptRu } : {}), ...(i.promptEn !== undefined ? { promptEn: i.promptEn } : {}),
  };
  if (i.gaveUp) return { check, outcome: { ...base, autoVerdict: 'no-match', result: 0, graded: 'self', selfGrade: 0, errorTags: sanitizeTags(i.errorTags) } };
  const auto = autoResult(check, { hints: i.hintsUsed.length, latencyMs: i.latencyMs, fastMs: i.fastMs });
  if (auto !== null) return { check, outcome: { ...base, result: auto, graded: 'auto', errorTags: [] } };
  if (i.selfGrade === undefined) return { check, outcome: null };
  return { check, outcome: { ...base, result: selfResult(i.selfGrade), graded: 'self', selfGrade: i.selfGrade, errorTags: keepsTags(i.selfGrade) ? (i.errorTags ?? []) : [] } };
}

/** Meaning blocks (A, E): tapped = not understood. */
export function evaluateBlocks(example: Example, unclear: number[], o: { hintsUsed: HintUse[]; latencyMs: number; durationMs: number; fastMs: number; learn?: boolean }): Outcome {
  const marked = [...new Set(unclear)].filter((i) => i >= 0 && i < example.blocks.length).sort((a, b) => a - b);
  // the one "meaning" confirmation of stage 1 counts as understood (2) however many blocks were opened
  const result = o.learn ? 2 : gradeComprehension(example.blocks.length, marked, { hints: o.hintsUsed.length, latencyMs: o.latencyMs, fastMs: o.fastMs });
  return {
    result, graded: 'self', errorTags: [], hintsUsed: o.hintsUsed, latencyMs: o.latencyMs, durationMs: o.durationMs, promptRu: example.ru, promptEn: example.en,
    unclearBlocks: marked.map((i) => example.blocks[i]!.en),
  };
}

export interface StepRecord {
  promptRu: string;
  answerText: string;
  accepted: string[];
  result: Result;
  graded: Graded;
  selfGrade?: Result;
  errorTags: string[];
  autoVerdict: AutoVerdict;
}

/** Transformation set (D): the attempt is as good as its weakest step. */
export function evaluateSteps(base: string, steps: StepRecord[], o: { hintsUsed: HintUse[]; latencyMs: number; durationMs: number }): Outcome {
  const result = Math.min(...steps.map((s) => s.result)) as Result;
  const last = steps[steps.length - 1] as StepRecord;
  const rows: AttemptStep[] = steps.map((s) => ({
    promptRu: s.promptRu, promptEn: base, answerText: s.answerText.slice(0, 1000), acceptedSnapshot: s.accepted.slice(0, 20).map((v) => v.slice(0, 300)), autoVerdict: s.autoVerdict,
  }));
  return {
    result, graded: steps.some((s) => s.graded === 'self') ? 'self' : 'auto', errorTags: [...new Set(steps.flatMap((s) => s.errorTags))],
    answerText: steps.map((s) => s.answerText).join(' | ').slice(0, 1000), acceptedSnapshot: last.accepted.slice(0, 20).map((v) => v.slice(0, 300)),
    autoVerdict: steps.every((s) => s.autoVerdict === 'match') ? 'match' : 'no-match', steps: rows, hintsUsed: o.hintsUsed,
    latencyMs: o.latencyMs, durationMs: o.durationMs, promptEn: base,
    ...(steps.some((s) => s.selfGrade !== undefined) ? { selfGrade: Math.min(...steps.filter((s) => s.selfGrade !== undefined).map((s) => s.selfGrade as number)) as Result } : {}),
  };
}

export const fastFor = (task: Task) => FAST_MS[task.mode];

/** The four self-grade buttons with the next review each one really gives: the hint is computed from the same SRS rules with the result the button maps to. */
export function gradeOptions(skill: SkillState | undefined, task: Task, hints: number, now: number): { grade: SelfGrade; label: string; next: string }[] {
  return SELF_GRADE_LABELS.map((label, i) => {
    const grade = i as SelfGrade;
    const next = task.phase === 'learn' ? '' : inDays(srsReview(skill, { constructionId: task.constructionId, track: task.track, result: selfResult(grade), hints, ts: now }).state.due, now);
    return { grade, label, next };
  });
}
