import { describe, expect, it } from 'vitest';
import { type ContentPack, emptyPack, lintContent, lintErrors, mergePacks, parseContent, validateShape } from './index';
import { seedPack } from './seed';

const clone = (): ContentPack => JSON.parse(JSON.stringify(seedPack));
const OPTS = { minExamples: 2, requireAllUnits: false };
const codes = (p: ContentPack, o = OPTS) => lintContent(p, o).filter((i) => i.severity === 'error').map((i) => i.code);

describe('schema', () => {
  it('accepts the seed through JSON', () => {
    const r = parseContent(JSON.parse(JSON.stringify(seedPack)));
    expect(r.ok).toBe(true);
  });
  it('reports shape problems with paths', () => {
    const bad = clone() as unknown as Record<string, unknown>;
    (bad.examples as Record<string, unknown>[])[0]!.topic = 'sports';
    (bad.constructions as Record<string, unknown>[])[1]!.unit = '2';
    bad.extra = [];
    const paths = validateShape(bad).map((i) => i.path);
    expect(paths).toContain('examples[0].topic');
    expect(paths).toContain('constructions[1].unit');
    expect(paths).toContain('extra');
    expect(validateShape(null)[0]?.path).toBe('$');
  });
  it('merges packs', () => {
    expect(mergePacks([seedPack, emptyPack()]).examples).toHaveLength(seedPack.examples.length);
  });
});

describe('lint', () => {
  it('seed is clean with relaxed options', () => expect(lintErrors(lintContent(seedPack, OPTS))).toEqual([]));
  it('seed fails the full rules (few examples, units missing)', () => {
    const c = codes(seedPack, {} as typeof OPTS);
    expect(c).toContain('examples-few');
    expect(c).toContain('unit-empty');
  });
  it('duplicate ids, unknown refs, cycle', () => {
    const p = clone();
    p.examples[1]!.id = p.examples[0]!.id;
    p.constructions[0]!.prereq = ['present-perfect']; // cycle (be-going-to <-> present-perfect) + later unit
    p.examples[2]!.constructionIds = ['nope'];
    const c = codes(p);
    expect(c).toContain('id-duplicate');
    expect(c).toContain('prereq-cycle');
    expect(c).toContain('prereq-unit');
    expect(c).toContain('example-construction');
  });
  it('unit range', () => {
    const p = clone();
    p.constructions[0]!.unit = 13;
    p.constructions[1]!.unit = 0;
    expect(codes(p).filter((c) => c === 'unit-range')).toHaveLength(2);
  });
  it('empty text, altEn, difficulty, blocks', () => {
    const p = clone();
    p.examples[0]!.ru = '  ';
    p.examples[1]!.altEn = [];
    p.examples[2]!.difficulty = 6 as 5;
    p.examples[3]!.blocks[0]!.en = 'wrong words';
    const c = codes(p);
    expect(c).toEqual(expect.arrayContaining(['empty-text', 'alt-missing', 'difficulty-range', 'blocks-mismatch']));
  });
  it('topic mix is measured only for large packs', () => {
    const p = clone();
    while (p.examples.length < 40) p.examples.push({ ...p.examples[0]!, id: `x${p.examples.length}`, topic: 'daily' });
    expect(codes(p)).toContain('topic-mix');
    expect(codes(p, { ...OPTS, topicTolerance: 1 } as typeof OPTS)).not.toContain('topic-mix');
  });
  it('transforms, questions, topics need valid targets', () => {
    const p = clone();
    p.transforms[0]!.steps[0]!.answers = [];
    p.questions[0]!.targets = ['ghost'];
    p.topics[0]!.targets = [];
    const c = codes(p);
    expect(c).toEqual(expect.arrayContaining(['transform-answers', 'question-target', 'targets-missing']));
  });
});
