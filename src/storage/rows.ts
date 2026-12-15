// Whitelist builders for backup rows (M5). Every row of an imported file is rebuilt from known fields only, each checked for type and range.
// A row with a wrong type or a value out of range is not repaired: the builder returns null and the import drops and counts it.
// Unknown fields are never copied (the file is untrusted text). Strings are clipped to the limits the app itself uses when it saves.
import { TOPICS } from '../content';
import {
  AI_VERDICTS, type AiReview, type Attempt, type AttemptStep, type ConstructionProgress, type HintUse, MAX_ACCEPTED_SNAPSHOT, MAX_ANSWER_CHARS, MAX_IDX, MAX_REVIEW_TEXT,
  MAX_VARIANT_CHARS, MODES, type Phase, type PreReview, SHARES, type SkillState, TRACKS, TRACK_OF_MODE, type Result, type Task, sanitizeTags,
} from '../engine';
import type { DiagnosticAnswer, DiagnosticRecord, ListeningFacts, Settings, StoredSession, TaskResult } from './types';
import type { RecordingMeta } from './db';

export type Rec = Record<string, unknown>;
export const isRec = (v: unknown): v is Rec => !!v && typeof v === 'object' && !Array.isArray(v);
export type SkillRow = SkillState & { key: string };
export interface SeenRow { id: string; ts: number }
export interface MetaRow { key: string; value: unknown }

const MAX_ID = 300;
const MAX_TS = 4e12;
export const PHASES: Phase[] = ['learn', 'practice', 'check', 'delayed', 'diagnostic'];
const GRADED = ['auto', 'self', 'ai'] as const;
const VERDICTS = ['match', 'no-match'] as const;
const KINDS = ['review', 'weak', 'new', 'wrapup'] as const;
const SECTIONS = Object.keys(SHARES);
const MINUTES = [5, 10, 20, 30, 60, 'unlimited'];

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const int = (v: unknown, lo: number, hi: number): v is number => num(v) && Number.isInteger(v) && v >= lo && v <= hi;
const ts = (v: unknown): v is number => num(v) && v > 0 && v < MAX_TS;
/** A stamp that may be 0 (state rebuilt without a clock). */
const ts0 = (v: unknown): v is number => num(v) && v >= 0 && v < MAX_TS;
const id = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= MAX_ID;
const oneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
const text = (v: unknown, max: number): string | null => (typeof v === 'string' ? v.slice(0, max) : null);

/** Absent (undefined) is fine; present with a wrong type makes the whole row bad. Returns `undefined` for absent, `null` for bad. */
function opt<T>(v: unknown, f: (x: unknown) => T | null): T | undefined | null {
  if (v === undefined) return undefined;
  return f(v);
}
const strList = (max: number, maxLen: number) => (v: unknown): string[] | null => {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (const x of v.slice(0, max)) { if (typeof x !== 'string') return null; out.push(x.slice(0, maxLen)); }
  return out;
};
const txt = (max: number) => (v: unknown) => text(v, max);

function hintsUsed(v: unknown): HintUse[] | null {
  if (!Array.isArray(v)) return null;
  const out: HintUse[] = [];
  for (const h of v.slice(0, 20)) {
    if (!isRec(h) || typeof h.kind !== 'string') return null;
    const t = opt(h.text, txt(MAX_VARIANT_CHARS));
    if (t === null) return null;
    out.push({ kind: h.kind.slice(0, 40), ...(t !== undefined ? { text: t } : {}) });
  }
  return out;
}

function steps(v: unknown): AttemptStep[] | null {
  if (!Array.isArray(v)) return null;
  const out: AttemptStep[] = [];
  for (const s of v.slice(0, 20)) {
    if (!isRec(s) || typeof s.answerText !== 'string') return null;
    const pr = opt(s.promptRu, txt(MAX_ANSWER_CHARS)), pe = opt(s.promptEn, txt(MAX_ANSWER_CHARS)), ac = opt(s.acceptedSnapshot, strList(MAX_ACCEPTED_SNAPSHOT, MAX_VARIANT_CHARS));
    if (pr === null || pe === null || ac === null) return null;
    if (s.autoVerdict !== undefined && !oneOf(VERDICTS, s.autoVerdict)) return null;
    out.push({
      answerText: s.answerText.slice(0, MAX_ANSWER_CHARS), ...(pr !== undefined ? { promptRu: pr } : {}), ...(pe !== undefined ? { promptEn: pe } : {}),
      ...(ac !== undefined ? { acceptedSnapshot: ac } : {}), ...(s.autoVerdict !== undefined ? { autoVerdict: s.autoVerdict as AttemptStep['autoVerdict'] } : {}),
    });
  }
  return out;
}

