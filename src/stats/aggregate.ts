// Attempt log -> aggregates. The 7 indicators: passive accuracy, active accuracy, grammar accuracy by error tag,
// speed (latency), no-hint rate, retention (delayed checks), coverage. Derived from the log, never stored.
// Pure: callers pass `now`. Level/stage come from the engine (check + delayed attempts only).
import {
  type Attempt, type ConstructionProgress, DAY_MS, type Track, TRACKS, isClean, isOwned, isPass, isPassive, isWeak, sameDifficultyTrends, stageOf,
} from '../engine';

export interface Rate {
  n: number;
  pass: number;
  /** Correct answers / n (hints allowed). Null when n = 0. */
  accuracy: number | null;
  /** Correct without hints / n. */
  cleanRate: number | null;
}

export interface TrackStat {
  track: Track;
  /** All attempts of every phase. */
  attempts: number;
  /** Check + delayed attempts (the ones that count for level). */
  checks: number;
  accuracy: number | null;
  cleanRate: number | null;
  /** Median latency of correct attempts, ms. */
  medianLatencyMs: number | null;
  noHintRate: number | null;
}

export interface TagStat {
  tag: string;
  count: number;
  /** Share of all tagged errors. */
  share: number;
  lastTs: number;
  /** Up to 3 constructions with most errors of this tag. */
  constructionIds: string[];
}

export interface LatencyTrend {
  difficulty: number;
  n: number;
  earlyMs: number | null;
  lateMs: number | null;
  direction: 'faster' | 'slower' | 'flat' | 'unknown';
}

export interface RetentionBucket {
  gap: '3-6 days' | '7-13 days' | '14+ days' | 'under 3 days';
  n: number;
  passRate: number | null;
}

export interface ConstructionStat {
  constructionId: string;
  attempts: number;
  checks: number;
  accuracy: number | null;
  cleanRate: number | null;
  medianLatencyMs: number | null;
  lastTs: number | null;
  level: number | null;
  stage: number | null;
  weak: boolean;
  topTags: string[];
}

export interface DayStat {
  /** UTC date (or local with tzOffsetMin) as YYYY-MM-DD. */
  date: string;
  attempts: number;
  sessions: number;
  minutes: number;
  accuracy: number | null;
}

export interface Indicators {
  passive: Rate;
  active: Rate;
  grammar: { accuracy: number | null; taggedErrors: number; untaggedMisses: number; byTag: TagStat[] };
  speed: { medianLatencyMs: number | null; byTrack: { track: Track; medianLatencyMs: number | null; n: number }[]; trend: LatencyTrend[] };
  noHint: { rate: number | null; last7DaysRate: number | null; n: number };
  retention: { delayedChecks: number; passRate: number | null; cleanRate: number | null; byGap: RetentionBucket[] };
  coverage: {
    introduced: number;
    total: number | null;
    owned: number;
    weak: number;
    meanLevel: number | null;
    byLevel: { level: number; count: number }[];
  };
  /** How much of the grading was checked by an AI and how much rests on templates or the learner's own grade. */
  verification: Verification;
}

export interface Verification {
  /** Practice, check and delayed attempts (the answers that are graded). */
  n: number;
  /** Graded 'ai': an AI review was applied or the result came from an AI report. */
  aiVerified: number;
  /** Graded 'auto' (matched templates) or 'self' (learner's buttons). */
  templateOrSelf: number;
  /** templateOrSelf / n, 0..1; null when n = 0. */
  unverifiedShare: number | null;
  /** Attempts that saved the typed answer (they can be sent to an AI). */
  withAnswerText: number;
  /** With answer text, an id and no AI review yet: the review queue. */
  awaitingReview: number;
  /** Applied AI reviews by verdict. */
  verdicts: { correct: number; acceptable: number; incorrect: number };
  /** AI-reviewed attempts where the AI result passes and the earlier auto / self result did not, and the reverse. */
  flippedToPass: number;
  flippedToFail: number;
}

export interface Aggregates {
  totals: { attempts: number; sessions: number; firstTs: number | null; lastTs: number | null; minutes: number; graded: { auto: number; self: number; ai: number } };
  indicators: Indicators;
  tracks: TrackStat[];
  constructions: ConstructionStat[];
  days: DayStat[];
}

export interface AggregateContext {
  now: number;
  /** Local time zone offset in minutes (default 0 = UTC) for the day buckets. */
  tzOffsetMin?: number;
  progress?: Record<string, ConstructionProgress>;
  /** Number of constructions in the content (for coverage). */
  totalConstructions?: number;
}

