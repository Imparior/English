// AI export: one JSON document with the full attempt log, aggregates, per-construction state, the engine's rules and
// a plain description (FIELDS) of every field, so a person or an AI can analyze it without the source code.
// Every path of the document must be described in FIELDS (arrays are written as `[]`); export.test.ts enforces it.
import {
  type Attempt, type ConstructionProgress, DELAYED_MIN_DAYS, INTERVALS_DAYS, MAX_OPEN, MODES, type SkillMap, SETTLED_LEVEL, SHARES, STAGES,
  TRACK_OF_MODE, TRACKS, isPassive,
} from '../engine';
import { type Aggregates, aggregate } from './aggregate';

export const EXPORT_FORMAT = 'english-trainer-stats';
export const EXPORT_VERSION = 1;

export interface ConstructionMeta {
  id: string;
  pattern: string;
  unit: number;
}

export interface ExportInput {
  attempts: Attempt[];
  progress: Record<string, ConstructionProgress>;
  skills: SkillMap;
  constructions: ConstructionMeta[];
  now: number;
  appVersion?: string;
  tzOffsetMin?: number;
}

const MODE_NAMES: Record<string, string> = {
  A: 'comprehension', B: 'reverse translation', C: 'construction drill', D: 'transformation', E: 'listening', F: 'shadowing', G: 'quick answer', H: 'free speech',
};