/** A broken review is dropped from the attempt (the attempt itself stays); `result` / `graded` of the attempt were checked on their own. */
function aiReview(v: unknown): AiReview | undefined {
  if (!isRec(v) || !oneOf(AI_VERDICTS, v.verdict) || !ts(v.reviewedAt)) return undefined;
  const ce = typeof v.correctedEn === 'string' ? v.correctedEn.slice(0, MAX_REVIEW_TEXT) : '';
  const nr = typeof v.noteRu === 'string' ? v.noteRu.slice(0, MAX_REVIEW_TEXT) : '';
  const tags = Array.isArray(v.errorTags) ? sanitizeTags(v.errorTags) : [];
  const rv = typeof v.reviewer === 'string' ? v.reviewer.slice(0, 40) : '';
  return { verdict: v.verdict, reviewedAt: v.reviewedAt, ...(ce ? { correctedEn: ce } : {}), ...(nr ? { noteRu: nr } : {}), ...(tags.length ? { errorTags: tags } : {}), ...(rv ? { reviewer: rv } : {}) };
}
function preReview(v: unknown): PreReview | undefined {
  if (!isRec(v) || !int(v.result, 0, 3) || !oneOf(GRADED, v.graded)) return undefined;
  return { result: v.result as Result, graded: v.graded, errorTags: Array.isArray(v.errorTags) ? sanitizeTags(v.errorTags) : [] };
}

export function attemptRow(r: Rec): (Attempt & ListeningFacts) | null {
  if (!id(r.id) || !ts(r.ts) || !id(r.sessionId) || !id(r.constructionId)) return null;
  if (!oneOf(MODES, r.mode) || !oneOf(TRACKS, r.track) || TRACK_OF_MODE[r.mode] !== r.track || !oneOf(PHASES, r.phase)) return null;
  if (!int(r.result, 0, 3) || !oneOf(GRADED, r.graded)) return null;
  if (!int(r.hints, 0, 50) || !int(r.difficulty, 1, 5) || !int(r.attemptNo, 1, 100_000)) return null;
  if (!num(r.latencyMs) || r.latencyMs < 0 || r.latencyMs > 86_400_000 || !num(r.durationMs) || r.durationMs < 0 || r.durationMs > 86_400_000) return null;
  if (!Array.isArray(r.errorTags) || r.errorTags.length > 50 || r.errorTags.some((t) => typeof t !== 'string')) return null;
  const exampleId = opt(r.exampleId, (x) => (id(x) ? x : null)), itemId = opt(r.itemId, (x) => (id(x) ? x : null)), recordingId = opt(r.recordingId, (x) => (id(x) ? x : null));
  const promptRu = opt(r.promptRu, txt(MAX_ANSWER_CHARS)), promptEn = opt(r.promptEn, txt(MAX_ANSWER_CHARS)), answerText = opt(r.answerText, txt(MAX_ANSWER_CHARS));
  const accepted = opt(r.acceptedSnapshot, strList(MAX_ACCEPTED_SNAPSHOT, MAX_VARIANT_CHARS)), unclear = opt(r.unclearBlocks, strList(30, MAX_VARIANT_CHARS));
  const st = opt(r.steps, steps), hu = opt(r.hintsUsed, hintsUsed);
  if ([exampleId, itemId, recordingId, promptRu, promptEn, answerText, accepted, unclear, st, hu].includes(null as never)) return null;
  if (r.topic !== undefined && !oneOf(TOPICS, r.topic)) return null;
  if (r.autoVerdict !== undefined && !oneOf(VERDICTS, r.autoVerdict)) return null;
  if (r.selfGrade !== undefined && !int(r.selfGrade, 0, 3)) return null;
  if ((r.plays !== undefined && !int(r.plays, 0, 1000)) || (r.textShown !== undefined && typeof r.textShown !== 'boolean')) return null;
  const ai = r.aiReview === undefined ? undefined : aiReview(r.aiReview);
  const pre = r.preReview === undefined ? undefined : preReview(r.preReview);
  const out: Attempt & ListeningFacts = {
    id: r.id, ts: r.ts, sessionId: r.sessionId, constructionId: r.constructionId, mode: r.mode, track: r.track, phase: r.phase, hints: r.hints, result: r.result as Result,
    graded: r.graded, errorTags: sanitizeTags(r.errorTags), latencyMs: r.latencyMs, durationMs: r.durationMs, difficulty: r.difficulty as Attempt['difficulty'], attemptNo: r.attemptNo,
  };
  if (exampleId !== undefined) out.exampleId = exampleId as string;
  if (itemId !== undefined) out.itemId = itemId as string;
  if (recordingId !== undefined) out.recordingId = recordingId as string;
  if (r.topic !== undefined) out.topic = r.topic as Attempt['topic'];
  if (promptRu !== undefined) out.promptRu = promptRu as string;
  if (promptEn !== undefined) out.promptEn = promptEn as string;
  if (answerText !== undefined) out.answerText = answerText as string;
  if (st !== undefined) out.steps = st as AttemptStep[];
  if (accepted !== undefined) out.acceptedSnapshot = accepted as string[];
  if (r.autoVerdict !== undefined) out.autoVerdict = r.autoVerdict as Attempt['autoVerdict'];
  if (unclear !== undefined) out.unclearBlocks = unclear as string[];
  if (r.selfGrade !== undefined) out.selfGrade = r.selfGrade as Result;
  if (hu !== undefined) out.hintsUsed = hu as HintUse[];
  if (r.plays !== undefined) out.plays = r.plays as number;
  if (r.textShown !== undefined) out.textShown = r.textShown as boolean;
  if (ai) out.aiReview = ai;
  if (pre) out.preReview = pre;
  return out;
}

