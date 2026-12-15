// Construction ladder (8 stages), advance / hold / back rules, derived level, weak spots, same-difficulty comparison.
// Level is computed from `check` and `delayed` attempts only (plus the one `learn` confirmation of stage 1).
// Everything is a pure reducer over attempts: `stepProgress(progress, attempt)`; `deriveProgress` replays a log.
import type { Difficulty, Topic } from '../content/types';
import { type Attempt, DAY_MS, type Mode, STAGE_CARD_HINT, isClean, isDelayedMode } from './types';

export const STAGES = [
  { stage: 1, id: 'meaning', ru: 'смысл', modes: [] as Mode[] },
  { stage: 2, id: 'recognize', ru: 'узнавание', modes: ['A'] as Mode[] },
  { stage: 3, id: 'listen', ru: 'на слух', modes: ['E'] as Mode[] },
  { stage: 4, id: 'produce-hint', ru: 'с подсказкой', modes: ['C'] as Mode[] },
  { stage: 5, id: 'produce-alone', ru: 'сам', modes: ['B', 'D'] as Mode[] },
  { stage: 6, id: 'other-topic', ru: 'другая тема', modes: ['B', 'C', 'D'] as Mode[] },
  { stage: 7, id: 'conversation', ru: 'разговор', modes: ['G', 'H'] as Mode[] },
  { stage: 8, id: 'delayed', ru: 'отложенная проверка', modes: [] as Mode[] },
] as const;
export const MAX_LEVEL = 8;
/** Days that must pass after reaching stage 8 before a `delayed` attempt counts. */
export const DELAYED_MIN_DAYS = 3;
/** Stage 4 is "produce WITH hint": a hinted correct answer is clean there. */
export const HINT_OK_STAGES = new Set([4]);
/** Consecutive holds after which the target difficulty drops by one. */
export const HOLDS_TO_EASE = 3;
const WINDOW_MAX = 6;
const RECENT_MAX = 6;

export interface WindowEntry {
  result: number;
  hints: number;
  difficulty: Difficulty;
  topic?: Topic;
}

export interface ConstructionProgress {
  constructionId: string;
  /** Stages passed 0..8. Current stage = level + 1 (capped at 8); level 8 = owned. */
  level: number;
  /** Level it started with (1 + diagnostic skips). */
  startLevel: number;
  /** ms when the current stage was entered (introduction or last transition). */
  enteredAt: number;
  /** Counted check attempts since entering the stage. */
  window: WindowEntry[];
  /** Consecutive holds at this stage. */
  holds: number;
  /** Topics used while at stage 5, stage 6 asks for another topic. */
  homeTopics: Topic[];
  /** Latest results (0..3, hinted correct answers count as 1.5 -> stored as "not clean" flag) for weak spot detection. */
  recent: { result: number; clean: boolean }[];
  advances: number;
  backs: number;
  /** ms of the last attempt of any phase except learn. */
  lastTs: number;
}

export type Decision = 'advance' | 'hold' | 'back' | 'ignored';
export interface StepResult {
  progress: ConstructionProgress;
  decision: Decision;
}

export const stageOf = (p: { level: number }) => Math.min(MAX_LEVEL, p.level + 1);
export const isOwned = (p: { level: number }) => p.level >= MAX_LEVEL;

export function newProgress(constructionId: string, now: number, startLevel = 0): ConstructionProgress {
  const level = Math.max(0, Math.min(MAX_LEVEL, Math.floor(startLevel)));
  return { constructionId, level, startLevel: level, enteredAt: now, window: [], holds: 0, homeTopics: [], recent: [], advances: 0, backs: 0, lastTs: now };
}

/** Difficulty the planner should serve at the current stage (1..5). Rises with level, eases after repeated holds. */
export function targetDifficulty(p: Pick<ConstructionProgress, 'level' | 'holds'>): Difficulty {
  const d = 1 + Math.floor(p.level / 2) - (p.holds >= HOLDS_TO_EASE ? 1 : 0);
  return Math.max(1, Math.min(5, d)) as Difficulty;
}

function counts(p: ConstructionProgress, a: Attempt): boolean {
  const stage = stageOf(p);
  if (a.phase === 'diagnostic') return false;
  if (isOwned(p)) return a.phase === 'delayed' && isDelayedMode(a.mode);
  if (stage === 1) return a.phase === 'learn' && a.result >= 1;
  if (stage === 8) return a.phase === 'delayed' && isDelayedMode(a.mode) && a.ts - p.enteredAt >= DELAYED_MIN_DAYS * DAY_MS;
  if (a.phase !== 'check') return false;
  const def = STAGES[stage - 1];
  if (!def || !def.modes.includes(a.mode)) return false;
  if (stage === 6 && a.topic && p.homeTopics.includes(a.topic)) return false;
  return true;
}

const passes = (e: WindowEntry, stage: number) => e.result >= 2 && (e.hints === 0 || HINT_OK_STAGES.has(stage));

/** Same-difficulty rule: only entries with the difficulty of the newest attempt are compared. */
export function sameDifficultyTail(entries: WindowEntry[], n = 2): WindowEntry[] {
  const last = entries[entries.length - 1];
  if (!last) return [];
  return entries.filter((e) => e.difficulty === last.difficulty).slice(-n);
}

/** Hints the learner asked for. The construction card that stage 1-4 produce tasks show by themselves is not one: kind `stage-card`, and
 * (for logs written before that kind existed) a `construction-card` in a mode C task while the construction is at stage 4 or below. */