export const FIELDS: Record<string, string> = {
  format: `Always "${EXPORT_FORMAT}".`,
  v: 'Export schema version (integer).',
  exportedAt: 'Export time, ms since 1970 (UTC). All other timestamps (ts, due, last, lastTs, firstTs) use the same unit.',
  appVersion: 'App version that wrote the file, when known.',
  fields: 'This dictionary: path -> description. `[]` in a path means "each element of the array".',

  engine: 'Rules the app used to decide what to show. Use them to judge whether the data fits the rules.',
  'engine.intervalsDays': 'Spaced repetition intervals in days, from the first to the last step.',
  'engine.ladder': 'The 8 stages of the construction ladder. A construction moves up after 2 clean check attempts at the same difficulty, holds on hints or mistakes, goes back after 2 failures.',
  'engine.ladder[].stage': 'Stage number 1..8. level = stages passed, so current stage = level + 1.',
  'engine.ladder[].id': 'Stage name: meaning, recognize, listen, produce-hint, produce-alone, other-topic, conversation, delayed.',
  'engine.ladder[].modes': 'Training modes whose check attempts count for this stage (empty: stage 1 = meaning screen, stage 8 = delayed attempts of any mode).',
  'engine.modes': 'The 8 training modes.',
  'engine.modes[].mode': 'Mode letter A..H.',
  'engine.modes[].name': 'Mode name.',
  'engine.modes[].track': 'Skill track fed by the mode: read, listen, produce or speak.',
  'engine.tracks': 'Skill tracks. passive = read + listen, active = produce + speak.',
  'engine.tracks[].track': 'Track name.',
  'engine.tracks[].group': 'passive or active.',
  'engine.maxOpen': 'At most this many unsettled constructions (level below settledLevel) are in rotation; a new one is introduced only when a slot is free and its prerequisites are settled.',
  'engine.settledLevel': 'Level from which a construction no longer occupies a slot and counts as a settled prerequisite.',
  'engine.delayedMinDays': 'Minimum days between reaching stage 8 and a delayed attempt that counts.',
  'engine.sessionShares': 'Time shares of a 30-minute session in minutes; other lengths scale proportionally.',
  'engine.sessionShares[].section': 'Section name: review, new, listening, production, shadowing, freeVoice, wrapup.',
  'engine.sessionShares[].minutes': 'Minutes of the 30-minute sample.',
  'engine.result': 'Result scale of an attempt: 0 failed, 1 partly right or heavy help, 2 correct, 3 correct and easy. Clean = result >= 2 and no hints.',

  totals: 'Counts over the whole log.',
  'totals.attempts': 'Number of attempts of every phase.',
  'totals.sessions': 'Number of distinct sessionId values.',
  'totals.firstTs': 'Time of the first attempt (null when empty).',
  'totals.lastTs': 'Time of the last attempt (null when empty).',
  'totals.minutes': 'Sum of durationMs over all attempts, in minutes.',
  'totals.graded': 'How attempts were graded.',
  'totals.graded.auto': 'Attempts graded by answer matching.',
  'totals.graded.self': 'Attempts graded by the learner with the 4 buttons.',
  'totals.graded.ai': 'Attempts graded from an imported AI report.',

  indicators: 'The 7 indicators, computed from the log: passive, active, grammar, speed, noHint, retention, coverage. Accuracy uses check and delayed attempts only unless noted.',
  'indicators.passive': 'Recognition: read + listen tracks.',
  'indicators.passive.n': 'Counted attempts.',
  'indicators.passive.pass': 'Attempts with result >= 2.',
  'indicators.passive.accuracy': 'pass / n, 0..1, null when n = 0.',
  'indicators.passive.cleanRate': 'Share of attempts correct without hints, 0..1.',
  'indicators.active': 'Production: produce + speak tracks. Same fields as passive.',
  'indicators.active.n': 'Counted attempts.',
  'indicators.active.pass': 'Attempts with result >= 2.',
  'indicators.active.accuracy': 'pass / n, 0..1, null when n = 0.',
  'indicators.active.cleanRate': 'Share of attempts correct without hints, 0..1.',
  'indicators.grammar': 'Grammar accuracy and the error tags, over all practice, check and delayed attempts.',
  'indicators.grammar.accuracy': 'Share of attempts that were correct (result >= 2) and had no error tag.',
  'indicators.grammar.taggedErrors': 'Total number of error tags written (one attempt can have several).',
  'indicators.grammar.untaggedMisses': 'Attempts with result <= 1 that carry no tag.',
  'indicators.grammar.byTag': 'Error tags, most frequent first.',
  'indicators.grammar.byTag[].tag': 'Error tag, e.g. article, tense, aux, word-order, preposition, agreement, plural, verb-form, negation, pronoun, vocab, spelling, other.',
  'indicators.grammar.byTag[].count': 'How many times the tag was written.',
  'indicators.grammar.byTag[].share': 'count / taggedErrors.',
  'indicators.grammar.byTag[].lastTs': 'Last time the tag was written.',
  'indicators.grammar.byTag[].constructionIds': 'Up to 3 constructions where the tag is most frequent.',
  'indicators.speed': 'Answer speed, from latencyMs of correct practice, check and delayed attempts.',
  'indicators.speed.medianLatencyMs': 'Median latency in ms (time from showing the task to the answer), null when no data.',
  'indicators.speed.byTrack': 'Median latency per track.',
  'indicators.speed.byTrack[].track': 'Track name.',
  'indicators.speed.byTrack[].medianLatencyMs': 'Median latency of correct attempts, ms.',
  'indicators.speed.byTrack[].n': 'Correct attempts used.',
  'indicators.speed.trend': 'Speed change per difficulty: older half vs newer half of the correct attempts. Different difficulties are never compared.',
  'indicators.speed.trend[].difficulty': 'Example difficulty 1..5.',
  'indicators.speed.trend[].n': 'Correct attempts at this difficulty.',
  'indicators.speed.trend[].earlyMs': 'Median latency of the older half (null below 4 attempts).',
  'indicators.speed.trend[].lateMs': 'Median latency of the newer half.',
  'indicators.speed.trend[].direction': 'faster (late is 10% or more below early), slower, flat, or unknown.',
  'indicators.noHint': 'Independence: how often the learner answers without a hint.',
  'indicators.noHint.rate': 'Share of practice, check and delayed attempts with hints = 0.',
  'indicators.noHint.last7DaysRate': 'Same, over the 7 days before exportedAt.',
  'indicators.noHint.n': 'Attempts used for rate.',
  'indicators.retention': 'Memory after a pause: delayed checks (stage 8 and reviews of mastered constructions after 3+ days, no hints).',
  'indicators.retention.delayedChecks': 'Number of attempts with phase delayed.',
  'indicators.retention.passRate': 'Share of delayed attempts with result >= 2.',
  'indicators.retention.cleanRate': 'Share of delayed attempts correct without hints.',
  'indicators.retention.byGap': 'Pass rate by the gap since the previous attempt of the same construction and track.',
  'indicators.retention.byGap[].gap': 'Gap bucket: under 3 days, 3-6 days, 7-13 days, 14+ days.',
  'indicators.retention.byGap[].n': 'Delayed attempts in the bucket.',
  'indicators.retention.byGap[].passRate': 'Share with result >= 2.',
  'indicators.coverage': 'How much of the content is in progress, from the ladder levels.',
  'indicators.coverage.introduced': 'Constructions the learner has started.',
  'indicators.coverage.total': 'Constructions in the content (null when unknown).',
  'indicators.coverage.owned': 'Constructions at level 8 (passed the delayed check).',
  'indicators.coverage.weak': 'Constructions where half or more of the last attempts were not clean.',
  'indicators.coverage.meanLevel': 'Average level of introduced constructions, 0..8.',
  'indicators.coverage.byLevel': 'Histogram of levels.',
  'indicators.coverage.byLevel[].level': 'Level 0..8 (stages passed).',
  'indicators.coverage.byLevel[].count': 'Constructions at this level.',

  tracks: 'Per skill track.',
  'tracks[].track': 'read, listen, produce or speak.',
  'tracks[].attempts': 'All attempts of the track, every phase.',
  'tracks[].checks': 'Check and delayed attempts of the track.',
  'tracks[].accuracy': 'Share of check/delayed attempts with result >= 2.',
  'tracks[].cleanRate': 'Share correct without hints.',
  'tracks[].medianLatencyMs': 'Median latency of correct non-learn attempts, ms.',
  'tracks[].noHintRate': 'Share of non-learn attempts without hints.',

  constructions: 'One row per construction that has an attempt or a ladder entry.',
  'constructions[].id': 'Construction id.',
  'constructions[].pattern': 'Pattern text, e.g. "be going to + V" (empty when the content is not loaded).',
  'constructions[].unit': 'Unit 1..12 (0 when unknown).',
  'constructions[].attempts': 'All attempts.',
  'constructions[].checks': 'Check and delayed attempts.',
  'constructions[].accuracy': 'Share of check/delayed attempts with result >= 2.',
  'constructions[].cleanRate': 'Share correct without hints.',
  'constructions[].medianLatencyMs': 'Median latency of correct non-learn attempts, ms.',
  'constructions[].lastTs': 'Time of the last attempt.',
  'constructions[].level': 'Ladder level 0..8 (stages passed), null when not introduced.',
  'constructions[].stage': 'Current ladder stage 1..8.',
  'constructions[].weak': 'True when half or more of the last attempts were not clean.',
  'constructions[].topTags': 'Up to 3 most frequent error tags.',
  'constructions[].skills': 'Spaced repetition state per track (only tracks that were practiced).',
  'constructions[].skills[].track': 'Track name.',
  'constructions[].skills[].intervalIdx': 'Index into engine.intervalsDays of the last scheduled interval.',
  'constructions[].skills[].intervalDays': 'That interval in days.',
  'constructions[].skills[].due': 'Time from which the next review is allowed.',
  'constructions[].skills[].streak': 'Clean attempts in a row.',
  'constructions[].skills[].lapses': 'Times the learner failed after having seen the item.',
  'constructions[].skills[].last': 'Time of the last attempt.',
  'constructions[].skills[].reps': 'Attempts counted by the scheduler.',

  days: 'One row per calendar day with attempts.',
  'days[].date': 'YYYY-MM-DD.',
  'days[].attempts': 'Attempts that day.',
  'days[].sessions': 'Distinct sessions that day.',
  'days[].minutes': 'Sum of durationMs, minutes.',
  'days[].accuracy': 'Share of check/delayed attempts with result >= 2.',

  log: 'Every attempt, oldest first. Nothing is dropped.',
  'log[].ts': 'Attempt time.',
  'log[].sessionId': 'Session the attempt belongs to.',
  'log[].constructionId': 'Construction practiced.',
  'log[].exampleId': 'Example shown (modes A, B, C, E, F).',
  'log[].itemId': 'Transform set (D), question (G) or speech topic (H).',
  'log[].mode': 'Training mode A..H (see engine.modes).',
  'log[].track': 'Skill track: read, listen, produce, speak.',
  'log[].phase': 'learn (first meaning screen), practice (help allowed, does not move the level), check (counts), delayed (3+ days later, counts).',
  'log[].hints': 'Hints used.',
  'log[].result': '0..3, see engine.result.',
  'log[].graded': 'auto (answer matching), self (4 buttons), ai (imported AI report).',
  'log[].errorTags': 'Error tags, see indicators.grammar.byTag[].tag.',
  'log[].latencyMs': 'Time from showing the task to the first answer, ms.',
  'log[].durationMs': 'Whole time spent on the task, ms.',
  'log[].difficulty': 'Difficulty of the example 1..5. Compare attempts only at the same difficulty.',
  'log[].attemptNo': 'Running number of attempts for this construction.',
  'log[].recordingId': 'Id of the saved voice recording, when there is one.',
  'log[].topic': 'Topic of the example: daily, work, usLife, hobby, opinion.',
};

