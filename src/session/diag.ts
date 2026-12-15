// Diagnostic flow (pure): probes in three parts (read, listen, produce), adaptive skips, the answer record, start levels.
import type { Example } from '../content';
import {
  type Attempt, makeAttemptId, type ContentIndex, type DiagnosticOutcome, type DiagnosticPlan, type Probe, type ProbeResult, type Result, EST_SECONDS, checkAnswer, mapDiagnostic,
  mulberry32, selectProbes, shouldSkipProbe, applyDiagnostic, type LearnerState,
} from '../engine';
import type { DiagnosticAnswer, DiagnosticRecord } from '../storage';
import { acceptedOf, meaningOptions } from './task';

export type DiagPart = 'read' | 'listen' | 'produce';
export const DIAG_PARTS: DiagPart[] = ['read', 'listen', 'produce'];
export const PART_RU: Record<DiagPart, string> = { read: 'Чтение', listen: 'Слух', produce: 'Перевод' };

export const makePlan = (content: ContentIndex, seed: number): DiagnosticPlan => selectProbes(content, mulberry32(seed));

/** Probes in the order they are asked: all read, then all listen, then all produce (units ascending). */
export function orderedProbes(plan: DiagnosticPlan): Probe[] {
  return DIAG_PARTS.flatMap((part) => plan.probes.filter((p) => p.track === part));
}

const resultsOf = (answers: DiagnosticAnswer[]): ProbeResult[] => answers.map((a) => ({ probeId: a.probeId, result: a.result, hints: a.hints }));

export interface NextProbe {
  probe: Probe;
  part: DiagPart;
  /** 1-based position inside the part, and the part size (counting skipped probes out). */
  index: number;
  total: number;
}

/** The first probe not answered yet and not skipped by the adaptive rules; null = nothing left. */
export function nextProbe(plan: DiagnosticPlan, answers: DiagnosticAnswer[]): NextProbe | null {
  const done = new Set(answers.map((a) => a.probeId));
  const results = resultsOf(answers);
  const order = orderedProbes(plan);
  for (const probe of order) {
    if (done.has(probe.id)) continue;
    if (shouldSkipProbe(probe, plan.probes, results)) continue;
    const part = probe.track as DiagPart;
    const inPart = order.filter((p) => p.track === part && (done.has(p.id) || !shouldSkipProbe(p, plan.probes, results)));
    return { probe, part, index: inPart.findIndex((p) => p.id === probe.id) + 1, total: inPart.length };
  }
  return null;
}

/** Minutes left by the planner's estimates (probes still to ask + 1 minute for the voice step). */
export function minutesLeft(plan: DiagnosticPlan, answers: DiagnosticAnswer[]): number {
  const done = new Set(answers.map((a) => a.probeId));
  const results = resultsOf(answers);
  const sec = plan.probes.filter((p) => !done.has(p.id) && !shouldSkipProbe(p, plan.probes, results)).reduce((s, p) => s + EST_SECONDS[p.mode], 0);
  return Math.max(1, Math.ceil(sec / 60));
}

/** What a probe shows. */
export function probeView(content: ContentIndex, probe: Probe) {
  const example = content.examples.get(probe.exampleId);
  if (!example) return null;
  return { example, options: probe.track === 'produce' ? [] : meaningOptions(content, example, probe.id), accepted: acceptedOf(example) };
}

export function answerChoice(probe: Probe, o: { text?: string; correct: boolean; at: number; promptEn?: string; skipped?: boolean }): DiagnosticAnswer {
  return {
    probeId: probe.id, result: o.correct ? 2 : 0, hints: 0, at: o.at, correct: o.correct, ...(o.skipped ? { skipped: true } : {}),
    ...(o.text !== undefined ? { answerText: o.text } : {}), ...(o.promptEn ? { promptEn: o.promptEn } : {}),
  };
}