export function askedHints(a: Pick<Attempt, 'hints' | 'hintsUsed' | 'mode'>, stage: number): number {
  if (!a.hintsUsed) return a.hints;
  const builtIn = (k: string) => k === STAGE_CARD_HINT || (k === 'construction-card' && a.mode === 'C' && stage <= 4);
  return a.hintsUsed.filter((h) => !builtIn(h.kind)).length;
}

/** Reducer: one attempt in, new progress + decision out. Pure (returns a new object). */
export function stepProgress(prev: ConstructionProgress, a: Attempt): StepResult {
  let p: ConstructionProgress = { ...prev };
  // weak-spot memory sees every practice, check and delayed attempt, but a built-in stage card is not a hint (M7); diagnostic answers are not seen at all
  if (a.phase !== 'learn' && a.phase !== 'diagnostic') {
    p.recent = [...p.recent, { result: a.result, clean: isClean({ result: a.result, hints: askedHints(a, stageOf(prev)) }) }].slice(-RECENT_MAX);
    p.lastTs = a.ts;
  }
  if (!counts(prev, a)) return { progress: p, decision: 'ignored' };

  const stage = stageOf(prev);
  // stage 1 and owned handling are special: no window
  if (stage === 1 && !isOwned(prev)) return { progress: advance(p, a), decision: 'advance' };
  if (isOwned(prev)) {
    // retention check after ownership: a failed delayed check sends the construction back to stage 8
    if (a.result === 0) return { progress: back(p, a), decision: 'back' };
    return { progress: { ...p, holds: 0 }, decision: 'hold' };
  }

  const entry: WindowEntry = { result: a.result, hints: a.hints, difficulty: a.difficulty, ...(a.topic ? { topic: a.topic } : {}) };
  p.window = [...p.window, entry].slice(-WINDOW_MAX);
  const tail = sameDifficultyTail(p.window, 2);
  if (tail.length >= 2 && tail.every((e) => passes(e, stage))) return { progress: advance(p, a), decision: 'advance' };
  if (stage === 8) {
    // delayed check: one clean delayed attempt is enough to own it; a failure goes back
    if (passes(entry, stage)) return { progress: advance(p, a), decision: 'advance' };
  }
  if (tail.length >= 2 && tail.every((e) => e.result === 0)) return { progress: back(p, a), decision: 'back' };
  if (stage === 8 && a.result === 0) return { progress: back(p, a), decision: 'back' };
  return { progress: { ...p, holds: p.holds + 1 }, decision: 'hold' };
}

function advance(p: ConstructionProgress, a: Attempt): ConstructionProgress {
  const stage = stageOf(p);
  // home topics = the topics of the two answers that passed stage 5, so stage 6 always has "another topic" to ask for
  const homeTopics = stage === 5 ? [...new Set(sameDifficultyTail(p.window, 2).map((e) => e.topic).filter((t): t is Topic => !!t))] : p.homeTopics;
  return { ...p, level: Math.min(MAX_LEVEL, p.level + 1), enteredAt: a.ts, window: [], holds: 0, homeTopics, advances: p.advances + 1 };
}

function back(p: ConstructionProgress, a: Attempt): ConstructionProgress {
  return { ...p, level: Math.max(0, p.level - 1), enteredAt: a.ts, window: [], holds: 0, backs: p.backs + 1 };
}

/** Replay a log for one construction (sorted by ts). Derived state: nothing else needs to be stored. */
export function deriveProgress(constructionId: string, attempts: Attempt[], opts: { startLevel?: number; start?: number } = {}): ConstructionProgress {
  const mine = attempts.filter((a) => a.constructionId === constructionId).sort((x, y) => x.ts - y.ts);
  let p = newProgress(constructionId, opts.start ?? mine[0]?.ts ?? 0, opts.startLevel ?? 0);
  for (const a of mine) p = stepProgress(p, a).progress;
  return p;
}

// ---- weak spots --------------------------------------------------------------------------------------------

/** Share of recent attempts that were not clean (0..1), or 0 when fewer than 3 samples. */
export function weakness(p: Pick<ConstructionProgress, 'recent'>): number {
  if (p.recent.length < 3) return 0;
  return p.recent.filter((r) => !r.clean).length / p.recent.length;
}
export const WEAK_THRESHOLD = 0.5;
export const isWeak = (p: ConstructionProgress) => weakness(p) >= WEAK_THRESHOLD;

// ---- same-difficulty comparison ------------------------------------------------------------------------------

export interface DifficultyTrend {
  difficulty: Difficulty;
  n: number;
  /** Pass rate of the older half and the newer half; null when fewer than 4 attempts. */
  early: number | null;
  late: number | null;
  direction: 'up' | 'down' | 'flat' | 'unknown';
}

/** Compare performance only between attempts of the same difficulty (never across difficulties). */
export function sameDifficultyTrends(attempts: Pick<Attempt, 'ts' | 'result' | 'difficulty' | 'phase'>[]): DifficultyTrend[] {
  const out: DifficultyTrend[] = [];
  for (let d = 1; d <= 5; d++) {
    const xs = attempts.filter((a) => a.difficulty === d && (a.phase === 'check' || a.phase === 'delayed')).sort((x, y) => x.ts - y.ts);
    if (!xs.length) continue;
    const rate = (ys: typeof xs) => ys.filter((y) => y.result >= 2).length / ys.length;
    if (xs.length < 4) {
      out.push({ difficulty: d as Difficulty, n: xs.length, early: null, late: null, direction: 'unknown' });
      continue;
    }
    const h = Math.floor(xs.length / 2);
    const early = rate(xs.slice(0, h));
    const late = rate(xs.slice(h));
    const direction = late - early > 0.1 ? 'up' : early - late > 0.1 ? 'down' : 'flat';
    out.push({ difficulty: d as Difficulty, n: xs.length, early, late, direction });
  }
  return out;
}