const round = (x: number, d = 3) => Math.round(x * 10 ** d) / 10 ** d;
export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const h = s.length >> 1;
  return s.length % 2 ? (s[h] as number) : Math.round(((s[h - 1] as number) + (s[h] as number)) / 2);
}
export function rate(as: Pick<Attempt, 'result' | 'hints'>[]): Rate {
  const pass = as.filter(isPass).length;
  const clean = as.filter(isClean).length;
  return { n: as.length, pass, accuracy: as.length ? round(pass / as.length) : null, cleanRate: as.length ? round(clean / as.length) : null };
}
const counted = (a: Attempt) => a.phase === 'check' || a.phase === 'delayed';
/** The placement diagnostic (phase 'diagnostic') is neither practice nor a check: it is kept in the log for review, not counted in speed or accuracy. */
const nonLearn = (a: Attempt) => a.phase !== 'learn' && a.phase !== 'diagnostic';
/** Correct, non-learn attempts with a measured latency (AI-graded attempts have none). */
const timed = (a: Attempt) => nonLearn(a) && isPass(a) && a.latencyMs > 0;
const dayKey = (ts: number, tz: number) => new Date(Math.floor((ts + tz * 60_000) / DAY_MS) * DAY_MS).toISOString().slice(0, 10);

function gapBucket(days: number): RetentionBucket['gap'] {
  return days < 3 ? 'under 3 days' : days < 7 ? '3-6 days' : days < 14 ? '7-13 days' : '14+ days';
}

