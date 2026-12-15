// AI report import: the learner pastes the JSON a chatbot wrote after analyzing a voice practice or recording.
// Never trust it: parse, whitelist known keys only (everything else, "__proto__" included, is dropped and listed),
// clip lengths, clamp numbers. Ideas from Piano store.js `clean`/`parseBackup`; nothing is shared with Piano.
import { AI_VERDICTS, type AiVerdict, type Attempt, type AttemptReview, ERROR_TAG_IDS, type Result, reviewAttempt, sanitizeTags } from '../engine';
import type { Difficulty } from '../content/types';

export const REPORT_FORMAT = 'english-trainer-ai-report';
export const REPORT_VERSION = 1;
export const REPORT_SOURCES = ['voice-practice', 'audio-analysis', 'text', 'answer-review'] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

export interface AiReportItem {
  constructionId: string;
  /** False = the learner never tried to use the construction. That is a note, not a failed check: it makes no attempt (M3). */
  used: boolean;
  /** 0 used and wrong, 1 partly, 2 correct, 3 correct and easy. Ignored when `used` is false. */
  result: Result;
  errorTags: string[];
  note: string;
  quote: string;
}
/** The AI's verdict about one saved answer, addressed by the attempt id. */
export interface AttemptReviewItem {
  id: string;
  verdict: AiVerdict;
  correctedEn?: string;
  noteRu?: string;
  errorTags: string[];
}
export interface AiReport {
  format: typeof REPORT_FORMAT;
  v: number;
  source: ReportSource;
  createdAt: number | null;
  /** The recording this report is about (copied from the prompt); null when it covers none or several. */
  recordingId: string | null;
  /** Every recording the report covers (a recordings pack with several takes). */
  recordingIds: string[];
  /** Who wrote the report (e.g. ChatGPT, Claude), copied into every applied review. */
  reviewer: string | null;
  summary: string;
  items: AiReportItem[];
  /** Verdicts about saved answers (source answer-review). */
  attemptReviews: AttemptReviewItem[];
  strengths: string[];
  nextFocus: string[];
}

export const REPORT_FIELDS: Record<string, string> = {
  format: `Always "${REPORT_FORMAT}".`,
  v: `Schema version, ${REPORT_VERSION}.`,
  source: `Where the analysis comes from: ${REPORT_SOURCES.join(', ')}.`,
  createdAt: 'Optional, ms since 1970.',
  recordingId: 'Id of the recording this report is about (copy it from the prompt); null when it covers several or none.',
  recordingIds: 'Ids of every recording the report covers (copy them from the prompt).',
  reviewer: 'Optional name of the AI that wrote the report, e.g. ChatGPT or Claude.',
  attemptReviews: 'Verdicts about saved answers, one entry per attempt id from the review queue (source answer-review).',
  'attemptReviews[].id': 'Attempt id from the queue (copy exactly). Ids that are not in the log are dropped.',
  'attemptReviews[].verdict': `One of ${AI_VERDICTS.join(', ')}: correct (right and natural), acceptable (understandable and grammatical, not the natural choice), incorrect (wrong). No numeric scores.`,
  'attemptReviews[].correctedEn': 'Natural English version of the learner sentence; omit when the verdict is correct. Max 300 characters.',
  'attemptReviews[].noteRu': 'Short explanation in Russian, one or two sentences. Max 300 characters.',
  'attemptReviews[].errorTags': `Error tags from the fixed list only: ${ERROR_TAG_IDS.join(', ')}. Empty when the verdict is correct. Other tags are dropped.`,
  summary: 'Two or three sentences for the learner, in Russian.',
  items: 'One entry per construction that the learner tried to use.',
  'items[].constructionId': 'Construction id from the prompt (copy exactly).',
  'items[].used': 'false when the learner never tried to use the construction (then it is only a note: result is ignored); true or absent otherwise.',
  'items[].result': '0 used but wrong, 1 partly right, 2 correct, 3 correct and natural.',
  'items[].errorTags': 'Short lowercase tags: article, tense, aux, word-order, preposition, agreement, plural, verb-form, negation, pronoun, vocab, spelling, other.',
  'items[].note': 'What was wrong or good, one sentence, in Russian.',
  'items[].quote': 'The learner words in English that the note is about.',
  strengths: 'Up to 5 short strengths, in Russian.',
  nextFocus: 'Up to 5 things to practice next, in Russian.',
};

