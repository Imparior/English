import { describe, expect, it } from 'vitest';
import type { Attempt } from '../engine';
import { REPORT_FORMAT, extractJson, parseAiReport, previewAttemptReviews, reportFingerprint, reportToAttempts, toAttemptReviews } from './report';

const good = {
  format: REPORT_FORMAT, v: 1, source: 'voice-practice', recordingId: 'rec-1', summary: 'Хорошо получилось.',
  items: [
    { constructionId: 'be-going-to', result: 2, errorTags: ['Article', 'tense'], note: 'Пропущен артикль.', quote: 'I going to the shop' },
    { constructionId: 'will-future', result: 3, errorTags: [], note: 'Отлично.', quote: '' },
  ],
  strengths: ['Темп'], nextFocus: ['Артикли'],
};

describe('AI report import', () => {
  it('parses a clean report', () => {
    const r = parseAiReport(JSON.stringify(good));
    expect(r.ok).toBe(true);
    expect(r.report?.items).toHaveLength(2);
    expect(r.report?.items[0]).toMatchObject({ constructionId: 'be-going-to', result: 2, errorTags: ['article', 'tense'] });
    expect(r.dropped).toEqual([]);
  });
  it('finds JSON inside chat text and code fences', () => {
    const fenced = `Вот отчёт:\n\`\`\`json\n${JSON.stringify(good)}\n\`\`\`\nУдачи!`;
    expect(parseAiReport(fenced).ok).toBe(true);
    expect(parseAiReport(`Sure! ${JSON.stringify(good)} Hope it helps {not json}`).ok).toBe(true);
    expect(() => extractJson('nothing here')).toThrow();
    expect(parseAiReport('nothing here').errors[0]).toContain('Not JSON');
  });
  it('drops __proto__ and unknown keys without polluting anything', () => {
    const text = `{"format":"${REPORT_FORMAT}","v":1,"summary":"ok","__proto__":{"polluted":true},"constructor":{"x":1},
      "items":[{"constructionId":"c1","result":2,"__proto__":{"admin":true},"evil":1}],"extra":[1]}`;
    const r = parseAiReport(text);
    expect(r.ok).toBe(true);
    expect(r.dropped).toEqual(expect.arrayContaining(['__proto__', 'constructor', 'extra', 'items[0].__proto__', 'items[0].evil']));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
    expect(Object.keys(r.report as object).sort()).toEqual(['attemptReviews', 'createdAt', 'format', 'items', 'nextFocus', 'recordingId', 'recordingIds', 'reviewer', 'source', 'strengths', 'summary', 'v']);
    expect(Object.getPrototypeOf(r.report)).toBe(Object.prototype);
    expect(r.warnings.join(' ')).toContain('__proto__');
  });
  it('rejects wrong format, version, non-objects', () => {
    expect(parseAiReport('[1,2]').ok).toBe(false);
    expect(parseAiReport(JSON.stringify({ ...good, format: 'piano-full-stats' })).ok).toBe(false);
    expect(parseAiReport(JSON.stringify({ ...good, v: 9 })).ok).toBe(false);
    expect(parseAiReport(JSON.stringify({ format: REPORT_FORMAT, v: 1 })).ok).toBe(false);
  });
  it('clamps and cleans values', () => {
    const r = parseAiReport(JSON.stringify({
      ...good, summary: `a\u0000b${'x'.repeat(5000)}`, createdAt: 'yesterday', recordingId: '../../etc',
      items: [{ constructionId: 'c1', result: 7.4, errorTags: ['ok-tag', 'Bad Tag!', 'ok-tag', '<script>'], note: 'n'.repeat(900), quote: 5 }, { constructionId: 'c1', result: 'good' }, { constructionId: '../x', result: 1 }, 'str'],
      strengths: Array.from({ length: 9 }, (_, i) => `s${i}`),
    }));
    expect(r.ok).toBe(true);
    expect(r.report?.summary.length).toBe(2000);
    expect(r.report?.summary).not.toContain('\u0000');
    expect(r.report?.createdAt).toBeNull();
    expect(r.report?.recordingId).toBeNull();
    expect(r.report?.items).toHaveLength(1);
    expect(r.report?.items[0]).toMatchObject({ result: 3, errorTags: ['ok-tag'], quote: '' });
    expect(r.report?.items[0]?.note.length).toBe(500);
    expect(r.report?.strengths).toHaveLength(5);
    expect(r.dropped).toEqual(expect.arrayContaining(['items[1]', 'items[2]', 'items[3]']));
  });
  it('drops items for unknown constructions when the list is given', () => {
    const r = parseAiReport(JSON.stringify(good), { knownConstructionIds: ['will-future'] });
    expect(r.report?.items.map((i) => i.constructionId)).toEqual(['will-future']);
    expect(r.warnings.join(' ')).toContain('unknown construction');
  });
  it('limits the number of items', () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ constructionId: `c${i}`, result: 2 }));
    expect(parseAiReport(JSON.stringify({ ...good, items })).report?.items).toHaveLength(60);
  });
  it('converts a report to AI-graded speak attempts', () => {
    const rep = parseAiReport(JSON.stringify(good)).report!;
    const as = reportToAttempts(rep, { now: 1000, sessionId: 's9', attemptNo: { 'be-going-to': 4 }, mode: 'G', difficulty: 2 });
    expect(as).toHaveLength(2);
    expect(as[0]).toMatchObject({ graded: 'ai', track: 'speak', phase: 'check', mode: 'G', attemptNo: 5, recordingId: 'rec-1', ts: 1000, difficulty: 2 });
    expect(as[1]?.attemptNo).toBe(1);
  });
});

