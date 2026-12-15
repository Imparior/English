// Structural validation of authored content (unknown JSON -> ContentPack). No semantic checks here: see lint.ts.
import { type ContentPack, TOPICS, emptyPack } from './types';

export interface SchemaIssue {
  path: string;
  message: string;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const isStr = (x: unknown): x is string => typeof x === 'string';
const isStrArr = (x: unknown): x is string[] => Array.isArray(x) && x.every(isStr);

type Check = (v: unknown, path: string, out: SchemaIssue[]) => void;
const need = (cond: boolean, path: string, message: string, out: SchemaIssue[]) => {
  if (!cond) out.push({ path, message });
};

const str: Check = (v, p, o) => need(isStr(v), p, 'must be a string', o);
const num: Check = (v, p, o) => need(typeof v === 'number' && Number.isFinite(v), p, 'must be a finite number', o);
const strArr: Check = (v, p, o) => need(isStrArr(v), p, 'must be an array of strings', o);
const optStr: Check = (v, p, o) => need(v === undefined || isStr(v), p, 'must be a string when present', o);

function shape(v: unknown, path: string, fields: Record<string, Check>, out: SchemaIssue[], allowed?: string[]): void {
  if (!isObj(v)) {
    out.push({ path, message: 'must be an object' });
    return;
  }
  for (const [k, check] of Object.entries(fields)) check(v[k], `${path}.${k}`, out);
  const known = new Set([...Object.keys(fields), ...(allowed ?? [])]);
  for (const k of Object.keys(v)) if (!known.has(k)) out.push({ path: `${path}.${k}`, message: 'unknown field' });
}

const arrOf =
  (item: Check): Check =>
  (v, p, o) => {
    if (!Array.isArray(v)) return o.push({ path: p, message: 'must be an array' }), undefined;
    v.forEach((x, i) => item(x, `${p}[${i}]`, o));
    return undefined;
  };
const objOf =
  (fields: Record<string, Check>): Check =>
  (v, p, o) =>
    shape(v, p, fields, o);

const blockCheck = objOf({ en: str, ru: str });
const stepCheck = objOf({ instructionRu: str, answers: strArr, explainRu: str });
const topicCheck: Check = (v, p, o) => need(isStr(v) && (TOPICS as readonly string[]).includes(v), p, `must be one of ${TOPICS.join(', ')}`, o);

const FIELDS = {
  constructions: objOf({
    id: str, pattern: str, meaningRu: str, explainRu: str, ruPitfall: str,
    confusedWith: strArr, unit: num, prereq: strArr, tags: strArr,
  }),
  examples: objOf({
    id: str, constructionIds: strArr, en: str, ru: str, altEn: strArr, blocks: arrOf(blockCheck),
    topic: topicCheck, difficulty: num, audio: optStr,
  }),
  transforms: objOf({ id: str, constructionIds: strArr, base: str, steps: arrOf(stepCheck) }),
  questions: objOf({ id: str, en: str, sampleAnswers: strArr, targets: strArr }),
  topics: objOf({ id: str, ru: str, targets: strArr }),
} as const;

/** Structural validation. Returns issues; empty = the value has the shape of a ContentPack. */
export function validateShape(input: unknown): SchemaIssue[] {
  const out: SchemaIssue[] = [];
  if (!isObj(input)) return [{ path: '$', message: 'content must be an object' }];
  for (const [key, check] of Object.entries(FIELDS)) {
    const v = input[key];
    if (!Array.isArray(v)) {
      out.push({ path: key, message: 'must be an array' });
      continue;
    }
    v.forEach((x, i) => check(x, `${key}[${i}]`, out));
  }
  for (const k of Object.keys(input)) if (!(k in FIELDS)) out.push({ path: k, message: 'unknown collection' });
  return out;
}

export type ParseResult = { ok: true; pack: ContentPack; issues: [] } | { ok: false; pack: null; issues: SchemaIssue[] };

/** Parse unknown JSON into a ContentPack (structure only; run `lintContent` for semantic rules). */
export function parseContent(input: unknown): ParseResult {
  const issues = validateShape(input);
  if (issues.length) return { ok: false, pack: null, issues };
  return { ok: true, pack: input as ContentPack, issues: [] };
}

/** Merge several authored files (for example one per unit) into one pack. Order is kept. */
export function mergePacks(packs: ContentPack[]): ContentPack {
  const out = emptyPack();
  for (const p of packs) {
    out.constructions.push(...p.constructions);
    out.examples.push(...p.examples);
    out.transforms.push(...p.transforms);
    out.questions.push(...p.questions);
    out.topics.push(...p.topics);
  }
  return out;
}