// ---- sessions ---------------------------------------------------------------------------------------------------------------------------

function task(v: unknown): Task | null {
  if (!isRec(v) || !id(v.id) || !oneOf(KINDS, v.kind) || !oneOf(SECTIONS, v.section) || !id(v.constructionId)) return null;
  if (!oneOf(TRACKS, v.track) || !oneOf(MODES, v.mode) || !oneOf(PHASES, v.phase) || !int(v.stage, 1, 8) || !int(v.difficulty, 1, 5)) return null;
  if (!num(v.estSeconds) || v.estSeconds < 0 || v.estSeconds > 86_400) return null;
  const exampleId = opt(v.exampleId, (x) => (id(x) ? x : null)), itemId = opt(v.itemId, (x) => (id(x) ? x : null));
  if (exampleId === null || itemId === null) return null;
  if (v.dueAt !== undefined && !ts(v.dueAt)) return null;
  return {
    id: v.id, kind: v.kind, section: v.section as Task['section'], constructionId: v.constructionId, track: v.track, mode: v.mode, phase: v.phase, stage: v.stage,
    difficulty: v.difficulty as Task['difficulty'], estSeconds: v.estSeconds, reason: typeof v.reason === 'string' ? v.reason.slice(0, 300) : '',
    ...(exampleId !== undefined ? { exampleId } : {}), ...(itemId !== undefined ? { itemId } : {}), ...(v.dueAt !== undefined ? { dueAt: v.dueAt as number } : {}),
  };
}
function taskResult(v: unknown): TaskResult | null {
  if (!isRec(v) || !id(v.taskId) || !ts(v.at)) return null;
  if (v.attemptId !== undefined && !id(v.attemptId)) return null;
  if (v.skipped !== undefined && typeof v.skipped !== 'boolean') return null;
  if (v.result !== undefined && !int(v.result, 0, 3)) return null;
  if (v.hints !== undefined && !int(v.hints, 0, 50)) return null;
  if ((v.levelFrom !== undefined && !int(v.levelFrom, 0, 8)) || (v.levelTo !== undefined && !int(v.levelTo, 0, 8))) return null;
  return {
    taskId: v.taskId, at: v.at, ...(v.attemptId !== undefined ? { attemptId: v.attemptId as string } : {}), ...(v.skipped !== undefined ? { skipped: v.skipped as boolean } : {}),
    ...(v.result !== undefined ? { result: v.result as Result } : {}), ...(v.hints !== undefined ? { hints: v.hints as number } : {}),
    ...(v.levelFrom !== undefined ? { levelFrom: v.levelFrom as number } : {}), ...(v.levelTo !== undefined ? { levelTo: v.levelTo as number } : {}),
  };
}
function list<T>(v: unknown, max: number, f: (x: unknown) => T | null): T[] | null {
  if (!Array.isArray(v) || v.length > max) return null;
  const out: T[] = [];
  for (const x of v) { const y = f(x); if (y === null) return null; out.push(y); }
  return out;
}

