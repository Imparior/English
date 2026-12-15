// Semantic lint of authored content. Pure. Rules are documented in docs/CONTENT.md; keep both in sync.
import { CONSTRUCTION_MARKERS } from './markers';
import { ambiguities, literalTokens, resolvedTokens } from './readings';
import { type ContentPack, TOPICS, TOPIC_MIX, UNIT_MAX, UNIT_MIN } from './types';

export type LintSeverity = 'error' | 'warn';
export interface LintIssue {
  severity: LintSeverity;
  code: string;
  /** Id of the offending item, when there is one. */
  id?: string;
  message: string;
}

export interface LintOptions {
  /** Every construction needs at least this many examples (default 5: 60 constructions x 5 = 300 examples). */
  minExamples: number;
  /** Allowed distance from the topic mix target, as a share (0.05 = 5 percentage points). */
  topicTolerance: number;
  /** The topic mix is only measured from this many examples (a tiny pack cannot hit 40/25/15/10/10). */
  minExamplesForMix: number;
  /** Alternative English variants per example (default 1). */
  minAltEn: number;
  /** Every unit 1..12 must have at least one construction. */
  requireAllUnits: boolean;
  /** Per-construction markers every accepted variant must match (`alt-bypass`). Default: the authored pack's markers; constructions without one are skipped. */
  markers: Record<string, RegExp[]>;
  /** Examples needed at each difficulty 1..3 so the ladder's "two clean at the same difficulty" can use two different sentences (`difficulty-thin`). 0 = off. */
  minPerDifficulty: number;
  /** Topics needed among the examples of difficulty 3-4, so stage 6 ("another topic") has a third one (`topic-spread`). 0 = off. */
  minTopicsMid: number;
}

export const DEFAULT_LINT: LintOptions = {
  minExamples: 5, topicTolerance: 0.05, minExamplesForMix: 20, minAltEn: 1, requireAllUnits: true,
  markers: CONSTRUCTION_MARKERS, minPerDifficulty: 0, minTopicsMid: 0,
};

const ID_RE = /^[a-z0-9][a-z0-9._-]*$/;
const blank = (s: unknown) => typeof s !== 'string' || s.trim() === '';
const flat = (s: string) => s.toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/\s+/g, ' ').trim();