export interface ParseReportOptions {
  /** When given, items for other constructions are dropped. */
  knownConstructionIds?: Iterable<string>;
  /** When given, attempt reviews for other ids are dropped. */
  knownAttemptIds?: Iterable<string>;
  /** The log: gives `knownAttemptIds` and the `preview` of what applying would change. */
  attempts?: Attempt[];
  maxItems?: number;
}

/** What applying the attempt reviews would do, shown to the learner before he confirms. */
export interface ReviewPreview {
  /** Reviews in the report (after validation). */
  total: number;
  /** Reviews whose attempt is in the log. */
  applicable: number;
  unknownIds: string[];
  /** Applicable reviews of attempts that already have an AI review (the new one replaces it). */
  alreadyReviewed: number;
  byVerdict: { correct: number; acceptable: number; incorrect: number };
  /** Attempts whose result changes. */
  changes: { id: string; constructionId: string; answerText?: string; before: Result; after: Result; flip: 'pass-to-fail' | 'fail-to-pass' | 'same-side' }[];
  passToFail: number;
  failToPass: number;
}
export interface ParseReportResult {
  ok: boolean;
  report: AiReport | null;
  errors: string[];
  warnings: string[];
  /** Paths of everything that was removed (unknown keys, invalid items). */
  dropped: string[];
  /** Set when `opts.attempts` was given. */
  preview: ReviewPreview | null;
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const ATTEMPT_ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/;
const TAG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const KNOWN_TOP = new Set(['format', 'v', 'source', 'createdAt', 'recordingId', 'recordingIds', 'reviewer', 'summary', 'items', 'attemptReviews', 'strengths', 'nextFocus']);
const KNOWN_REVIEW = new Set(['id', 'verdict', 'correctedEn', 'noteRu', 'errorTags']);
export const MAX_ATTEMPT_REVIEWS = 200;
export const MAX_REVIEW_TEXT_CHARS = 300;
const KNOWN_ITEM = new Set(['constructionId', 'used', 'result', 'errorTags', 'note', 'quote']);
const MAX_ITEMS = 60;
const MAX_RECORDING_IDS = 50;
const own = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k);
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);

/** Control characters out, trimmed, clipped. */
export const cleanText = (x: unknown, max: number): string =>
  typeof x === 'string' ? x.replace(/[\u0000-\u0008\u000B-\u001F\u007F\u2028\u2029]/g, ' ').trim().slice(0, max) : '';

/** Find the JSON object in chat text: whole text, a ```json fence, or the first balanced {...}. */
export function extractJson(text: string): unknown {
  const t = text.trim();
  const tries: string[] = [t];
  const fence = /```(?:json)?\s*([\s\S]*?)```/i.exec(t);
  if (fence?.[1]) tries.push(fence[1].trim());
  const start = t.indexOf('{');
  if (start >= 0) {
    let depth = 0;
    let inStr = false;
    for (let i = start; i < t.length; i++) {
      const ch = t[i];
      if (inStr) {
        if (ch === '\\') i++;
        else if (ch === '"') inStr = false;
      } else if (ch === '"') inStr = true;
      else if (ch === '{') depth++;
      else if (ch === '}' && --depth === 0) { tries.push(t.slice(start, i + 1)); break; }
    }
  }
  for (const s of tries) {
    try {
      return JSON.parse(s);
    } catch { /* try next */ }
  }
  throw new Error('no JSON found');
}