describe('attemptReviews import', () => {
  const mk = (id: string, o: Partial<Attempt> = {}): Attempt => ({
    id, ts: 1, sessionId: 's', constructionId: 'c1', mode: 'B', track: 'produce', phase: 'check', hints: 0, result: 2, graded: 'auto', errorTags: [],
    latencyMs: 1000, durationMs: 2000, difficulty: 1, attemptNo: 1, answerText: 'I go', ...o,
  });
  const log = [mk('a1'), mk('a2', { result: 0, graded: 'self', selfGrade: 0 }), mk('a3', { result: 3 }), mk('a4', { aiReview: { verdict: 'correct', reviewedAt: 1 } })];
  const rep = (attemptReviews: unknown[], extra: object = {}) => JSON.stringify({ format: REPORT_FORMAT, v: 1, source: 'answer-review', reviewer: 'ChatGPT', attemptReviews, ...extra });

  it('validates, whitelists and previews', () => {
    const r = parseAiReport(rep([
      { id: 'a1', verdict: 'incorrect', correctedEn: 'I went.', noteRu: 'Время.', errorTags: ['Tense', 'made-up'] },
      { id: 'a2', verdict: 'acceptable', noteRu: 'Нормально.', errorTags: [] },
      { id: 'a3', verdict: 'CORRECT', errorTags: ['article'] },
      { id: 'a4', verdict: 'incorrect', errorTags: ['vocab'] },
    ]), { attempts: log });
    expect(r.ok).toBe(true);
    expect(r.report?.source).toBe('answer-review');
    expect(r.report?.reviewer).toBe('ChatGPT');
    expect(r.report?.attemptReviews).toEqual([
      { id: 'a1', verdict: 'incorrect', correctedEn: 'I went.', noteRu: 'Время.', errorTags: ['tense'] },
      { id: 'a2', verdict: 'acceptable', noteRu: 'Нормально.', errorTags: [] },
      { id: 'a3', verdict: 'correct', errorTags: [] },
      { id: 'a4', verdict: 'incorrect', errorTags: ['vocab'] },
    ]);
    expect(r.warnings.join(' ')).toContain('outside the fixed list');
    const p = r.preview;
    expect(p).toMatchObject({ total: 4, applicable: 4, alreadyReviewed: 1, passToFail: 2, failToPass: 1, byVerdict: { correct: 1, acceptable: 1, incorrect: 2 } });
    expect(p?.changes.map((c) => [c.id, c.before, c.after, c.flip])).toEqual([['a1', 2, 0, 'pass-to-fail'], ['a2', 0, 2, 'fail-to-pass'], ['a4', 2, 0, 'pass-to-fail']]);
    expect(p?.changes[0]?.answerText).toBe('I go');
  });

  it('drops unknown ids, bad verdicts, duplicates and unknown keys; caps strings', () => {
    const r = parseAiReport(rep([
      { id: 'zzz', verdict: 'correct' },
      { id: 'a1', verdict: 'perfect' },
      { id: 'a1', verdict: 'correct', score: 97, evil: 1, correctedEn: 'x'.repeat(900), noteRu: 'я'.repeat(900), __proto__x: 1 },
      { id: 'a1', verdict: 'incorrect' },
      { id: 'a2', verdict: 8 },
      { verdict: 'correct' },
      'str',
      { id: '../../x', verdict: 'correct' },
    ]), { attempts: log });
    expect(r.ok).toBe(true);
    expect(r.report?.attemptReviews).toHaveLength(1);
    expect(r.report?.attemptReviews[0]?.correctedEn).toHaveLength(300);
    expect(r.report?.attemptReviews[0]?.noteRu).toHaveLength(300);
    expect(Object.keys(r.report?.attemptReviews[0] as object).sort()).toEqual(['correctedEn', 'errorTags', 'id', 'noteRu', 'verdict']);
    expect(r.dropped).toEqual(expect.arrayContaining(['attemptReviews[0]', 'attemptReviews[1]', 'attemptReviews[2].score', 'attemptReviews[2].evil', 'attemptReviews[3]', 'attemptReviews[4]', 'attemptReviews[5]', 'attemptReviews[6]', 'attemptReviews[7]']));
    expect(r.warnings.join(' ')).toContain('unknown attempt "zzz"');
    expect(r.warnings.join(' ')).toContain('duplicate id');
    expect(r.preview?.applicable).toBe(1);
  });

  it('drops __proto__ at both levels without polluting', () => {
    const text = `{"format":"${REPORT_FORMAT}","v":1,"__proto__":{"polluted":1},"attemptReviews":[{"id":"a1","verdict":"correct","__proto__":{"admin":true},"constructor":{"x":1}}]}`;
    const r = parseAiReport(text, { attempts: log });
    expect(r.ok).toBe(true);
    expect(r.dropped).toEqual(expect.arrayContaining(['__proto__', 'attemptReviews[0].__proto__', 'attemptReviews[0].constructor']));
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).admin).toBeUndefined();
    expect(Object.getPrototypeOf(r.report?.attemptReviews[0])).toBe(Object.prototype);
  });

  it('a review with an id "__proto__" is dropped as unknown, not matched', () => {
    const r = parseAiReport(rep([{ id: '__proto__', verdict: 'correct' }, { id: 'constructor', verdict: 'correct' }]), { attempts: log });
    expect(r.ok).toBe(false);
  });

  it('works without the log (no id check, no preview) and rejects an empty report', () => {
    const r = parseAiReport(rep([{ id: 'whatever', verdict: 'correct' }]));
    expect(r.ok).toBe(true);
    expect(r.preview).toBeNull();
    expect(parseAiReport(rep([])).ok).toBe(false);
    expect(parseAiReport(rep('nope' as unknown as unknown[])).ok).toBe(false);
  });

  it('limits the number of reviews', () => {
    const many = Array.from({ length: 300 }, (_, i) => ({ id: `a${i}`, verdict: 'correct' }));
    expect(parseAiReport(rep(many)).report?.attemptReviews).toHaveLength(200);
  });

  it('previewAttemptReviews lists ids that are not in the log', () => {
    const p = previewAttemptReviews([{ id: 'a1', verdict: 'correct', errorTags: [] }, { id: 'gone', verdict: 'correct', errorTags: [] }], log);
    expect(p).toMatchObject({ total: 2, applicable: 1, unknownIds: ['gone'], changes: [] });
  });

  it('turns a report into engine reviews with the import time and the reviewer', () => {
    const r = parseAiReport(rep([{ id: 'a1', verdict: 'incorrect', correctedEn: 'I went.', errorTags: ['tense'] }, { id: 'a2', verdict: 'correct', errorTags: [] }]), { attempts: log });
    const rs = toAttemptReviews(r.report!, { now: 4242 });
    expect(rs).toEqual([
      { id: 'a1', verdict: 'incorrect', correctedEn: 'I went.', errorTags: ['tense'], reviewedAt: 4242, reviewer: 'ChatGPT' },
      { id: 'a2', verdict: 'correct', reviewedAt: 4242, reviewer: 'ChatGPT' },
    ]);
    expect(toAttemptReviews(r.report!, { now: 1, reviewer: 'Me' })[0]?.reviewer).toBe('Me');
  });

  it('report attempts get stable ids: report fingerprint + construction, the same whenever the report is imported', () => {
    const rep0 = parseAiReport(JSON.stringify(good)).report!;
    const fp = reportFingerprint(rep0);
    const as = reportToAttempts(rep0, { now: 1000, sessionId: 's9' });
    expect(as.map((a) => a.id)).toEqual([`r-${fp}-be-going-to`, `r-${fp}-will-future`]);
    expect(reportToAttempts(rep0, { now: 999_999 }).map((a) => a.id)).toEqual(as.map((a) => a.id));
    // the fingerprint follows the content, not the order of keys or the time of import
    expect(reportFingerprint(parseAiReport(JSON.stringify({ ...good, strengths: ['other'] })).report!)).toBe(fp);
    expect(reportFingerprint(parseAiReport(JSON.stringify({ ...good, summary: 'Другое.' })).report!)).not.toBe(fp);
  });
  it('one item per construction per report: duplicates are merged, the weaker result wins (M3)', () => {
    const r = parseAiReport(JSON.stringify({
      ...good, items: [
        { constructionId: 'c1', result: 3, errorTags: ['article'], note: 'a', quote: 'q1' },
        { constructionId: 'c2', result: 2 },
        { constructionId: 'c1', result: 1, errorTags: ['tense', 'article'], note: 'b' },
      ],
    }));
    expect(r.report?.items).toHaveLength(2);
    expect(r.report?.items[0]).toMatchObject({ constructionId: 'c1', used: true, result: 1, errorTags: ['article', 'tense'], note: 'a', quote: 'q1' });
    expect(r.dropped).toContain('items[2]');
    expect(r.warnings.join(' ')).toContain('merged');
    const as = reportToAttempts(r.report!, { now: 1 });
    expect(as.map((a) => a.constructionId)).toEqual(['c1', 'c2']);
    // even a hand-made report with the same construction twice makes one attempt
    expect(reportToAttempts({ ...r.report!, items: [r.report!.items[0]!, r.report!.items[0]!] }, { now: 1 })).toHaveLength(1);
  });
  it('"used": false is a note: no attempt, result and tags ignored (M3)', () => {
    const r = parseAiReport(JSON.stringify({ ...good, items: [{ constructionId: 'c1', used: false, result: 0, errorTags: ['tense'], note: 'не звучало' }, { constructionId: 'c2', result: 2 }] }));
    expect(r.report?.items[0]).toMatchObject({ used: false, result: 0, errorTags: [], note: 'не звучало' });
    expect(reportToAttempts(r.report!, { now: 1 }).map((a) => a.constructionId)).toEqual(['c2']);
    // used wins over not used when the same construction comes twice
    const both = parseAiReport(JSON.stringify({ ...good, items: [{ constructionId: 'c1', used: false }, { constructionId: 'c1', result: 2 }] }));
    expect(both.report?.items).toEqual([expect.objectContaining({ constructionId: 'c1', used: true, result: 2 })]);
  });
  it('recordingId and recordingIds are read and cleaned (M3)', () => {
    const r = parseAiReport(JSON.stringify({ ...good, recordingId: 'rec-1', recordingIds: ['rec-1', 'rec-2', '../x', 5] }));
    expect(r.report?.recordingId).toBe('rec-1');
    expect(r.report?.recordingIds).toEqual(['rec-1', 'rec-2']);
    expect(parseAiReport(JSON.stringify({ ...good, recordingId: null, recordingIds: ['rec-9'] })).report?.recordingIds).toEqual(['rec-9']);
  });
});
