// AI report import: the learner pastes the JSON a chatbot wrote after analyzing a voice practice or recording.
// Never trust it: parse, whitelist known keys only (everything else, "__proto__" included, is dropped and listed),
// clip lengths, clamp numbers. Ideas from Piano store.js `clean`/`parseBackup`; nothing is shared with Piano.
import { type Attempt, type Result } from '../engine';
import type { Difficulty } from '../content/types';

export const REPORT_FORMAT = 'english-trainer-ai-report';
export const REPORT_VERSION = 1;
export const REPORT_SOURCES = ['voice-practice', 'audio-analysis', 'text'] as const;
export type ReportSource = (typeof REPORT_SOURCES)[number];

export interface AiReportItem {
  constructionId: string;
  /** 0 failed, 1 partly, 2 correct, 3 correct and easy. */
  result: Result;
  errorTags: string[];
  note: string;
  quote: string;
}
export interface AiReport {
  format: typeof REPORT_FORMAT;
  v: number;
  source: ReportSource;
  createdAt: number | null;
  recordingId: string | null;
  summary: string;
  items: AiReportItem[];
  strengths: string[];
  nextFocus: string[];
}

export const REPORT_FIELDS: Record<string, string> = {
  format: `Always "${REPORT_FORMAT}".`,
  v: `Schema version, ${REPORT_VERSION}.`,
  source: `Where the analysis comes from: ${REPORT_SOURCES.join(', ')}.`,
  createdAt: 'Optional, ms since 1970.',
  recordingId: 'Optional id of the recording that was analyzed (copy it from the prompt).',
  summary: 'Two or three sentences for the learner, in Russian.',
  items: 'One entry per construction that the learner tried to use.',
  'items[].constructionId': 'Construction id from the prompt (copy exactly).',
  'items[].result': '0 not used or wrong, 1 partly right, 2 correct, 3 correct and natural.',
  'items[].errorTags': 'Short lowercase tags: article, tense, aux, word-order, preposition, agreement, plural, verb-form, negation, pronoun, vocab, spelling, other.',
  'items[].note': 'What was wrong or good, one sentence, in Russian.',
  'items[].quote': 'The learner words in English that the note is about.',
  strengths: 'Up to 5 short strengths, in Russian.',
  nextFocus: 'Up to 5 things to practice next, in Russian.',
};

export interface ParseReportOptions {
  /** When given, items for other constructions are dropped. */
  knownConstructionIds?: Iterable<string>;
  maxItems?: number;
}
export interface ParseReportResult {
  ok: boolean;
  report: AiReport | null;
  errors: string[];
  warnings: string[];
  /** Paths of everything that was removed (unknown keys, invalid items). */
  dropped: string[];
}

const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;
const TAG_RE = /^[a-z0-9][a-z0-9-]{0,31}$/;
const KNOWN_TOP = new Set(['format', 'v', 'source', 'createdAt', 'recordingId', 'summary', 'items', 'strengths', 'nextFocus']);
const KNOWN_ITEM = new Set(['constructionId', 'result', 'errorTags', 'note', 'quote']);
const MAX_ITEMS = 60;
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
  const fail = (e: string): ParseReportResult => ({ ok: false, report: null, errors: [...errors, e], warnings, dropped });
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
    items.push({ constructionId: id, result: Math.max(0, Math.min(3, Math.round(r))) as Result, errorTags: tags, note: cleanText(it.note, 500), quote: cleanText(it.quote, 300) });
  });
  if (rawItems.length > maxItems) warnings.push(`only the first ${maxItems} items were read.`);
  const list = (x: unknown) => (Array.isArray(x) ? x.map((s) => cleanText(s, 200)).filter(Boolean).slice(0, 5) : []);
  const report: AiReport = {
    format: REPORT_FORMAT, v: raw.v, source, createdAt, recordingId: rec, summary: cleanText(raw.summary, 2000), items,
    strengths: list(raw.strengths), nextFocus: list(raw.nextFocus),
  };
  if (own(raw, '__proto__')) warnings.push('"__proto__" key was dropped.');
  if (!items.length && !report.summary) return { ok: false, report: null, errors: ['The report has neither items nor a summary.'], warnings, dropped };
  return { ok: true, report, errors, warnings, dropped };
}

export interface ReportToAttemptsContext {
  now: number;
  sessionId: string;
  /** Mode of the voice task: G quick answer or H free speech. */
  mode?: 'G' | 'H';
  difficulty?: Difficulty;
  /** Attempts already logged per construction, to number the new ones. */
  attemptNo?: Record<string, number>;
  recordingId?: string;
}

/** Turn a validated report into check attempts of the speak track, graded by the AI. */
export function reportToAttempts(report: AiReport, ctx: ReportToAttemptsContext): Attempt[] {
  const counts = { ...(ctx.attemptNo ?? {}) };
  const rec = ctx.recordingId ?? report.recordingId ?? undefined;
  return report.items.map((it) => {
    counts[it.constructionId] = (counts[it.constructionId] ?? 0) + 1;
    return {
      ts: ctx.now, sessionId: ctx.sessionId, constructionId: it.constructionId, mode: ctx.mode ?? 'H', track: 'speak', phase: 'check',
      hints: 0, result: it.result, graded: 'ai', errorTags: it.errorTags, latencyMs: 0, durationMs: 0, difficulty: ctx.difficulty ?? 3,
      attemptNo: counts[it.constructionId] as number, ...(rec ? { recordingId: rec } : {}),
    };
  });
}