export function parseAiReport(text: string, opts: ParseReportOptions = {}): ParseReportResult {
  const errors: string[] = [];
  const warnings: string[] = [];
  const dropped: string[] = [];
  const fail = (e: string): ParseReportResult => ({ ok: false, report: null, errors: [...errors, e], warnings, dropped, preview: null });
  let raw: unknown;
  try {
    raw = extractJson(text);
  } catch {
    return fail('Not JSON: paste the whole answer of the chatbot.');
  }
  if (!isObj(raw)) return fail('The JSON must be an object.');
  if (raw.format !== REPORT_FORMAT) return fail(`format must be "${REPORT_FORMAT}".`);
  if (typeof raw.v !== 'number' || !Number.isInteger(raw.v) || raw.v < 1 || raw.v > REPORT_VERSION) return fail(`v must be an integer 1..${REPORT_VERSION}.`);
  for (const k of Object.keys(raw)) if (!KNOWN_TOP.has(k)) dropped.push(k);

  const known = opts.knownConstructionIds ? new Set(opts.knownConstructionIds) : null;
  const maxItems = opts.maxItems ?? MAX_ITEMS;
  const source: ReportSource = (REPORT_SOURCES as readonly string[]).includes(raw.source as string) ? (raw.source as ReportSource) : 'text';
  if (source !== raw.source) warnings.push('source missing or unknown: used "text".');
  const createdAt = typeof raw.createdAt === 'number' && Number.isFinite(raw.createdAt) && raw.createdAt > 0 && raw.createdAt < 4e12 ? Math.round(raw.createdAt) : null;
  const rec = typeof raw.recordingId === 'string' && ID_RE.test(raw.recordingId) ? raw.recordingId : null;
  const recIds = [...new Set([...(rec ? [rec] : []), ...(Array.isArray(raw.recordingIds) ? raw.recordingIds : []).filter((x): x is string => typeof x === 'string' && ID_RE.test(x))])].slice(0, MAX_RECORDING_IDS);

  const knownAttempts = opts.attempts ? new Set(opts.attempts.flatMap((a) => (a.id ? [a.id] : []))) : opts.knownAttemptIds ? new Set(opts.knownAttemptIds) : null;
  const attemptReviews: AttemptReviewItem[] = [];
  if (raw.attemptReviews !== undefined && !Array.isArray(raw.attemptReviews)) warnings.push('attemptReviews must be an array: ignored.');
  const rawReviews = Array.isArray(raw.attemptReviews) ? raw.attemptReviews : [];
  const seenIds = new Set<string>();
  let badTags = 0;
  rawReviews.slice(0, MAX_ATTEMPT_REVIEWS).forEach((it, i) => {
    const at = `attemptReviews[${i}]`;
    if (!isObj(it)) { dropped.push(at); return; }
    for (const k of Object.keys(it)) if (!KNOWN_REVIEW.has(k)) dropped.push(`${at}.${k}`);
    const id = typeof it.id === 'string' ? it.id.trim() : '';
    if (!ATTEMPT_ID_RE.test(id)) { dropped.push(at); warnings.push(`${at}: bad id.`); return; }
    if (knownAttempts && !knownAttempts.has(id)) { dropped.push(at); warnings.push(`${at}: unknown attempt "${id}".`); return; }
    if (seenIds.has(id)) { dropped.push(at); warnings.push(`${at}: duplicate id "${id}", the first one is used.`); return; }
    const verdict = typeof it.verdict === 'string' ? it.verdict.trim().toLowerCase() : '';
    if (!(AI_VERDICTS as readonly string[]).includes(verdict)) { dropped.push(at); warnings.push(`${at}: verdict must be one of ${AI_VERDICTS.join(', ')}.`); return; }
    seenIds.add(id);
    const rawTags = Array.isArray(it.errorTags) ? it.errorTags : [];
    const tags = verdict === 'correct' ? [] : sanitizeTags(rawTags);
    badTags += verdict === 'correct' ? 0 : rawTags.filter((t) => typeof t !== 'string' || !ERROR_TAG_IDS.includes(t.trim().toLowerCase())).length;
    const correctedEn = cleanText(it.correctedEn, MAX_REVIEW_TEXT_CHARS);
    const noteRu = cleanText(it.noteRu, MAX_REVIEW_TEXT_CHARS);
    attemptReviews.push({ id, verdict: verdict as AiVerdict, ...(correctedEn ? { correctedEn } : {}), ...(noteRu ? { noteRu } : {}), errorTags: tags });
  });
  if (rawReviews.length > MAX_ATTEMPT_REVIEWS) warnings.push(`only the first ${MAX_ATTEMPT_REVIEWS} attempt reviews were read.`);
  if (badTags) warnings.push(`${badTags} error tag(s) outside the fixed list were dropped.`);

  const items: AiReportItem[] = [];
  const rawItems = Array.isArray(raw.items) ? raw.items : [];
  if (!Array.isArray(raw.items)) warnings.push('items missing: the report has no per-construction results.');
  rawItems.slice(0, maxItems).forEach((it, i) => {
    if (!isObj(it)) { dropped.push(`items[${i}]`); return; }
    for (const k of Object.keys(it)) if (!KNOWN_ITEM.has(k)) dropped.push(`items[${i}].${k}`);
    const id = typeof it.constructionId === 'string' ? it.constructionId : '';
    if (!ID_RE.test(id)) { dropped.push(`items[${i}]`); warnings.push(`items[${i}]: bad constructionId.`); return; }
    if (known && !known.has(id)) { dropped.push(`items[${i}]`); warnings.push(`items[${i}]: unknown construction "${id}".`); return; }
    const r = it.result;
    if (typeof r !== 'number' || !Number.isFinite(r)) { dropped.push(`items[${i}]`); warnings.push(`items[${i}]: result must be a number 0..3.`); return; }
    const tags = Array.isArray(it.errorTags)
      ? [...new Set(it.errorTags.map((t) => cleanText(t, 32).toLowerCase()).filter((t) => TAG_RE.test(t)))].slice(0, 8)
      : [];
    const used = it.used !== false;
    const row: AiReportItem = {
      constructionId: id, used, result: used ? (Math.max(0, Math.min(3, Math.round(r))) as Result) : 0, errorTags: used ? tags : [], note: cleanText(it.note, 500), quote: cleanText(it.quote, 300),
    };
    // one item per construction per report: a second one is folded into the first, the weaker result wins, so one conversation cannot move a level twice
    const at = items.findIndex((x) => x.constructionId === id);
    if (at < 0) items.push(row);
    else {
      items[at] = mergeItems(items[at] as AiReportItem, row);
      dropped.push(`items[${i}]`);
      warnings.push(`items[${i}]: "${id}" is already in the report, the two were merged into one.`);
    }
  });
  if (rawItems.length > maxItems) warnings.push(`only the first ${maxItems} items were read.`);
  const list = (x: unknown) => (Array.isArray(x) ? x.map((s) => cleanText(s, 200)).filter(Boolean).slice(0, 5) : []);
  const report: AiReport = {
    format: REPORT_FORMAT, v: raw.v, source, createdAt, recordingId: rec, recordingIds: recIds, reviewer: cleanText(raw.reviewer, 40) || null,
    summary: cleanText(raw.summary, 2000), items, attemptReviews,
    strengths: list(raw.strengths), nextFocus: list(raw.nextFocus),
  };
  if (own(raw, '__proto__')) warnings.push('"__proto__" key was dropped.');
  if (!items.length && !attemptReviews.length && !report.summary) return { ok: false, report: null, errors: ['The report has neither items, attempt reviews nor a summary.'], warnings, dropped, preview: null };
  return { ok: true, report, errors, warnings, dropped, preview: opts.attempts ? previewAttemptReviews(attemptReviews, opts.attempts) : null };
}

