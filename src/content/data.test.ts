// Lints whatever unit files exist. While the pack is partial, references to constructions of units that are
// not written yet (ids from docs/SYLLABUS.md) and the global topic mix are tolerated; the full pack is strict.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadPack } from './data';
import { checkAnswer } from '../engine';
import { CONSTRUCTION_MARKERS, ambiguities, lintContent, lintErrors, resolvedTokens, validateShape } from '.';

const syllabus = readFileSync('docs/SYLLABUS.md', 'utf8').split('\n')
  .map((l) => l.split('|')[2]?.trim()).filter((x): x is string => !!x && /^[a-z0-9-]+$/.test(x) && x !== 'id');

/** The ladder needs two different sentences at each of difficulty 1-3 and a third topic at 3-4 for every construction (audit H5, M8). */
const LADDER_SUPPLY = { minPerDifficulty: 2, minTopicsMid: 3 };

describe('authored pack', () => {
  const pack = loadPack();
  const have = new Set(pack.constructions.map((c) => c.id));
  const missing = syllabus.filter((id) => !have.has(id));
  const partial = missing.length > 0;
  it('has only syllabus constructions', () => {
    for (const c of pack.constructions) expect(syllabus, c.id).toContain(c.id);
  });
  it('passes schema', () => {
    expect(validateShape(pack)).toEqual([]);
  });
  it('passes lint', () => {
    let errs = lintErrors(lintContent(pack, { requireAllUnits: false, minExamplesForMix: partial ? 1e9 : 20, ...LADDER_SUPPLY }));
    if (partial) errs = errs.filter((e) => !(['prereq-missing', 'confused-missing'].includes(e.code) && missing.some((m) => e.message.includes(m))));
    expect(errs.map((e) => `${e.code} ${e.id ?? ''} ${e.message}`)).toEqual([]);
  });
  it('gives every construction two examples at difficulty 1, 2 and 3 and three topics at 3-4', () => {
    const issues = lintContent(pack, { requireAllUnits: false, minExamplesForMix: 1e9, ...LADDER_SUPPLY }).filter((i) => ['difficulty-thin', 'topic-spread'].includes(i.code));
    expect(issues.map((i) => i.message)).toEqual([]);
  });
  it('gives every construction a speech topic, a transform set and a question; no altEn repeats en (audit L9)', () => {
    if (partial) return;
    for (const c of pack.constructions) {
      expect(pack.topics.some((t) => t.targets.includes(c.id)), `${c.id} speech topic`).toBe(true);
      expect(pack.transforms.some((t) => t.constructionIds.includes(c.id)), `${c.id} transform set`).toBe(true);
      expect(pack.questions.some((q) => q.targets.includes(c.id)), `${c.id} question`).toBe(true);
    }
    expect(lintContent(pack, { requireAllUnits: false, minExamplesForMix: 1e9 }).filter((i) => i.code === 'alt-same')).toEqual([]);
    expect(pack.examples.find((e) => e.id === 'first-conditional.05')?.altEn).not.toContain(pack.examples.find((e) => e.id === 'first-conditional.05')?.en);
  });
  it('is complete when all units exist', () => {
    if (partial) return;
    expect(pack.constructions.length).toBe(60);
    expect(pack.examples.length).toBeGreaterThanOrEqual(300);
  });
  it('has a marker for every construction', () => {
    for (const c of pack.constructions) expect(CONSTRUCTION_MARKERS[c.id], c.id).toBeDefined();
  });
  it('has no ambiguous \'s or \'d without its spelled-out sibling, and no variant that skips the construction (H3, H4)', () => {
    const bad = lintContent(pack, { requireAllUnits: false, minExamplesForMix: 1e9, ...LADDER_SUPPLY }).filter((i) => ['contraction-unresolved', 'contraction-wrong', 'alt-bypass'].includes(i.code));
    expect(bad.map((i) => i.message)).toEqual([]);
  });
});

describe('authored pack with the checker', () => {
  const pack = loadPack();
  const accepted = (id: string) => { const e = pack.examples.find((x) => x.id === id)!; return [e.en, ...e.altEn]; };
  it('accepts every variant typed as written and typed spelled out', () => {
    for (const e of pack.examples) {
      for (const v of [e.en, ...e.altEn]) {
        expect(checkAnswer(v, [e.en, ...e.altEn]).kind, `${e.id}: ${v}`).toBe('match');
        if (ambiguities(v).length) expect(checkAnswer(resolvedTokens(v).join(' '), [e.en, ...e.altEn]).kind, `${e.id}: ${v} spelled out`).toBe('match');
      }
    }
  });
  it('reads a typed \'s / \'d the right way and the spelled-out wrong way is rejected (68-example probe of the audit)', () => {
    const wrong = (id: string) => {
      const e = pack.examples.find((x) => x.id === id)!;
      return [e.en, ...e.altEn].flatMap((v) => ambiguities(v).flatMap((a) => a.readings.slice(1).map((r) => resolvedTokens(v, (x) => (x.at === a.at ? r : (x.readings[0] as string[]))).join(' '))));
    };
    let probed = 0;
    for (const e of pack.examples) {
      for (const w of wrong(e.id)) {
        probed++;
        expect(checkAnswer(w, accepted(e.id)).kind, `${e.id}: "${w}"`).toBe('review');
      }
    }
    expect(probed).toBeGreaterThan(60);
    expect(checkAnswer('It is been raining all day', ["It's been raining all day.", 'It has been raining all day.']).kind).toBe('review');
    expect(checkAnswer('I would better go', accepted('had-better.02')).kind).toBe('review');
    expect(checkAnswer('I had like a coffee', ["I'd like a coffee.", 'I would like a coffee.']).kind).toBe('review');
  });
  it('rejects the bypass answers of the audit (H4)', () => {
    expect(checkAnswer('People speak English here.', accepted('passive-simple.01')).kind).toBe('review');
    expect(checkAnswer('Someone stole my car last night.', accepted('passive-simple.02')).kind).toBe('review');
    expect(checkAnswer('They say that laughter is the best medicine.', accepted('it-is-said-that.01')).kind).toBe('review');
    expect(checkAnswer('You need to wait for me.', accepted('have-to.02')).kind).toBe('review');
    expect(checkAnswer('You have to bring anything.', accepted('need-to.02')).kind).toBe('review');
    expect(checkAnswer('I just woke up.', accepted('already-yet-just.01')).kind).toBe('review');
    expect(checkAnswer('On Sundays we used to visit Grandma.', accepted('would-habit.01')).kind).toBe('review');
    expect(checkAnswer('He has to be tired.', accepted('must-cant-deduce.01')).kind).toBe('review');
  });
});
