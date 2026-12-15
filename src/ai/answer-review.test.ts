import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Attempt, ERROR_TAGS, applyAiReviews, replayLog } from '../engine';
import { aggregate, buildReviewQueue, REPORT_FORMAT, parseAiReport, toAttemptReviews } from '../stats';
import type { ReviewQueueItem } from '../stats';
import { ANSWER_REVIEW_SCHEMA, REVIEW_BATCH, buildAnswerReviewPrompt, queueLines } from './answer-review';

const queue: ReviewQueueItem[] = [
  { id: 'a-1-s1-0', constructionId: 'be-going-to', mode: 'B', promptRu: 'Я собираюсь позвонить боссу.', answerText: "I'm going call my boss", acceptedSnapshot: ["I'm going to call my boss."], autoVerdict: 'no-match', selfGrade: 1, result: 1, hints: 0 },
  { id: 'a-2-s1-1', constructionId: 'will-future', mode: 'D', promptEn: 'I call him.', answerText: 'I will call him.', steps: [{ promptRu: 'Будущее', answerText: 'I will call him.', autoVerdict: 'match' }], autoVerdict: 'match', result: 3, hints: 1 },
];

describe('buildAnswerReviewPrompt', () => {
  const text = buildAnswerReviewPrompt(queue);
  it('has Russian instructions and an English-only schema with the report format', () => {
    expect(text).toMatch(/Ты проверяешь/);
    expect(text).toContain(ANSWER_REVIEW_SCHEMA);
    expect(ANSWER_REVIEW_SCHEMA).not.toMatch(/[А-Яа-яЁё]/);
    expect(ANSWER_REVIEW_SCHEMA).toContain(`"format": "${REPORT_FORMAT}"`);
    expect(ANSWER_REVIEW_SCHEMA).toContain('"source": "answer-review"');
    expect(ANSWER_REVIEW_SCHEMA).toContain('correct | acceptable | incorrect');
  });
  it('lists every tag of the fixed list and every attempt as one JSON line', () => {
    for (const t of ERROR_TAGS) expect(text).toContain(t.tag);
    const lines = queueLines(queue).split('\n');
    expect(lines).toHaveLength(2);
    expect(JSON.parse(lines[0] as string)).toEqual({ id: 'a-1-s1-0', promptRu: 'Я собираюсь позвонить боссу.', answerText: "I'm going call my boss", acceptedSnapshot: ["I'm going to call my boss."], autoVerdict: 'no-match', learnerSelfGrade: 1 });
    expect(JSON.parse(lines[1] as string)).toMatchObject({ id: 'a-2-s1-1', promptEn: 'I call him.', hints: 1, steps: [{ answerText: 'I will call him.' }] });
    expect(text).toContain(lines.join('\n'));
  });
  it('never asks for a numeric score and demands strict JSON only', () => {
    expect(text).not.toMatch(/score|оценк[ауи] от|баллы? от|из 10|0-100|0 to 100|%/i);
    expect(text).toMatch(/никаких чисел и баллов/);
    expect(text).toMatch(/СТРОГО один JSON/);
  });
  it('is deterministic and handles an empty queue', () => {
    expect(buildAnswerReviewPrompt(queue)).toBe(text);
    expect(buildAnswerReviewPrompt([])).toContain('0 сохранённых');
    expect(REVIEW_BATCH).toBeGreaterThan(0);
  });
  it('its own example answer passes the importer', () => {
    const answer = JSON.stringify({
      format: REPORT_FORMAT, v: 1, source: 'answer-review', reviewer: 'Claude',
      attemptReviews: [{ id: 'a-1-s1-0', verdict: 'incorrect', correctedEn: "I'm going to call my boss.", noteRu: 'Пропущено to.', errorTags: ['aux'] }, { id: 'a-2-s1-1', verdict: 'correct' }],
    });
    const r = parseAiReport(`Вот результат:\n\`\`\`json\n${answer}\n\`\`\``, { knownAttemptIds: queue.map((q) => q.id) });
    expect(r.ok).toBe(true);
    expect(r.report?.attemptReviews).toHaveLength(2);
  });
});

describe('src/ai purity', () => {
  const dir = __dirname;
  for (const f of readdirSync(dir).filter((x) => x.endsWith('.ts') && !x.endsWith('.test.ts'))) {
    it(`${f} has no clock, randomness, DOM or network`, () => {
      const src = readFileSync(join(dir, f), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '');
      expect(src).not.toMatch(/Date\.now\(|new Date\(|Math\.random|performance\.now|(?<![.\w])window\.|(?<![.\w])document\.|localStorage|indexedDB|navigator\.|fetch\(|XMLHttpRequest/);
    });
  }
});

describe('whole loop: save -> queue -> prompt -> import -> apply', () => {
  const mk = (n: number, answerText: string, result: 0 | 2 | 3, o: Partial<Attempt> = {}): Attempt => ({
    id: `a-${n}-s1-${n}`, ts: 1_000_000 + n * 60_000, sessionId: 's1', constructionId: 'be-going-to', mode: 'B', track: 'produce', phase: 'check', hints: 0, result,
    graded: result === 0 ? 'self' : 'auto', errorTags: [], latencyMs: 2000, durationMs: 4000, difficulty: 1, attemptNo: n, answerText, promptRu: `задание ${n}`,
    acceptedSnapshot: ['I am going to call him.'], autoVerdict: result === 0 ? 'no-match' : 'match', ...(result === 0 ? { selfGrade: 0 as const } : {}), ...o,
  });
  const log = [mk(1, 'I am going to call him.', 3), mk(2, 'I am going to phone him.', 0), mk(3, 'I going to call him', 2)];
  it('the AI verdicts replace template/self grading and the unverified share drops', () => {
    const q = buildReviewQueue(log);
    expect(q.map((x) => x.id)).toEqual(['a-2-s1-2', 'a-1-s1-1', 'a-3-s1-3']);
    const prompt = buildAnswerReviewPrompt(q);
    for (const x of q) expect(prompt).toContain(x.id);
    const reply = JSON.stringify({
      format: REPORT_FORMAT, v: 1, source: 'answer-review', reviewer: 'Claude', attemptReviews: [
        { id: 'a-2-s1-2', verdict: 'correct' }, { id: 'a-1-s1-1', verdict: 'correct' }, { id: 'a-3-s1-3', verdict: 'incorrect', correctedEn: 'I am going to call him.', noteRu: 'Нет am.', errorTags: ['aux'] },
      ],
    });
    const imp = parseAiReport(reply, { attempts: log });
    expect(imp.preview).toMatchObject({ applicable: 3, failToPass: 1, passToFail: 1 });
    const res = applyAiReviews(replayLog(log), log, toAttemptReviews(imp.report!, { now: 9_000_000 }));
    expect(res.state).toEqual(replayLog(res.attempts));
    expect(res.attempts.map((a) => [a.result, a.graded])).toEqual([[3, 'ai'], [2, 'ai'], [0, 'ai']]);
    expect(buildReviewQueue(res.attempts)).toEqual([]);
    const before = aggregate(log, { now: 9_000_000 }).indicators.verification;
    const after = aggregate(res.attempts, { now: 9_000_000 }).indicators.verification;
    expect([before.unverifiedShare, after.unverifiedShare]).toEqual([1, 0]);
    expect(after).toMatchObject({ awaitingReview: 0, flippedToPass: 1, flippedToFail: 1 });
  });
});