export interface ReportToAttemptsContext {
  now: number;
  /** Default: `ai-<fingerprint>`, the same for the same report. */
  sessionId?: string;
  /** Fingerprint of the WHOLE report when `report.items` was already filtered (default: computed from `report`). */
  fingerprint?: string;
  /** Mode of the voice task: G quick answer or H free speech. */
  mode?: 'G' | 'H';
  difficulty?: Difficulty;
  /** Attempts already logged per construction, to number the new ones. */
  attemptNo?: Record<string, number>;
  recordingId?: string;
}

/** Turn a validated report into check attempts of the speak track, graded by the AI: one per construction, only for items the learner really used.
 * The id is stable (report fingerprint + construction), so the same report always makes the same attempts and a re-import can be recognised. */
export function reportToAttempts(report: AiReport, ctx: ReportToAttemptsContext): Attempt[] {
  const counts = { ...(ctx.attemptNo ?? {}) };
  const rec = ctx.recordingId ?? report.recordingId ?? undefined;
  const fp = ctx.fingerprint ?? reportFingerprint(report);
  const sessionId = ctx.sessionId ?? `ai-${fp}`;
  const seen = new Set<string>();
  const out: Attempt[] = [];
  for (const it of report.items) {
    if (!it.used || seen.has(it.constructionId)) continue;
    seen.add(it.constructionId);
    counts[it.constructionId] = (counts[it.constructionId] ?? 0) + 1;
    out.push({
      id: reportAttemptId(fp, it.constructionId), ts: ctx.now, sessionId, constructionId: it.constructionId, mode: ctx.mode ?? 'H', track: 'speak', phase: 'check',
      hints: 0, result: it.result, graded: 'ai', errorTags: it.errorTags, latencyMs: 0, durationMs: 0, difficulty: ctx.difficulty ?? 3,
      attemptNo: counts[it.constructionId] as number, ...(rec ? { recordingId: rec } : {}),
    });
  }
  return out;
}