export function sessionRow(r: Rec): StoredSession | null {
  if (!id(r.id) || !oneOf(['active', 'done', 'abandoned'], r.status) || !ts(r.startedAt)) return null;
  const queue = list(r.queue, 500, task), results = list(r.results, 500, taskResult);
  if (!queue || !results || !int(r.cursor, 0, queue.length)) return null;
  const plannedMinutes = r.plannedMinutes === undefined ? 20 : r.plannedMinutes;
  if (!MINUTES.includes(plannedMinutes as never)) return null;
  const createdAt = r.createdAt === undefined ? r.startedAt : r.createdAt;
  const wrapupSeconds = r.wrapupSeconds === undefined ? 0 : r.wrapupSeconds;
  const attemptCounter = r.attemptCounter === undefined ? 0 : r.attemptCounter;
  if (!ts(createdAt) || !num(wrapupSeconds) || wrapupSeconds < 0 || wrapupSeconds > 86_400 || !int(attemptCounter, 0, 1_000_000)) return null;
  if (r.endedAt !== undefined && !ts(r.endedAt)) return null;
  if (r.wrapupAdded !== undefined && typeof r.wrapupAdded !== 'boolean') return null;
  return {
    id: r.id, status: r.status as StoredSession['status'], startedAt: r.startedAt, plannedMinutes: plannedMinutes as StoredSession['plannedMinutes'], createdAt, queue, cursor: r.cursor,
    wrapupSeconds, results, wrapupAdded: r.wrapupAdded === true, attemptCounter, ...(r.endedAt !== undefined ? { endedAt: r.endedAt as number } : {}),
  };
}

// ---- learner state ------------------------------------------------------------------------------------------------------------------------

export function progressRow(r: Rec): ConstructionProgress | null {
  if (!id(r.constructionId) || !int(r.level, 0, 8) || !int(r.startLevel ?? 0, 0, 8) || !ts0(r.enteredAt) || !ts0(r.lastTs)) return null;
  if (!int(r.holds ?? 0, 0, 10_000) || !int(r.advances ?? 0, 0, 1_000_000) || !int(r.backs ?? 0, 0, 1_000_000)) return null;
  const window = list(r.window, 20, (w) => (isRec(w) && int(w.result, 0, 3) && int(w.hints, 0, 50) && int(w.difficulty, 1, 5) && (w.topic === undefined || oneOf(TOPICS, w.topic))
    ? { result: w.result as number, hints: w.hints as number, difficulty: w.difficulty as 1, ...(w.topic !== undefined ? { topic: w.topic as (typeof TOPICS)[number] } : {}) } : null));
  const recent = list(r.recent, 20, (x) => (isRec(x) && int(x.result, 0, 3) && typeof x.clean === 'boolean' ? { result: x.result as number, clean: x.clean } : null));
  const homeTopics = list(r.homeTopics ?? [], 5, (t) => (oneOf(TOPICS, t) ? t : null));
  if (!window || !recent || !homeTopics) return null;
  return {
    constructionId: r.constructionId, level: r.level, startLevel: (r.startLevel ?? 0) as number, enteredAt: r.enteredAt, window, holds: (r.holds ?? 0) as number, homeTopics, recent,
    advances: (r.advances ?? 0) as number, backs: (r.backs ?? 0) as number, lastTs: r.lastTs,
  };
}

export function skillRow(r: Rec): SkillRow | null {
  if (!id(r.key) || !id(r.constructionId) || !oneOf(TRACKS, r.track) || r.key !== `${r.constructionId}|${r.track}`) return null;
  if (!int(r.intervalIdx, 0, MAX_IDX) || !ts0(r.due) || !ts0(r.last)) return null;
  if (!int(r.streak ?? 0, 0, 100_000) || !int(r.lapses ?? 0, 0, 100_000) || !int(r.reps ?? 0, 0, 1_000_000) || !int(r.easy ?? 0, 0, 100_000)) return null;
  return {
    key: r.key, constructionId: r.constructionId, track: r.track, intervalIdx: r.intervalIdx, due: r.due, streak: (r.streak ?? 0) as number, lapses: (r.lapses ?? 0) as number,
    last: r.last, reps: (r.reps ?? 0) as number, easy: (r.easy ?? 0) as number,
  };
}

export const seenRow = (r: Rec): SeenRow | null => (id(r.id) && ts(r.ts) ? { id: r.id, ts: r.ts } : null);

export const recordingRow = (r: Rec): RecordingMeta | null =>
  id(r.id) && ts(r.ts) && num(r.durationMs) && r.durationMs >= 0 && num(r.size) && r.size >= 0 && typeof r.mime === 'string'
    ? { id: r.id, ts: r.ts, durationMs: r.durationMs, mime: r.mime.slice(0, 100), size: r.size, label: typeof r.label === 'string' ? r.label.slice(0, 300) : '' } : null;

