import { describe, expect, it } from 'vitest';
import { type ContentPack, CONSTRUCTION_MARKERS, ambiguities, emptyPack, lintContent, lintErrors, mergePacks, parseContent, resolvedTokens, validateShape } from './index';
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

describe('lint: ambiguous contractions (audit H3)', () => {
  const ex = (en: string, altEn: string[], constructionId = 'x') => ({
    ...clone().examples[0]!, id: `${constructionId}.01`, constructionIds: [constructionId], en, altEn,
    blocks: [{ en, ru: 'x' }],
  });
  const packWith = (...examples: ReturnType<typeof ex>[]): ContentPack => {
    const p = clone();
    p.examples = examples;
    p.constructions = [{ ...p.constructions[0]!, id: 'x', confusedWith: [], prereq: [] }];
    p.transforms = [];
    p.questions = [];
    p.topics = [];
    return p;
  };
  const issues = (p: ContentPack) => lintContent(p, { ...OPTS, minExamples: 1, markers: {} }).filter((i) => i.severity === 'error').map((i) => i.code);
  it('finds the right reading of \'s and \'d', () => {
    expect(resolvedTokens("It's been raining").join(' ')).toBe('it has been raining');
    expect(resolvedTokens("It's raining").join(' ')).toBe('it is raining');
    expect(resolvedTokens("He's got a car").join(' ')).toBe('he has got a car');
    expect(resolvedTokens("You'd better go").join(' ')).toBe('you had better go');
    expect(resolvedTokens("I'd rather go").join(' ')).toBe('i would rather go');
    expect(resolvedTokens("If I'd known, I'd have called").join(' ')).toBe('if i had known i would have called');
    expect(ambiguities("my aunt's house, the driver's license, tomorrow morning's meeting")).toEqual([]); // possessives
    expect(resolvedTokens("My brother's good at it").join(' ')).toBe('my brother is good at it');
  });
  it('fails an accepted \'s / \'d with no spelled-out sibling', () => {
    expect(issues(packWith(ex("It's time to go.", ['It is time to leave.'])))).toContain('contraction-unresolved');
    expect(issues(packWith(ex("It's time to go.", ['It is time to go.'])))).toEqual([]);
    expect(issues(packWith(ex("I'd rather stay.", ["I'd rather stay home."])))).toContain('contraction-unresolved');
    expect(issues(packWith(ex("I'd rather stay.", ['I would rather stay.'])))).toEqual([]);
  });
  it('fails a sibling that spells out the wrong reading', () => {
    expect(issues(packWith(ex("It's been raining.", ['It is been raining.', 'It has been raining.'])))).toContain('contraction-wrong');
    expect(issues(packWith(ex("You'd better go.", ['You would better go.', 'You had better go.'])))).toContain('contraction-wrong');
    expect(issues(packWith(ex("You'd better go.", ['You had better go.'])))).toEqual([]);
  });
});

describe('lint: variants must show the construction (audit H4)', () => {
  const p = (en: string, altEn: string[]): ContentPack => {
    const base = clone();
    base.examples = [{ ...base.examples[0]!, id: 'have-to.01', constructionIds: ['have-to'], en, altEn, blocks: [{ en, ru: 'x' }] }];
    base.constructions = [{ ...base.constructions[0]!, id: 'have-to', confusedWith: [], prereq: [] }];
    base.transforms = [];
    base.questions = [];
    base.topics = [];
    return base;
  };
  const bypass = (pk: ContentPack) => lintContent(pk, { ...OPTS, minExamples: 1 }).filter((i) => i.code === 'alt-bypass');
  it('flags a right-English variant that skips the target', () => {
    expect(bypass(p('I have to go now.', ['I need to go now.']))).toHaveLength(1);
    expect(bypass(p('I have to go now.', ["I've got to go now.", 'I have to leave now.']))).toHaveLength(0);
  });
  it('has a marker for every construction of the authored pack and runs on contracted forms', () => {
    expect(bypass(p("I've got to go now.", ['I have to go now.']))).toHaveLength(0);
    expect(Object.keys(CONSTRUCTION_MARKERS)).toHaveLength(60);
  });
});

describe('lint: ladder supply (audit H5, M8)', () => {
  const mk = (specs: [number, string][]): ContentPack => {
    const base = clone();
    base.constructions = [{ ...base.constructions[0]!, id: 'x', confusedWith: [], prereq: [] }];
    base.examples = specs.map(([d, topic], i) => ({
      ...base.examples[0]!, id: `x.${i}`, constructionIds: ['x'], difficulty: d as 1, topic: topic as 'daily', en: `Sentence ${i}.`, altEn: [`Other ${i}.`], blocks: [{ en: `Sentence ${i}.`, ru: 'x' }],
    }));
    base.transforms = [];
    base.questions = [];
    base.topics = [];
    return base;
  };
  const codes = (pk: ContentPack) => lintContent(pk, { ...OPTS, minExamples: 1, markers: {}, minPerDifficulty: 2, minTopicsMid: 3 }).map((i) => i.code);
  it('needs two examples at difficulty 1..3 and three topics at 3-4', () => {
    const thin = mk([[1, 'daily'], [2, 'daily'], [2, 'work'], [3, 'daily'], [3, 'work']]);
    expect(codes(thin)).toContain('difficulty-thin');
    expect(codes(thin)).toContain('topic-spread');
    const ok = mk([[1, 'daily'], [1, 'work'], [2, 'daily'], [2, 'work'], [3, 'daily'], [3, 'work'], [4, 'usLife']]);
    expect(codes(ok)).not.toContain('difficulty-thin');
    expect(codes(ok)).not.toContain('topic-spread');
  });
});