export function lintContent(pack: ContentPack, options: Partial<LintOptions> = {}): LintIssue[] {
  const o = { ...DEFAULT_LINT, ...options };
  const out: LintIssue[] = [];
  const err = (code: string, message: string, id?: string) => out.push({ severity: 'error', code, message, ...(id ? { id } : {}) });
  const warn = (code: string, message: string, id?: string) => out.push({ severity: 'warn', code, message, ...(id ? { id } : {}) });

  // ids: format + unique within a collection
  const collections: [string, { id: string }[]][] = [
    ['construction', pack.constructions], ['example', pack.examples], ['transform', pack.transforms],
    ['question', pack.questions], ['topic', pack.topics],
  ];
  for (const [name, items] of collections) {
    const seen = new Set<string>();
    for (const it of items) {
      if (blank(it.id) || !ID_RE.test(it.id)) err('id-format', `${name} id "${it.id}" must match ${ID_RE}`, it.id);
      if (seen.has(it.id)) err('id-duplicate', `duplicate ${name} id "${it.id}"`, it.id);
      seen.add(it.id);
    }
  }

  const cById = new Map(pack.constructions.map((c) => [c.id, c]));
  const known = (ids: string[], code: string, owner: string) => {
    for (const id of ids) if (!cById.has(id)) err(code, `${owner} refers to unknown construction "${id}"`, owner);
  };

  // constructions
  for (const c of pack.constructions) {
    for (const f of ['pattern', 'meaningRu', 'explainRu', 'ruPitfall'] as const) {
      if (blank(c[f])) err('empty-text', `construction ${c.id}: ${f} is empty`, c.id);
    }
    if (!Number.isInteger(c.unit) || c.unit < UNIT_MIN || c.unit > UNIT_MAX) {
      err('unit-range', `construction ${c.id}: unit ${c.unit} not an integer in ${UNIT_MIN}..${UNIT_MAX}`, c.id);
    }
    known(c.prereq, 'prereq-missing', c.id);
    known(c.confusedWith, 'confused-missing', c.id);
    if (c.prereq.includes(c.id)) err('prereq-self', `construction ${c.id} lists itself as prereq`, c.id);
    if (c.confusedWith.includes(c.id)) err('confused-self', `construction ${c.id} is confusedWith itself`, c.id);
    for (const p of c.prereq) {
      const pc = cById.get(p);
      if (pc && pc.unit > c.unit) err('prereq-unit', `construction ${c.id} (unit ${c.unit}) needs ${p} from later unit ${pc.unit}`, c.id);
    }
  }
  if (o.requireAllUnits) {
    for (let u = UNIT_MIN; u <= UNIT_MAX; u++) {
      if (!pack.constructions.some((c) => c.unit === u)) err('unit-empty', `unit ${u} has no constructions`);
    }
  }
  // acyclic prereq (DFS with colors)
  const color = new Map<string, 0 | 1 | 2>();
  const visit = (id: string, trail: string[]): void => {
    const st = color.get(id) ?? 0;
    if (st === 2) return;
    if (st === 1) {
      err('prereq-cycle', `prereq cycle: ${[...trail.slice(trail.indexOf(id)), id].join(' -> ')}`, id);
      return;
    }
    color.set(id, 1);
    for (const p of cById.get(id)?.prereq ?? []) if (cById.has(p) && p !== id) visit(p, [...trail, id]);
    color.set(id, 2);
  };
  for (const c of pack.constructions) visit(c.id, []);

  // examples
  const perConstruction = new Map<string, number>();
  const topicCount: Record<string, number> = Object.fromEntries(TOPICS.map((t) => [t, 0]));
  for (const e of pack.examples) {
    if (blank(e.en)) err('empty-text', `example ${e.id}: en is empty`, e.id);
    if (blank(e.ru)) err('empty-text', `example ${e.id}: ru is empty`, e.id);
    if (!e.constructionIds.length) err('example-no-construction', `example ${e.id} has no constructionIds`, e.id);
    known(e.constructionIds, 'example-construction', e.id);
    for (const id of new Set(e.constructionIds)) perConstruction.set(id, (perConstruction.get(id) ?? 0) + 1);
    if (!Number.isInteger(e.difficulty) || e.difficulty < 1 || e.difficulty > 5) {
      err('difficulty-range', `example ${e.id}: difficulty ${e.difficulty} not an integer in 1..5`, e.id);
    }
    if (e.topic in topicCount) topicCount[e.topic] = (topicCount[e.topic] ?? 0) + 1;
    if (e.altEn.length < o.minAltEn) err('alt-missing', `example ${e.id}: needs at least ${o.minAltEn} altEn variant(s)`, e.id);
    e.altEn.forEach((a, i) => {
      if (blank(a)) err('empty-text', `example ${e.id}: altEn[${i}] is empty`, e.id);
      else if (flat(a) === flat(e.en)) warn('alt-same', `example ${e.id}: altEn[${i}] equals en`, e.id);
    });
    if (!e.blocks.length) err('blocks-missing', `example ${e.id} has no blocks`, e.id);
    e.blocks.forEach((b, i) => {
      if (blank(b.en) || blank(b.ru)) err('empty-text', `example ${e.id}: blocks[${i}] has empty en or ru`, e.id);
    });
    if (e.blocks.length && flat(e.blocks.map((b) => b.en).join(' ')) !== flat(e.en)) {
      err('blocks-mismatch', `example ${e.id}: blocks joined do not equal en`, e.id);
    }
  }
  for (const c of pack.constructions) {
    const n = perConstruction.get(c.id) ?? 0;
    if (n < o.minExamples) err('examples-few', `construction ${c.id} has ${n} example(s), needs ${o.minExamples}`, c.id);
    const diffs = new Set(pack.examples.filter((e) => e.constructionIds.includes(c.id)).map((e) => e.difficulty));
    if (n >= 3 && diffs.size < 2) warn('difficulty-flat', `construction ${c.id}: all examples have the same difficulty`, c.id);
  }

  // accepted variants: unresolved 's / 'd (H3) and variants that skip the construction (H4)
  const variantChecks = (owner: string, variants: string[], constructionIds: string[]) => {
    const lits = variants.map((v) => literalTokens(v).join(' '));
    variants.forEach((v, i) => {
      const amb = ambiguities(v);
      if (amb.length) {
        const right = resolvedTokens(v).join(' ');
        if (!lits.some((l, k) => k !== i && l === right)) {
          err('contraction-unresolved', `${owner}: "${v}" has an ambiguous ${amb.map((a) => a.token).join(', ')}; add the variant "${right}" (the checker reads 's / 'd only on the typed side)`, owner);
        }
        // a sibling that spells out another reading of one token is a wrong answer in the accepted set
        for (const a of amb) {
          a.readings.slice(1).forEach((r) => {
            const other = resolvedTokens(v, (x) => (x.at === a.at ? r : x.readings[0] as string[])).join(' ');
            if (lits.some((l, k) => k !== i && l === other)) err('contraction-wrong', `${owner}: variant "${other}" spells out ${a.token} as "${r.join(' ')}", but the sentence needs "${(a.readings[0] as string[]).join(' ')}"`, owner);
          });
        }
      }
    });
    for (const cid of new Set(constructionIds)) {
      const rules = o.markers[cid];
      if (!rules) continue;
      variants.forEach((v) => {
        const flatV = resolvedTokens(v).join(' ');
        if (!rules.every((re) => re.test(flatV))) err('alt-bypass', `${owner}: "${v}" does not show ${cid} (accepted variants must use the target construction)`, owner);
      });
    }
  };
  for (const e of pack.examples) variantChecks(e.id, [e.en, ...e.altEn], e.constructionIds);
  // transform steps move between neighbouring constructions on purpose (a question, a negative, "use let instead"), so only the contraction rules apply to them
  for (const t of pack.transforms) t.steps.forEach((s, i) => variantChecks(`${t.id}[${i}]`, s.answers, []));
  if (Object.keys(o.markers).length) {
    for (const c of pack.constructions) if (!o.markers[c.id] && pack.examples.some((e) => e.constructionIds.includes(c.id))) warn('marker-missing', `construction ${c.id} has no marker (src/content/markers.ts)`, c.id);
  }
  // ladder supply: two different sentences at each easy difficulty, a third topic for stage 6 (H5, M8)
  for (const c of pack.constructions) {
    const xs = pack.examples.filter((e) => e.constructionIds.includes(c.id));
    if (!xs.length) continue;
    for (let d = 1; d <= 3 && o.minPerDifficulty > 0; d++) {
      const n = xs.filter((e) => e.difficulty === d).length;
      if (n < o.minPerDifficulty) err('difficulty-thin', `construction ${c.id}: ${n} example(s) at difficulty ${d}, needs ${o.minPerDifficulty}`, c.id);
    }
    const mid = new Set(xs.filter((e) => e.difficulty === 3 || e.difficulty === 4).map((e) => e.topic));
    if (o.minTopicsMid > 0 && mid.size < o.minTopicsMid) err('topic-spread', `construction ${c.id}: examples of difficulty 3-4 cover ${mid.size} topic(s), needs ${o.minTopicsMid} (stage 6 asks for a topic outside the two used at stage 5)`, c.id);
  }

  // topic mix
  const total = pack.examples.length;
  if (total >= o.minExamplesForMix) {
    for (const t of TOPICS) {
      const share = (topicCount[t] ?? 0) / total;
      if (Math.abs(share - TOPIC_MIX[t]) > o.topicTolerance) {
        err('topic-mix', `topic ${t}: ${(share * 100).toFixed(1)}% of examples, target ${TOPIC_MIX[t] * 100}% +-${o.topicTolerance * 100}`);
      }
    }
  }

  // transforms, questions, speech topics
  for (const t of pack.transforms) {
    if (blank(t.base)) err('empty-text', `transform ${t.id}: base is empty`, t.id);
    if (!t.constructionIds.length) err('transform-no-construction', `transform ${t.id} has no constructionIds`, t.id);
    known(t.constructionIds, 'transform-construction', t.id);
    if (!t.steps.length) err('transform-no-steps', `transform ${t.id} has no steps`, t.id);
    t.steps.forEach((s, i) => {
      if (blank(s.instructionRu) || blank(s.explainRu)) err('empty-text', `transform ${t.id}: steps[${i}] has empty ru text`, t.id);
      if (!s.answers.length || s.answers.some(blank)) err('transform-answers', `transform ${t.id}: steps[${i}] needs non-empty answers`, t.id);
    });
  }
  for (const q of pack.questions) {
    if (blank(q.en)) err('empty-text', `question ${q.id}: en is empty`, q.id);
    if (!q.sampleAnswers.length || q.sampleAnswers.some(blank)) err('question-answers', `question ${q.id} needs non-empty sampleAnswers`, q.id);
    if (!q.targets.length) err('targets-missing', `question ${q.id} has no targets`, q.id);
    known(q.targets, 'question-target', q.id);
  }
  for (const s of pack.topics) {
    if (blank(s.ru)) err('empty-text', `speech topic ${s.id}: ru is empty`, s.id);
    if (!s.targets.length) err('targets-missing', `speech topic ${s.id} has no targets`, s.id);
    known(s.targets, 'topic-target', s.id);
  }
  return out;
}

export const lintErrors = (issues: LintIssue[]) => issues.filter((i) => i.severity === 'error');
