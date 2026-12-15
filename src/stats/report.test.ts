import { describe, expect, it } from 'vitest';
import { REPORT_FORMAT, extractJson, parseAiReport, reportToAttempts } from './report';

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
    expect(Object.keys(r.report as object).sort()).toEqual(['createdAt', 'format', 'items', 'nextFocus', 'recordingId', 'source', 'strengths', 'summary', 'v']);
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
    const items = Array.from({ length: 100 }, () => ({ constructionId: 'c1', result: 2 }));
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
