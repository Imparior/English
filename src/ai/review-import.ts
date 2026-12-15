// Applying a pasted AI report: pure. Takes the validated report and the current log + learner state, returns what to persist.
// Answer reviews (`attemptReviews`) go through the engine's `applyAiReviews`; per-construction `items` become check attempts of the speak track graded `ai`.
import { type Attempt, type LearnerState, applyAiReviews, applyAttempt, sanitizeTags } from '../engine';
import { type AiReport, type AiReportItem, reportAttemptId, reportFingerprint, reportToAttempts, toAttemptReviews } from '../stats/report';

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
  /** Items that made no attempt, with the reason (M3). */
  plan: ReportItemsPlan;
}

export type SkipReason = 'duplicate' | 'no-progress' | 'already-graded';
export interface ReportItemsPlan {
  /** Items that become check attempts. */
  add: AiReportItem[];
  /** Constructions the learner did not use: a note only. */
  notUsed: AiReportItem[];
  /** Items that do not become attempts: the report was imported before, the construction has no progress, or the take was already graded by the learner. */
  skipped: { item: AiReportItem; reason: SkipReason }[];
}

/** Which items of a report would become attempts now. Pure, used by the preview and by `applyReport`. */
export function planReportItems(report: AiReport, o: { state: LearnerState; attempts: Attempt[] }): ReportItemsPlan {
  const fp = reportFingerprint(report);
  const have = new Set(o.attempts.flatMap((a) => (a.id ? [a.id] : [])));
  const recs = new Set([...(report.recordingId ? [report.recordingId] : []), ...report.recordingIds]);
  const graded = new Set(o.attempts.filter((a) => a.recordingId && recs.has(a.recordingId) && a.graded !== 'ai').map((a) => a.constructionId));
  const plan: ReportItemsPlan = { add: [], notUsed: [], skipped: [] };
  for (const it of report.items) {
    if (!it.used) plan.notUsed.push(it);
    else if (have.has(reportAttemptId(fp, it.constructionId))) plan.skipped.push({ item: it, reason: 'duplicate' });
    else if (!o.state.progress[it.constructionId]) plan.skipped.push({ item: it, reason: 'no-progress' });
    else if (graded.has(it.constructionId)) plan.skipped.push({ item: it, reason: 'already-graded' });
    else plan.add.push(it);
  }
  return plan;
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
  const plan = planReportItems(report, { state, attempts });
  if (plan.add.length) {
    const counts: Record<string, number> = {};
    for (const a of attempts) counts[a.constructionId] = Math.max(counts[a.constructionId] ?? 0, a.attemptNo);
    const fresh = reportToAttempts({ ...report, items: plan.add }, { now: o.now, attemptNo: counts, fingerprint: reportFingerprint(report) }).map((a) => ({ ...a, errorTags: sanitizeTags(a.errorTags) }));
    for (const a of fresh) state = applyAttempt(state, a).state;
    attempts = [...attempts, ...fresh]; changed.push(...fresh); added = fresh.length;
  }
  return { state, attempts, changed, reviewed, added, skipped, passToFail, failToPass, plan };
}
