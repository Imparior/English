import { describe, expect, it } from 'vitest';
import { answerFields, autoResult, checkAnswer, diffTokens, expandForms, gradeComprehension, normalize, reviewAttempt, sanitizeTags, similarity, suggestTags, verdictResult } from './check';
import type { Attempt } from './types';

const ACCEPTED = ["I'm going to call my boss tomorrow.", 'I am going to call my boss tomorrow.', "Tomorrow I'm going to call my boss."];

describe('normalize', () => {
  it('ignores case, punctuation, curly quotes, hyphens and extra spaces', () => {
    expect(normalize('  I’m  GOING to call, my boss -- tomorrow!! ')).toBe("i'm going to call my boss tomorrow");
    expect(normalize('Well-known "quote"')).toBe('well known quote');
    expect(normalize("'Hello'")).toBe('hello');
  });
  it('expands contractions to all readings', () => {
    expect(expandForms("I'm")).toEqual(['i am']);
    expect(expandForms("don't")).toEqual(['do not']);
    expect(expandForms("won't")).toEqual(['will not']);
    expect(expandForms("she's")).toEqual(['she is', 'she has']);
    expect(expandForms("I'd go")).toEqual(['i would go', 'i had go']);
    expect(expandForms("John's car")).toEqual(["john's car"]);
    expect(expandForms("gonna")).toEqual(['going to']);
  });
});

describe('checkAnswer', () => {
  it('matches exact, case/punctuation and contraction variants automatically', () => {
    expect(checkAnswer("i'm going to call my boss tomorrow", ACCEPTED)).toMatchObject({ kind: 'match', index: 0, strict: true });
    expect(checkAnswer('I AM going to call my boss, tomorrow!', ACCEPTED)).toMatchObject({ kind: 'match' }); // "I'm" and "I am" are the same reading
    expect(checkAnswer('I am going to call my boss tomorrow', ["I'm going to call my boss tomorrow."])).toMatchObject({ kind: 'match', strict: false });
    expect(checkAnswer("Tomorrow I am going to call my boss", ACCEPTED).kind).toBe('match');
  });
  it('treats a hinted ambiguous contraction both ways', () => {
    expect(checkAnswer("I'd already left", ['I had already left.']).kind).toBe('match');
    expect(checkAnswer("He's finished", ['He has finished.']).kind).toBe('match');
  });
  it('does not match wrong sentences and gives the closest variant with a diff', () => {
    const o = checkAnswer('I going to call my boss tomorrow', ACCEPTED);
    expect(o.kind).toBe('review');
    if (o.kind !== 'review') return;
    expect(o.closest).toBe(ACCEPTED[0]);
    expect(o.diff.some((d) => d.op !== 'same')).toBe(true);
    expect(o.nearMiss).toBe(true);
    expect(o.similarity).toBeGreaterThan(0.7);
  });
  it('empty or unrelated input goes to self grading', () => {
    expect(checkAnswer('', ACCEPTED).kind).toBe('review');
    const o = checkAnswer('banana', ACCEPTED);
    expect(o).toMatchObject({ kind: 'review', nearMiss: false });
  });
  it('auto result: fast clean 3, slow clean 2, hinted 2, self grading null', () => {
    const m = checkAnswer(ACCEPTED[0]!, ACCEPTED);
    expect(autoResult(m, { hints: 0, latencyMs: 2000, fastMs: 4000 })).toBe(3);
    expect(autoResult(m, { hints: 0, latencyMs: 9000, fastMs: 4000 })).toBe(2);
    expect(autoResult(m, { hints: 1, latencyMs: 1000, fastMs: 4000 })).toBe(2);
    expect(autoResult(checkAnswer('x', ACCEPTED), { hints: 0, latencyMs: 1, fastMs: 1 })).toBeNull();
  });
});

describe('diff', () => {
  it('marks missing, extra, replaced tokens', () => {
    expect(diffTokens('i call boss', 'i call my boss')).toEqual([
      { op: 'same', text: 'i' }, { op: 'same', text: 'call' }, { op: 'missing', expected: 'my' }, { op: 'same', text: 'boss' },
    ]);
    expect(diffTokens('she go home', 'she goes home')).toEqual([
      { op: 'same', text: 'she' }, { op: 'replace', input: 'go', expected: 'goes' }, { op: 'same', text: 'home' },
    ]);
    expect(diffTokens('a b c', 'a c')).toEqual([{ op: 'same', text: 'a' }, { op: 'extra', input: 'b' }, { op: 'same', text: 'c' }]);
    expect(similarity('a b c d', 'a b c d')).toBe(1);
  });
  it('suggests error tags', () => {
    expect(suggestTags(diffTokens('i saw dog', 'i saw the dog'))).toContain('article');
    expect(suggestTags(diffTokens('i going to call', 'i am going to call'))).toContain('aux');
    expect(suggestTags(diffTokens('i did not go', 'i did go'))).toContain('negation');
    expect(suggestTags(diffTokens('i live on moscow', 'i live in moscow'))).toContain('preposition');
    expect(suggestTags(diffTokens('she go home', 'she goes home'))).toContain('verb-form');
    expect(suggestTags(diffTokens('home she goes', 'she goes home'))).toContain('word-order');
  });
});