// ---- meta ---------------------------------------------------------------------------------------------------------------------------------

/** Whitelist of the settings the app knows, each checked for type and range. Unknown keys are dropped. */
export function cleanSettings(v: unknown): Partial<Settings> {
  if (!isRec(v)) return {};
  const out: Partial<Settings> = {};
  if (oneOf(['auto', 'light', 'dark'], v.theme)) out.theme = v.theme;
  if (typeof v.reduceMotion === 'boolean') out.reduceMotion = v.reduceMotion;
  if (num(v.ttsRate) && v.ttsRate >= 0.5 && v.ttsRate <= 2) out.ttsRate = v.ttsRate;
  if (v.defaultMinutes === 'unlimited' || (typeof v.defaultMinutes === 'number' && [5, 10, 20, 30, 60].includes(v.defaultMinutes))) out.defaultMinutes = v.defaultMinutes as Settings['defaultMinutes'];
  if (typeof v.showListeningText === 'boolean') out.showListeningText = v.showListeningText;
  if (oneOf(['neural', 'system'], v.ttsVoice)) out.ttsVoice = v.ttsVoice;
  return out;
}

function diagAnswer(v: unknown): DiagnosticAnswer | null {
  if (!isRec(v) || !id(v.probeId) || !int(v.result, 0, 3) || !int(v.hints, 0, 50) || !ts(v.at)) return null;
  const answerText = opt(v.answerText, txt(MAX_ANSWER_CHARS)), promptRu = opt(v.promptRu, txt(MAX_ANSWER_CHARS)), promptEn = opt(v.promptEn, txt(MAX_ANSWER_CHARS));
  const accepted = opt(v.acceptedSnapshot, strList(MAX_ACCEPTED_SNAPSHOT, MAX_VARIANT_CHARS));
  if (answerText === null || promptRu === null || promptEn === null || accepted === null) return null;
  if ((v.skipped !== undefined && typeof v.skipped !== 'boolean') || (v.correct !== undefined && typeof v.correct !== 'boolean')) return null;
  const attemptId = opt(v.attemptId, (x) => (id(x) ? x : null));
  if (attemptId === null) return null;
  return {
    probeId: v.probeId, result: v.result as Result, hints: v.hints, at: v.at, ...(v.skipped !== undefined ? { skipped: v.skipped as boolean } : {}), ...(v.correct !== undefined ? { correct: v.correct as boolean } : {}),
    ...(answerText !== undefined ? { answerText } : {}), ...(promptRu !== undefined ? { promptRu } : {}), ...(promptEn !== undefined ? { promptEn } : {}), ...(accepted !== undefined ? { acceptedSnapshot: accepted } : {}),
    ...(attemptId !== undefined ? { attemptId } : {}),
  } as DiagnosticAnswer;
}

export function diagnosticValue(v: unknown): DiagnosticRecord | null {
  if (!isRec(v) || !ts(v.at)) return null;
  const answers = list(v.answers, 200, diagAnswer);
  if (!answers) return null;
  const startLevels: Record<string, number> = {};
  if (v.startLevels !== undefined) {
    if (!isRec(v.startLevels)) return null;
    const entries = Object.entries(v.startLevels);
    if (entries.length > 2000) return null;
    for (const [k, lv] of entries) { if (!id(k) || !int(lv, 0, 8)) return null; startLevels[k] = lv; }
  }
  const units = list(v.units ?? [], 2000, (u) => (isRec(u) && int(u.unit, 1, 12) && id(u.constructionId) && int(u.level, 0, 8) && typeof u.hintedProduce === 'boolean'
    ? { unit: u.unit as number, constructionId: u.constructionId as string, level: u.level as number, hintedProduce: u.hintedProduce as boolean } : null));
  const recordingIds = list(v.recordingIds ?? [], 100, (x) => (id(x) ? x : null));
  if (!units || !recordingIds || !int(v.seed ?? 0, 0, 2 ** 32)) return null;
  if ((v.partial !== undefined && typeof v.partial !== 'boolean') || (v.skipped !== undefined && typeof v.skipped !== 'boolean')) return null;
  return { at: v.at, seed: (v.seed ?? 0) as number, ...(v.partial === true ? { partial: true } : {}), skipped: v.skipped === true, answers, startLevels, units, recordingIds };
}

export const metaRow = (r: Rec): MetaRow | null => {
  if (r.key === 'settings') return { key: 'settings', value: cleanSettings(r.value) };
  if (r.key === 'diagnostic') { const d = diagnosticValue(r.value); return d ? { key: 'diagnostic', value: d } : null; }
  return null;
};
