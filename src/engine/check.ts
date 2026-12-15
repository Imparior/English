// Answer check. Normalize (case, punctuation, contractions) and match against accepted variants -> auto result.
// No match -> show the closest variant with a token diff and let the learner grade himself (4 buttons + quick error tags).
import { type AiReview, type AiVerdict, type Attempt, type AutoVerdict, type Result } from './types';

const PRONOUN_S = new Set(['he', 'she', 'it', 'that', 'there', 'here', 'what', 'who', 'where', 'how', 'when', 'why', 'everyone', 'someone', 'nobody', 'everything', 'something', 'nothing']);
const WHOLE: Record<string, string[]> = {
  "won't": ['will not'], "can't": ['can not'], cannot: ['can not'], "shan't": ['shall not'], "let's": ['let us'],
  gonna: ['going to'], wanna: ['want to'], gotta: ['got to'], gimme: ['give me'], lemme: ['let me'], "y'all": ['you all'],
  "ain't": ['is not', 'am not', 'are not', 'has not', 'have not'], "i'm": ['i am'],
};
const SUFFIX: [string, string[]][] = [["'re", [' are']], ["'ve", [' have']], ["'ll", [' will']], ["'m", [' am']], ["'d", [' would', ' had']]];
const MAX_FORMS = 16;