export function aggregate(attemptsIn: Attempt[], ctx: AggregateContext): Aggregates {
  const attempts = [...attemptsIn].sort((a, b) => a.ts - b.ts);
  const tz = ctx.tzOffsetMin ?? 0;
  const checks = attempts.filter(counted);
  const active = attempts.filter(nonLearn);

  // tracks
  const tracks: TrackStat[] = TRACKS.map((track) => {
    const all = attempts.filter((a) => a.track === track);
    const cs = all.filter(counted);
    const r = rate(cs);
    const nl = all.filter(nonLearn);
    return {
      track, attempts: all.length, checks: cs.length, accuracy: r.accuracy, cleanRate: r.cleanRate,
      medianLatencyMs: median(nl.filter(timed).map((a) => a.latencyMs)),
      noHintRate: nl.length ? round(nl.filter((a) => a.hints === 0).length / nl.length) : null,
    };
  });

  // grammar by error tag
  const tagMap = new Map<string, { count: number; lastTs: number; byC: Map<string, number> }>();
  let tagged = 0;
  let untagged = 0;
  for (const a of active) {
    if (a.errorTags.length) {
      tagged += a.errorTags.length;
      for (const t of a.errorTags) {
        const e = tagMap.get(t) ?? { count: 0, lastTs: 0, byC: new Map() };
        e.count++;
        e.lastTs = Math.max(e.lastTs, a.ts);
        e.byC.set(a.constructionId, (e.byC.get(a.constructionId) ?? 0) + 1);
        tagMap.set(t, e);
      }
    } else if (a.result <= 1) untagged++;
  }
  const byTag: TagStat[] = [...tagMap.entries()]
    .map(([tag, e]) => ({
      tag, count: e.count, share: round(e.count / Math.max(1, tagged)), lastTs: e.lastTs,
      constructionIds: [...e.byC.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 3).map((x) => x[0]),
    }))
    .sort((a, b) => b.count - a.count || (a.tag < b.tag ? -1 : 1));
  const withoutErrors = active.filter((a) => a.errorTags.length === 0 && a.result >= 2).length;

  // speed: same-difficulty comparison of latency of correct answers (early half vs late half)
  const trend: LatencyTrend[] = [];
  for (let d = 1; d <= 5; d++) {
    const xs = active.filter((a) => a.difficulty === d && timed(a));
    if (!xs.length) continue;
    if (xs.length < 4) { trend.push({ difficulty: d, n: xs.length, earlyMs: null, lateMs: null, direction: 'unknown' }); continue; }
    const h = xs.length >> 1;
    const e = median(xs.slice(0, h).map((a) => a.latencyMs)) as number;
    const l = median(xs.slice(h).map((a) => a.latencyMs)) as number;
    trend.push({ difficulty: d, n: xs.length, earlyMs: e, lateMs: l, direction: l < e * 0.9 ? 'faster' : l > e * 1.1 ? 'slower' : 'flat' });
  }

  // no-hint rate
  const recent = active.filter((a) => a.ts > ctx.now - 7 * DAY_MS);
  const noHintN = active.filter((a) => a.hints === 0).length;

  // retention: delayed checks and the gap since the previous attempt of the same construction x track
  const lastBy = new Map<string, number>();
  const gaps: Record<RetentionBucket['gap'], Attempt[]> = { 'under 3 days': [], '3-6 days': [], '7-13 days': [], '14+ days': [] };
  for (const a of attempts) {
    const k = `${a.constructionId}|${a.track}`;
    const prev = lastBy.get(k);
    if (a.phase === 'delayed' && prev !== undefined) gaps[gapBucket((a.ts - prev) / DAY_MS)].push(a);
    lastBy.set(k, a.ts);
  }
  const delayed = attempts.filter((a) => a.phase === 'delayed');
  const dr = rate(delayed);

  // constructions
  const ids = [...new Set([...attempts.map((a) => a.constructionId), ...Object.keys(ctx.progress ?? {})])].sort();
  const constructions: ConstructionStat[] = ids.map((id) => {
    const mine = attempts.filter((a) => a.constructionId === id);
    const cs = mine.filter(counted);
    const r = rate(cs);
    const p = ctx.progress?.[id];
    const tags = new Map<string, number>();
    for (const a of mine) for (const t of a.errorTags) tags.set(t, (tags.get(t) ?? 0) + 1);
    return {
      constructionId: id, attempts: mine.length, checks: cs.length, accuracy: r.accuracy, cleanRate: r.cleanRate,
      medianLatencyMs: median(mine.filter(timed).map((a) => a.latencyMs)), lastTs: mine.length ? (mine[mine.length - 1] as Attempt).ts : null,
      level: p ? p.level : null, stage: p ? stageOf(p) : null, weak: p ? isWeak(p) : false,
      topTags: [...tags.entries()].sort((x, y) => y[1] - x[1] || (x[0] < y[0] ? -1 : 1)).slice(0, 3).map((x) => x[0]),
    };
  });

  // coverage
  const ps = Object.values(ctx.progress ?? {});
  const byLevel = Array.from({ length: 9 }, (_, level) => ({ level, count: ps.filter((p) => p.level === level).length }));

  // verification: template / self grading vs AI
  const aiN = active.filter((a) => a.graded === 'ai').length;
  const reviewed = attempts.filter((a) => a.aiReview);
  const verification: Verification = {
    n: active.length, aiVerified: aiN, templateOrSelf: active.length - aiN,
    unverifiedShare: active.length ? round((active.length - aiN) / active.length) : null,
    withAnswerText: attempts.filter((a) => a.answerText).length,
    awaitingReview: attempts.filter((a) => a.answerText && a.id && !a.aiReview).length,
    verdicts: {
      correct: reviewed.filter((a) => a.aiReview?.verdict === 'correct').length,
      acceptable: reviewed.filter((a) => a.aiReview?.verdict === 'acceptable').length,
      incorrect: reviewed.filter((a) => a.aiReview?.verdict === 'incorrect').length,
    },
    flippedToPass: reviewed.filter((a) => a.preReview && !isPass(a.preReview) && isPass(a)).length,
    flippedToFail: reviewed.filter((a) => a.preReview && isPass(a.preReview) && !isPass(a)).length,
  };

  // days
  const dayMap = new Map<string, Attempt[]>();
  for (const a of attempts) {
    const k = dayKey(a.ts, tz);
    const l = dayMap.get(k);
    if (l) l.push(a);
    else dayMap.set(k, [a]);
  }
  const days: DayStat[] = [...dayMap.entries()].sort((a, b) => (a[0] < b[0] ? -1 : 1)).map(([date, as]) => ({
    date, attempts: as.length, sessions: new Set(as.map((a) => a.sessionId)).size, minutes: round(as.reduce((s, a) => s + a.durationMs, 0) / 60_000, 1),
    accuracy: rate(as.filter(counted)).accuracy,
  }));

  return {
    totals: {
      attempts: attempts.length, sessions: new Set(attempts.map((a) => a.sessionId)).size, firstTs: attempts[0]?.ts ?? null,
      lastTs: attempts[attempts.length - 1]?.ts ?? null, minutes: round(attempts.reduce((s, a) => s + a.durationMs, 0) / 60_000, 1),
      graded: { auto: attempts.filter((a) => a.graded === 'auto').length, self: attempts.filter((a) => a.graded === 'self').length, ai: attempts.filter((a) => a.graded === 'ai').length },
    },
    indicators: {
      passive: rate(checks.filter((a) => isPassive(a.track))),
      active: rate(checks.filter((a) => !isPassive(a.track))),
      grammar: { accuracy: active.length ? round(withoutErrors / active.length) : null, taggedErrors: tagged, untaggedMisses: untagged, byTag },
      speed: {
        medianLatencyMs: median(active.filter(timed).map((a) => a.latencyMs)),
        byTrack: tracks.map((t) => ({ track: t.track, medianLatencyMs: t.medianLatencyMs, n: active.filter((a) => a.track === t.track && timed(a)).length })),
        trend,
      },
      noHint: {
        rate: active.length ? round(noHintN / active.length) : null,
        last7DaysRate: recent.length ? round(recent.filter((a) => a.hints === 0).length / recent.length) : null,
        n: active.length,
      },
      retention: {
        delayedChecks: delayed.length, passRate: dr.accuracy, cleanRate: dr.cleanRate,
        byGap: (Object.keys(gaps) as RetentionBucket['gap'][]).map((gap) => ({ gap, n: gaps[gap].length, passRate: rate(gaps[gap]).accuracy })).filter((b) => b.n > 0),
      },
      coverage: {
        introduced: ps.length, total: ctx.totalConstructions ?? null, owned: ps.filter(isOwned).length, weak: ps.filter(isWeak).length,
        meanLevel: ps.length ? round(ps.reduce((s, p) => s + p.level, 0) / ps.length, 2) : null, byLevel,
      },
      verification,
    },
    tracks, constructions, days,
  };
}

/** Pass-rate trend per difficulty from the engine (never compares different difficulties). */
export { sameDifficultyTrends };