/** Typed probe (produce): a match is 2, anything else 0. The text is kept exactly as typed. */
export function answerTyped(probe: Probe, o: { text: string; accepted: string[]; promptRu: string; at: number; skipped?: boolean }): DiagnosticAnswer {
  const ok = !o.skipped && checkAnswer(o.text, o.accepted).kind === 'match';
  const result: Result = ok ? 2 : 0;
  return {
    probeId: probe.id, result, hints: 0, at: o.at, correct: ok, ...(o.skipped ? { skipped: true } : {}),
    answerText: o.text.slice(0, 1000), promptRu: o.promptRu, acceptedSnapshot: o.accepted.slice(0, 20), 
  };
}

/** The answer record of a TYPED probe (produce) as an attempt of the log with phase 'diagnostic' (M9). It carries no ladder level (the diagnostic maps its results to
 * start levels itself and the engine ignores this phase), but the AI review queue sees the typed text. A "Не знаю" has nothing to review: no attempt. */
export function diagnosticAttempt(probe: Probe, answer: DiagnosticAnswer, o: { example: Example; counter: number; attemptNo: number }): Attempt | null {
  if (probe.track !== 'produce' || answer.skipped || !answer.answerText?.trim()) return null;
  const match = answer.correct === true;
  return {
    id: makeAttemptId(answer.at, 'diagnostic', o.counter), ts: answer.at, sessionId: 'diagnostic', constructionId: probe.constructionId, exampleId: o.example.id, mode: 'B', track: 'produce',
    phase: 'diagnostic', hints: 0, result: answer.result, graded: 'auto', errorTags: [], latencyMs: 0, durationMs: 0, difficulty: o.example.difficulty, attemptNo: o.attemptNo, topic: o.example.topic,
    promptRu: answer.promptRu ?? o.example.ru, promptEn: o.example.en, answerText: answer.answerText, acceptedSnapshot: answer.acceptedSnapshot ?? [], autoVerdict: match ? 'match' : 'no-match', hintsUsed: [],
  };
}

export const startRecord = (seed: number, at: number): DiagnosticRecord => ({ at, seed, partial: true, skipped: false, answers: [], startLevels: {}, units: [], recordingIds: [] });
export const skippedRecord = (seed: number, at: number): DiagnosticRecord => ({ at, seed, skipped: true, answers: [], startLevels: {}, units: [], recordingIds: [] });

export interface DiagnosticDone { record: DiagnosticRecord; outcome: DiagnosticOutcome; learner: LearnerState }

/** Finish: map answers to start levels and introduce the owned constructions at their level. */
export function finishDiagnostic(content: ContentIndex, plan: DiagnosticPlan, record: DiagnosticRecord, learner: LearnerState, now: number): DiagnosticDone {
  const outcome = mapDiagnostic(content, plan.probes, resultsOf(record.answers));
  const { partial: _p, ...rest } = record;
  return {
    record: { ...rest, at: now, startLevels: outcome.startLevels, units: outcome.units },
    outcome, learner: applyDiagnostic(learner, outcome.startLevels, now),
  };
}

/** Result screen words per unit: known (3+ stages passed), partly (recognized), new. */
export type UnitStatus = 'known' | 'partly' | 'new';
export const unitStatus = (level: number): UnitStatus => (level >= 3 ? 'known' : level >= 1 ? 'partly' : 'new');

/** The three voice samples of the diagnostic (stage 8): fixed prompts, ~20 s each, saved as recordings with mode D. Nothing is graded. */
export interface DiagVoiceSample { id: 'read' | 'answer' | 'story'; title: string; help: string; en?: string; ru?: string; promptEn?: string; promptRu?: string }
export const DIAG_VOICE_SAMPLES: DiagVoiceSample[] = [
  { id: 'read', title: 'Чтение вслух', help: 'Прочитай вслух в обычном темпе', en: 'We ended up ordering pizza because the kitchen was closed.' },
  { id: 'answer', title: 'Ответ на вопрос', help: 'Ответь 1–2 фразами по-английски', en: 'What do you usually do on weekends?' },
  { id: 'story', title: 'Рассказ о себе', help: 'Расскажи по-английски о работе и о том, что любишь делать', ru: 'Расскажи о своей работе и о том, чем любишь заниматься в свободное время.' },
];
export const DIAG_VOICE_MAX_MS = 30_000;