const pass = (r: number) => r >= 2;

/** Two items of one construction in one report -> one. Used beats not used; among used the lower result wins; tags are united, the first note and quote stay. */
export function mergeItems(a: AiReportItem, b: AiReportItem): AiReportItem {
  if (a.used !== b.used) return a.used ? a : b;
  const result = (a.used ? Math.min(a.result, b.result) : 0) as Result;
  return {
    constructionId: a.constructionId, used: a.used, result, errorTags: [...new Set([...a.errorTags, ...b.errorTags])].slice(0, 8),
    note: a.note || b.note, quote: a.quote || b.quote,
  };
}

/** Short stable fingerprint (cyrb53, base 36) of what the report says. The same report pasted twice gives the same one, whenever it is pasted. */
export function reportFingerprint(report: AiReport): string {
  const canon = JSON.stringify([
    report.source, report.createdAt, report.recordingId, report.recordingIds, report.summary,
    report.items.map((i) => [i.constructionId, i.used, i.result, i.errorTags, i.note, i.quote]),
    report.attemptReviews.map((r) => [r.id, r.verdict, r.correctedEn ?? '', r.noteRu ?? '', r.errorTags]),
  ]);
  let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
  for (let i = 0; i < canon.length; i++) {
    const ch = canon.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}
/** Stable id of the attempt a report item makes: report fingerprint + construction. Importing the same report again finds it in the log and skips it. */
export const reportAttemptId = (fingerprint: string, constructionId: string) => `r-${fingerprint}-${constructionId}`.slice(0, 120);

/** What applying these reviews to the log would change (nothing is applied). Unknown ids are listed, not dropped silently. */
export function previewAttemptReviews(reviews: AttemptReviewItem[], attempts: Attempt[]): ReviewPreview {
  const byId = new Map<string, Attempt>();
  for (const a of attempts) if (a.id) byId.set(a.id, a);
  const prev: ReviewPreview = {
    total: reviews.length, applicable: 0, unknownIds: [], alreadyReviewed: 0, byVerdict: { correct: 0, acceptable: 0, incorrect: 0 }, changes: [], passToFail: 0, failToPass: 0,
  };
  for (const r of reviews) {
    const a = byId.get(r.id);
    if (!a) { prev.unknownIds.push(r.id); continue; }
    prev.applicable++;
    prev.byVerdict[r.verdict]++;
    if (a.aiReview) prev.alreadyReviewed++;
    const after = reviewAttempt(a, { verdict: r.verdict, errorTags: r.errorTags, reviewedAt: 0 }).result;
    if (after === a.result) continue;
    const flip = pass(a.result) && !pass(after) ? 'pass-to-fail' : !pass(a.result) && pass(after) ? 'fail-to-pass' : 'same-side';
    if (flip === 'pass-to-fail') prev.passToFail++;
    if (flip === 'fail-to-pass') prev.failToPass++;
    prev.changes.push({ id: a.id as string, constructionId: a.constructionId, ...(a.answerText ? { answerText: a.answerText } : {}), before: a.result, after, flip });
  }
  return prev;
}

/** Validated reviews -> engine reviews for `applyAiReviews`. `now` is the time of the import (becomes `reviewedAt`). */
export function toAttemptReviews(report: AiReport, ctx: { now: number; reviewer?: string }): AttemptReview[] {
  const reviewer = ctx.reviewer ?? report.reviewer ?? undefined;
  return report.attemptReviews.map((r) => ({
    id: r.id, verdict: r.verdict, ...(r.correctedEn ? { correctedEn: r.correctedEn } : {}), ...(r.noteRu ? { noteRu: r.noteRu } : {}),
    ...(r.errorTags.length ? { errorTags: r.errorTags } : {}), reviewedAt: ctx.now, ...(reviewer ? { reviewer } : {}),
  }));
}