/** Lowercase, straight quotes, punctuation and hyphens removed (apostrophes inside words stay), single spaces. */
export function normalize(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[‘’‛ʼ`]/g, "'")
    .toLowerCase()
    .replace(/-/g, ' ')
    .replace(/[^a-z0-9'\s]/g, ' ')
    .replace(/(^|\s)'+|'+(?=\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenForms(tok: string): string[] {
  const whole = WHOLE[tok];
  if (whole) return whole;
  if (tok.endsWith("n't") && tok.length > 3) return [`${tok.slice(0, -3)} not`];
  for (const [suf, exp] of SUFFIX) {
    if (tok.endsWith(suf) && tok.length > suf.length) return exp.map((e) => tok.slice(0, -suf.length) + e);
  }
  if (tok.endsWith("'s")) {
    const base = tok.slice(0, -2);
    if (PRONOUN_S.has(base)) return [`${base} is`, `${base} has`];
  }
  return [tok];
}

/** All readings of a text with contractions expanded (ambiguous 's / 'd give several). Max 16. */
export function expandForms(text: string): string[] {
  let forms = [''];
  for (const tok of normalize(text).split(' ').filter(Boolean)) {
    const alts = tokenForms(tok);
    const next: string[] = [];
    for (const f of forms) for (const a of alts) next.push(f ? `${f} ${a}` : a);
    forms = next.slice(0, MAX_FORMS);
  }
  return [...new Set(forms)];
}

export type DiffOp =
  | { op: 'same'; text: string }
  | { op: 'missing'; expected: string }
  | { op: 'extra'; input: string }
  | { op: 'replace'; input: string; expected: string };

const words = (s: string) => (s ? s.split(' ') : []);

/** Token diff by longest common subsequence: what the learner wrote (input) vs the expected variant. */
export function diffTokens(input: string, expected: string): DiffOp[] {
  const a = words(input);
  const b = words(expected);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i]![j] = a[i] === b[j] ? (dp[i + 1]![j + 1] ?? 0) + 1 : Math.max(dp[i + 1]![j] ?? 0, dp[i]![j + 1] ?? 0);
    }
  }
  const raw: DiffOp[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i] === b[j]) raw.push({ op: 'same', text: a[i++] as string }), j++;
    else if (j < b.length && (i >= a.length || (dp[i]![j + 1] ?? 0) >= (dp[i + 1]?.[j] ?? 0))) raw.push({ op: 'missing', expected: b[j++] as string });
    else raw.push({ op: 'extra', input: a[i++] as string });
  }
  // merge neighbouring extra+missing runs into replacements
  const out: DiffOp[] = [];
  for (let k = 0; k < raw.length; ) {
    const cur = raw[k] as DiffOp;
    if (cur.op === 'same') { out.push(cur); k++; continue; }
    const extras: string[] = [];
    const missings: string[] = [];
    while (k < raw.length && (raw[k] as DiffOp).op !== 'same') {
      const r = raw[k++] as DiffOp;
      if (r.op === 'extra') extras.push(r.input);
      else if (r.op === 'missing') missings.push(r.expected);
    }
    if (extras.length && missings.length) out.push({ op: 'replace', input: extras.join(' '), expected: missings.join(' ') });
    else if (extras.length) out.push({ op: 'extra', input: extras.join(' ') });
    else out.push({ op: 'missing', expected: missings.join(' ') });
  }
  return out;
}

/** Token similarity 0..1 (LCS over the longer length). */
export function similarity(input: string, expected: string): number {
  const ops = diffTokens(input, expected);
  const same = ops.filter((o) => o.op === 'same').length;
  const n = Math.max(words(input).length, words(expected).length);
  return n === 0 ? 1 : same / n;
}

export type CheckOutcome =
  | { kind: 'match'; variant: string; index: number; /** true when the normalized text is identical (not only after expanding contractions) */ strict: boolean }
  | { kind: 'review'; closest: string | null; similarity: number; diff: DiffOp[]; nearMiss: boolean; suggestedTags: string[] };

/** Check typed text against accepted variants (the main sentence first, then altEn). */
export function checkAnswer(input: string, accepted: string[]): CheckOutcome {
  const n = normalize(input);
  const inForms = n ? expandForms(input) : [];
  const acceptedForms = accepted.map((v) => expandForms(v));
  for (let i = 0; i < accepted.length; i++) {
    if (inForms.some((f) => acceptedForms[i]?.includes(f))) {
      return { kind: 'match', variant: accepted[i] as string, index: i, strict: normalize(accepted[i] as string) === n };
    }
  }
  let best = -1;
  let bestSim = -1;
  const canon = inForms[0] ?? '';
  accepted.forEach((_, i) => {
    const sim = similarity(canon, acceptedForms[i]?.[0] ?? '');
    if (sim > bestSim) { bestSim = sim; best = i; }
  });
  if (best < 0 || !n) return { kind: 'review', closest: accepted[0] ?? null, similarity: 0, diff: [], nearMiss: false, suggestedTags: [] };
  const diff = diffTokens(canon, acceptedForms[best]?.[0] ?? '');
  const changedTokens = diff.reduce((n, d) => n + (d.op === 'same' ? 0 : words(d.op === 'missing' ? d.expected : d.op === 'extra' ? d.input : `${d.input} ${d.expected}`).length), 0);
  return {
    kind: 'review', closest: accepted[best] as string, similarity: bestSim, diff, nearMiss: bestSim >= 0.8 || changedTokens <= 2,
    suggestedTags: suggestTags(diff),
  };
}

/** Result for an auto-graded answer: hinted -> 2, clean and fast -> 3, clean -> 2. Null when self grading is needed. */
export function autoResult(o: CheckOutcome, p: { hints: number; latencyMs: number; fastMs: number }): Result | null {
  if (o.kind !== 'match') return null;
  if (p.hints > 0) return 2;
  return p.latencyMs <= p.fastMs ? 3 : 2;
}

/** The 4 self-grade buttons. */
export const SELF_GRADES: { result: Result; id: 'wrong' | 'almost' | 'right' | 'easy'; ru: string }[] = [
  { result: 0, id: 'wrong', ru: 'Не получилось' },
  { result: 1, id: 'almost', ru: 'Почти' },
  { result: 2, id: 'right', ru: 'Верно' },
  { result: 3, id: 'easy', ru: 'Легко' },
];

/** Quick error tags offered after a miss. */
export const ERROR_TAGS: { tag: string; ru: string }[] = [
  { tag: 'article', ru: 'артикль' }, { tag: 'tense', ru: 'время' }, { tag: 'aux', ru: 'вспомогательный глагол' },
  { tag: 'word-order', ru: 'порядок слов' }, { tag: 'preposition', ru: 'предлог' }, { tag: 'agreement', ru: 'согласование' },
  { tag: 'plural', ru: 'число' }, { tag: 'verb-form', ru: 'форма глагола' }, { tag: 'negation', ru: 'отрицание' },
  { tag: 'pronoun', ru: 'местоимение' }, { tag: 'vocab', ru: 'слово' }, { tag: 'spelling', ru: 'орфография' }, { tag: 'other', ru: 'другое' },
];

const ARTICLES = new Set(['a', 'an', 'the']);
const AUX = new Set(['do', 'does', 'did', 'is', 'are', 'am', 'was', 'were', 'have', 'has', 'had', 'will', 'would', 'can', 'could', 'not', 'be', 'been']);
const PREP = new Set(['in', 'on', 'at', 'to', 'for', 'of', 'with', 'by', 'from', 'about', 'into', 'over']);

/** Heuristic tag suggestions from a diff (the learner confirms or changes them). */
export function suggestTags(diff: DiffOp[]): string[] {
  const tags = new Set<string>();
  const missing: string[] = [];
  const extra: string[] = [];
  for (const d of diff) {
    if (d.op === 'missing') missing.push(...words(d.expected));
    else if (d.op === 'extra') extra.push(...words(d.input));
    else if (d.op === 'replace') {
      const inp = words(d.input);
      const exp = words(d.expected);
      if (inp.length === 1 && exp.length === 1) {
        const [x, y] = [inp[0] as string, exp[0] as string];
        const stem = (w: string) => w.replace(/(es|s|ed|ing|d)$/, '');
        if (x !== y && (x.startsWith(y) || y.startsWith(x) || x.slice(0, 3) === y.slice(0, 3))) tags.add(stem(x) === stem(y) ? 'verb-form' : 'spelling');
        else if (PREP.has(x) && PREP.has(y)) tags.add('preposition');
        else if (ARTICLES.has(x) && ARTICLES.has(y)) tags.add('article');
      }
      missing.push(...exp);
      extra.push(...inp);
    }
  }
  const all = [...missing, ...extra];
  if (all.some((w) => ARTICLES.has(w))) tags.add('article');
  if (all.some((w) => AUX.has(w))) tags.add(all.includes('not') ? 'negation' : 'aux');
  if (all.some((w) => PREP.has(w))) tags.add('preposition');
  if (missing.length && missing.length === extra.length && [...missing].sort().join() === [...extra].sort().join()) tags.add('word-order');
  return [...tags];
}

/** Comprehension (mode A): the learner taps the meaning blocks he did not understand. */
export function gradeComprehension(blockCount: number, unclear: number[], o: { hints?: number; latencyMs?: number; fastMs?: number } = {}): Result {
  const n = new Set(unclear.filter((i) => i >= 0 && i < blockCount)).size;
  const share = blockCount > 0 ? n / blockCount : 1;
  if (share === 0) return o.hints ? 2 : o.latencyMs !== undefined && o.fastMs !== undefined && o.latencyMs > o.fastMs ? 2 : 3;
  if (share <= 1 / 3) return 2;
  if (share <= 2 / 3) return 1;
  return 0;
}

// ---- full answer record + AI review -------------------------------------------------------------------------

export const MAX_ANSWER_CHARS = 1000;
export const MAX_ACCEPTED_SNAPSHOT = 20;
export const MAX_VARIANT_CHARS = 300;
export const MAX_REVIEW_TEXT = 300;
const ALLOWED_TAGS = new Set(ERROR_TAGS.map((t) => t.tag));
/** The fixed list of error tags (the only ones an AI review may use). */
export const ERROR_TAG_IDS: string[] = ERROR_TAGS.map((t) => t.tag);

/** Keep only tags from the fixed list, lowercased, unique, in order (max 6). */
export function sanitizeTags(tags: readonly unknown[] | undefined): string[] {
  const out: string[] = [];
  for (const t of tags ?? []) {
    const x = typeof t === 'string' ? t.trim().toLowerCase() : '';
    if (ALLOWED_TAGS.has(x) && !out.includes(x)) out.push(x);
  }
  return out.slice(0, 6);
}

/** The fields to save on an attempt for a typed answer: exact text, the variants compared to, what the checker said. Clipped to keep the log small. */
export function answerFields(input: string, accepted: string[], outcome: CheckOutcome): Required<Pick<Attempt, 'answerText' | 'acceptedSnapshot' | 'autoVerdict'>> {
  const autoVerdict: AutoVerdict = outcome.kind === 'match' ? 'match' : 'no-match';
  return {
    answerText: input.slice(0, MAX_ANSWER_CHARS),
    acceptedSnapshot: accepted.slice(0, MAX_ACCEPTED_SNAPSHOT).map((v) => v.slice(0, MAX_VARIANT_CHARS)),
    autoVerdict,
  };
}

/** Result implied by an AI verdict. `prior` is the result before the review (auto or self grade). No scores: three verdicts map onto the 0..3 scale of the engine.
 * correct -> keeps 2 or 3 (easy stays easy), a prior miss becomes 2; acceptable -> 2 (a pass that is never "easy");
 * incorrect -> 0, or 1 when the only error is spelling (the construction itself was right). */
export function verdictResult(verdict: AiVerdict, prior: Result, tags: readonly string[]): Result {
  if (verdict === 'correct') return prior >= 2 ? prior : 2;
  if (verdict === 'acceptable') return 2;
  return tags.length > 0 && tags.every((t) => t === 'spelling') ? 1 : 0;
}

/** An AI review of one attempt, addressed by the attempt id. */
export interface AttemptReview extends AiReview {
  id: string;
}

const clip = (x: string | undefined, max: number): string | undefined => {
  const t = typeof x === 'string' ? x.trim().slice(0, max) : '';
  return t ? t : undefined;
};

/** A copy of the attempt with the AI review applied: result, errorTags and graded='ai' replace the auto / self ones (kept in `preReview`).
 * A second review replaces the first one and is again computed from the original `preReview`. Pure. */
export function reviewAttempt(a: Attempt, r: AiReview): Attempt {
  const pre = a.preReview ?? { result: a.result, graded: a.graded, errorTags: [...a.errorTags] };
  const tags = r.verdict === 'correct' ? [] : sanitizeTags(r.errorTags);
  const correctedEn = clip(r.correctedEn, MAX_REVIEW_TEXT);
  const noteRu = clip(r.noteRu, MAX_REVIEW_TEXT);
  const reviewer = clip(r.reviewer, 40);
  const aiReview: AiReview = {
    verdict: r.verdict,
    ...(correctedEn ? { correctedEn } : {}), ...(noteRu ? { noteRu } : {}), ...(tags.length ? { errorTags: tags } : {}),
    reviewedAt: r.reviewedAt, ...(reviewer ? { reviewer } : {}),
  };
  return { ...a, result: verdictResult(r.verdict, pre.result, tags), errorTags: tags, graded: 'ai', aiReview, preReview: pre };
}