export interface ExportDoc {
  format: typeof EXPORT_FORMAT;
  v: number;
  exportedAt: number;
  appVersion?: string;
  fields: Record<string, string>;
  engine: {
    intervalsDays: number[];
    ladder: { stage: number; id: string; modes: string[] }[];
    modes: { mode: string; name: string; track: string }[];
    tracks: { track: string; group: 'passive' | 'active' }[];
    maxOpen: number;
    settledLevel: number;
    delayedMinDays: number;
    sessionShares: { section: string; minutes: number }[];
    result: string;
  };
  totals: Aggregates['totals'];
  indicators: Aggregates['indicators'];
  tracks: Aggregates['tracks'];
  constructions: (Omit<Aggregates['constructions'][number], 'constructionId'> & {
    pattern: string;
    unit: number;
    id: string;
    skills: { track: string; intervalIdx: number; intervalDays: number; due: number; streak: number; lapses: number; last: number; reps: number }[];
  })[];
  days: Aggregates['days'];
  log: Attempt[];
}

const omitConstructionId = ({ constructionId: _id, ...rest }: Aggregates['constructions'][number]) => rest;

export function buildExport(i: ExportInput): ExportDoc {
  const agg = aggregate(i.attempts, { now: i.now, ...(i.tzOffsetMin !== undefined ? { tzOffsetMin: i.tzOffsetMin } : {}), progress: i.progress, ...(i.constructions.length ? { totalConstructions: i.constructions.length } : {}) });
  const meta = new Map(i.constructions.map((c) => [c.id, c]));
  return {
    format: EXPORT_FORMAT,
    v: EXPORT_VERSION,
    exportedAt: i.now,
    ...(i.appVersion ? { appVersion: i.appVersion } : {}),
    fields: FIELDS,
    engine: {
      intervalsDays: [...INTERVALS_DAYS],
      ladder: STAGES.map((s) => ({ stage: s.stage, id: s.id, modes: [...s.modes] })),
      modes: MODES.map((m) => ({ mode: m, name: MODE_NAMES[m] as string, track: TRACK_OF_MODE[m] })),
      tracks: TRACKS.map((t) => ({ track: t, group: isPassive(t) ? 'passive' : 'active' })),
      maxOpen: MAX_OPEN, settledLevel: SETTLED_LEVEL, delayedMinDays: DELAYED_MIN_DAYS,
      sessionShares: Object.entries(SHARES).map(([section, minutes]) => ({ section, minutes })),
      result: '0 failed, 1 partly right, 2 correct, 3 correct and easy',
    },
    totals: agg.totals,
    indicators: agg.indicators,
    tracks: agg.tracks,
    constructions: agg.constructions.map((c) => ({
      ...omitConstructionId(c), id: c.constructionId, pattern: meta.get(c.constructionId)?.pattern ?? '', unit: meta.get(c.constructionId)?.unit ?? 0,
      skills: TRACKS.flatMap((t) => {
        const s = i.skills[`${c.constructionId}|${t}`];
        return s ? [{ track: t, intervalIdx: s.intervalIdx, intervalDays: INTERVALS_DAYS[s.intervalIdx] as number, due: s.due, streak: s.streak, lapses: s.lapses, last: s.last, reps: s.reps }] : [];
      }),
    })),
    days: agg.days,
    log: [...i.attempts].sort((a, b) => a.ts - b.ts),
  };
}

export const exportJSON = (i: ExportInput): string => JSON.stringify(buildExport(i), null, 1);

/** All paths of a JSON value in FIELDS notation (arrays as `[]`). Skips the `fields` dictionary itself. */
export function docPaths(v: unknown, prefix = '', out = new Set<string>()): Set<string> {
  if (Array.isArray(v)) {
    for (const x of v) docPaths(x, `${prefix}[]`, out);
  } else if (typeof v === 'object' && v !== null) {
    for (const [k, x] of Object.entries(v)) {
      const p = prefix ? `${prefix}.${k}` : k;
      if (p === 'fields') { out.add(p); continue; }
      out.add(p);
      docPaths(x, p, out);
    }
  }
  return out;
}

/** Paths present in the document but not described in FIELDS (empty when the export is self-explaining). */
export const undocumentedPaths = (doc: unknown): string[] => [...docPaths(doc)].filter((p) => !(p in FIELDS)).sort();
