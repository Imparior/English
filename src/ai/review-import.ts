// Applying a pasted AI report: pure. Takes the validated report and the current log + learner state, returns what to persist.
// Answer reviews (`attemptReviews`) go through the engine's `applyAiReviews`; per-construction `items` become check attempts of the speak track graded `ai`.
import { type Attempt, type LearnerState, applyAiReviews, applyAttempt, sanitizeTags } from '../engine';
import { type AiReport, reportToAttempts, toAttemptReviews } from '../stats/report';

export interface ReviewImportResult {
  state: LearnerState;
  /** The whole new log (reviewed attempts replaced, new attempts appended). */
  attempts: Attempt[];
  /** Only the rows that changed or are new: write these with `repos.attempts.putMany`. */
  changed: Attempt[];
  reviewed: number;
  added: number;
  /** Reviews that referred to an id that is not in the log (should be 0 after `parseAiReport` with the log). */
  skipped: number;
  /** Attempts whose result changed, by direction. */
  passToFail: number;
  failToPass: number;
}

/** `now` becomes `reviewedAt` and the ts of new attempts. Does nothing (and returns the same arrays) for a report without reviews and items. */
export function applyReport(report: AiReport, o: { state: LearnerState; attempts: Attempt[]; now: number; reviewer?: string }): ReviewImportResult {
  let state = o.state;
  let attempts = o.attempts;
  const changed: Attempt[] = [];
  let reviewed = 0, skipped = 0, passToFail = 0, failToPass = 0;
  if (report.attemptReviews.length) {
    const res = applyAiReviews(state, attempts, toAttemptReviews(report, { now: o.now, ...(o.reviewer ? { reviewer: o.reviewer } : {}) }));
    changed.push(...res.attempts.filter((a, i) => a !== attempts[i]));
    for (const c of res.changes) { if (c.before >= 2 && c.after < 2) passToFail++; else if (c.before < 2 && c.after >= 2) failToPass++; }
    state = res.state; attempts = res.attempts; reviewed = res.applied.length; skipped = res.skipped.length;
  }
  let added = 0;
  if (report.items.length) {
    const counts: Record<string, number> = {};
    for (const a of attempts) counts[a.constructionId] = Math.max(counts[a.constructionId] ?? 0, a.attemptNo);
    const sessionId = `ai${o.now.toString(36)}`;
    const fresh = reportToAttempts(report, { now: o.now, sessionId, attemptNo: counts }).map((a) => ({ ...a, errorTags: sanitizeTags(a.errorTags) }));
    for (const a of fresh) state = applyAttempt(state, a).state;
    attempts = [...attempts, ...fresh]; changed.push(...fresh); added = fresh.length;
  }
  return { state, attempts, changed, reviewed, added, skipped, passToFail, failToPass };
}