describe('comprehension', () => {
  it('grades by the share of tapped (misunderstood) blocks', () => {
    expect(gradeComprehension(4, [])).toBe(3);
    expect(gradeComprehension(4, [], { hints: 1 })).toBe(2);
    expect(gradeComprehension(3, [1])).toBe(2);
    expect(gradeComprehension(4, [0, 1])).toBe(1);
    expect(gradeComprehension(3, [0, 1, 2])).toBe(0);
    expect(gradeComprehension(3, [7, -1])).toBe(3);
  });
});

const att = (o: Partial<Attempt> = {}): Attempt => ({
  id: 'a-1-s-0', ts: 1000, sessionId: 's', constructionId: 'c1', mode: 'B', track: 'produce', phase: 'check', hints: 0, result: 3, graded: 'auto', errorTags: [],
  latencyMs: 1500, durationMs: 4000, difficulty: 2, attemptNo: 1, ...o,
});

describe('answer record', () => {
  it('saves the exact text, the variants and the checker verdict', () => {
    const typed = "  i'm going to call my Boss tomorow ";
    const out = checkAnswer(typed, ACCEPTED);
    expect(answerFields(typed, ACCEPTED, out)).toEqual({ answerText: typed, acceptedSnapshot: ACCEPTED, autoVerdict: 'no-match' });
    const ok = "I'm going to call my boss tomorrow.";
    expect(answerFields(ok, ACCEPTED, checkAnswer(ok, ACCEPTED)).autoVerdict).toBe('match');
  });
  it('clips long text and long variant lists', () => {
    const f = answerFields('x'.repeat(5000), Array.from({ length: 50 }, () => 'y'.repeat(900)), { kind: 'review', closest: null, similarity: 0, diff: [], nearMiss: false, suggestedTags: [] });
    expect(f.answerText).toHaveLength(1000);
    expect(f.acceptedSnapshot).toHaveLength(20);
    expect(f.acceptedSnapshot[0]).toHaveLength(300);
  });
  it('sanitizeTags keeps only the fixed list', () => {
    expect(sanitizeTags(['Article', 'article', 'nonsense', 5, ' tense ', '__proto__'])).toEqual(['article', 'tense']);
    expect(sanitizeTags(undefined)).toEqual([]);
  });
});

describe('verdict -> result', () => {
  it('maps the three verdicts onto 0..3', () => {
    expect(verdictResult('correct', 3, [])).toBe(3);
    expect(verdictResult('correct', 2, [])).toBe(2);
    expect(verdictResult('correct', 0, [])).toBe(2);
    expect(verdictResult('acceptable', 3, ['vocab'])).toBe(2);
    expect(verdictResult('acceptable', 0, [])).toBe(2);
    expect(verdictResult('incorrect', 3, ['tense'])).toBe(0);
    expect(verdictResult('incorrect', 2, [])).toBe(0);
    expect(verdictResult('incorrect', 2, ['spelling'])).toBe(1);
  });
});

describe('reviewAttempt', () => {
  it('replaces result, tags and graded; keeps the old values and does not mutate', () => {
    const a = att({ result: 3, graded: 'auto', autoVerdict: 'match' });
    const b = reviewAttempt(a, { verdict: 'incorrect', correctedEn: 'I went there.', noteRu: 'Прошедшее время.', errorTags: ['Tense', 'bogus'], reviewedAt: 77, reviewer: 'ChatGPT' });
    expect(b).toMatchObject({ result: 0, graded: 'ai', errorTags: ['tense'], preReview: { result: 3, graded: 'auto', errorTags: [] }, autoVerdict: 'match' });
    expect(b.aiReview).toEqual({ verdict: 'incorrect', correctedEn: 'I went there.', noteRu: 'Прошедшее время.', errorTags: ['tense'], reviewedAt: 77, reviewer: 'ChatGPT' });
    expect(a).toMatchObject({ result: 3, graded: 'auto' });
    expect(a.aiReview).toBeUndefined();
  });
  it('a learner miss can become a pass; a correct verdict clears tags', () => {
    const a = att({ result: 0, graded: 'self', selfGrade: 0, errorTags: ['article'], autoVerdict: 'no-match' });
    const b = reviewAttempt(a, { verdict: 'correct', errorTags: ['article'], reviewedAt: 1 });
    expect(b).toMatchObject({ result: 2, graded: 'ai', errorTags: [], selfGrade: 0, preReview: { result: 0, graded: 'self', errorTags: ['article'] } });
    expect(b.aiReview?.errorTags).toBeUndefined();
  });
  it('a second review is computed from the original values, not from the first review', () => {
    const a = att({ result: 3 });
    const first = reviewAttempt(a, { verdict: 'incorrect', errorTags: ['tense'], reviewedAt: 1 });
    const second = reviewAttempt(first, { verdict: 'correct', reviewedAt: 2 });
    expect(second.result).toBe(3);
    expect(second.preReview).toEqual({ result: 3, graded: 'auto', errorTags: [] });
    expect(second.aiReview?.reviewedAt).toBe(2);
  });
  it('clips long text', () => {
    const b = reviewAttempt(att(), { verdict: 'acceptable', correctedEn: 'x'.repeat(900), noteRu: 'я'.repeat(900), reviewedAt: 1 });
    expect(b.aiReview?.correctedEn).toHaveLength(300);
    expect(b.aiReview?.noteRu).toHaveLength(300);
  });
});
