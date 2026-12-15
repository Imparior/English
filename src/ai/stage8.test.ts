// Stage 8: AiProvider, voice practice prompt, recordings review prompt, fix request, and the whole answer-review loop with persistence
// (save typed answers -> review queue -> prompt -> a hand-written chatbot reply -> parse -> preview -> apply -> persist -> reload).
import { describe, expect, it } from 'vitest';
import { pack } from '../content/data';
import { type Attempt, type LearnerState, ERROR_TAG_IDS, applyAttempt, emptyLearner, indexContent, replayLog, skillKey } from '../engine';
import { acceptedOf, evaluateTyped, toAttempt, type ResolvedTask } from '../session';
import { memoryBackend, createRepos } from '../storage';
import { aggregate, buildReviewQueue, parseAiReport, REPORT_FORMAT } from '../stats';
import { REVIEW_BATCH, applyReport, buildAnswerReviewPrompt, buildFixRequest, buildRecordingReviewPrompt, buildVoicePracticePrompt, manualProvider } from '.';

const content = indexContent(pack);
const T0 = 1_800_000_000_000;

describe('AiProvider (manual)', () => {
  it('hands the prompt over and gives the steps; never replies by itself', async () => {
    const r = await manualProvider.submit({ task: 'answer-review', prompt: 'P', refs: ['a-1'] });
    expect(manualProvider.kind).toBe('manual');
    expect(r).toMatchObject({ status: 'handoff', provider: 'manual', prompt: 'P' });
    if (r.status === 'handoff') expect(r.steps.length).toBeGreaterThanOrEqual(3);
  });
});

describe('voice practice and recordings prompts', () => {
  const cs = [{ id: 'used-to', pattern: 'used to + V', meaningRu: 'раньше делал', pitfall: 'was used to run' }];
  it('lists the targets, the report schema and the fixed tag list; asks for no scores', () => {
    const p = buildVoicePracticePrompt({ topic: 'weak', constructions: cs });
    expect(p).toContain('- used-to: used to + V (раньше делал)');
    expect(p).toContain(`"format": "${REPORT_FORMAT}"`);
    expect(p).toContain('"source": "voice-practice"');
    for (const t of ERROR_TAG_IDS) expect(p).toContain(t);
    expect(p).not.toMatch(/percent(age)? score|out of 10|0-100/i);
    expect(buildVoicePracticePrompt({ topic: 'free', constructions: [] })).toContain('talk freely');
    expect(buildVoicePracticePrompt({ topic: 'due', constructions: cs })).toBe(buildVoicePracticePrompt({ topic: 'due', constructions: cs }));
  });
  it('a voice practice reply written to its schema is accepted and becomes ai-graded speak attempts', () => {
    const reply = `Спасибо за разговор!\n${JSON.stringify({ format: REPORT_FORMAT, v: 1, source: 'voice-practice', reviewer: 'ChatGPT', summary: 'Хорошо.', items: [{ constructionId: content.order[0], result: 1, errorTags: ['article', 'madeup'], note: 'Артикль.', quote: 'I have car' }], strengths: ['Темп'], nextFocus: ['Артикли'] })}`;
    const parsed = parseAiReport(reply, { knownConstructionIds: content.order });
    expect(parsed.ok).toBe(true);
    const res = applyReport(parsed.report!, { state: emptyLearner(), attempts: [], now: T0 });
    expect(res.added).toBe(1);
    expect(res.attempts[0]).toMatchObject({ mode: 'H', track: 'speak', graded: 'ai', result: 1, errorTags: ['article'] });
    expect(res.state.progress[content.order[0]!]).toBeDefined();
  });
  it('the recordings README asks for audio-analysis JSON', () => {
    const t = buildRecordingReviewPrompt({ recordings: [{ id: 'r1', file: 'audio/x.webm', mode: 'H', note: 'prompts/x.txt' }], constructions: cs });
    expect(t).toContain('audio/x.webm');
    expect(t).toContain('"source": "audio-analysis"');
  });
  it('the fix request carries the problems and the schema', () => {
    const t = buildFixRequest(['verdict must be one of correct, acceptable, incorrect.']);
    expect(t).toContain('verdict must be one of');
    expect(t).toContain('"attemptReviews"');
  });
});

// ---- the whole loop ----------------------------------------------------------------------------------------------------------------------------------

/** Typed B answers saved exactly as the trainer does (evaluateTyped + toAttempt + applyAttempt). */
function seed(): { attempts: Attempt[]; state: LearnerState; rows: { text: string; example: (typeof pack.examples)[number] }[] } {
  const ex = pack.examples.filter((e) => e.altEn.length >= 1).slice(0, 3);
  const typed = [ex[0]!.en, `wrong ${ex[1]!.en.split(' ').reverse().join(' ')}`, 'totally unrelated words here'];
  let state = emptyLearner();
  const attempts: Attempt[] = [];
  typed.forEach((text, i) => {
    const e = ex[i]!;
    const task = { id: `t${i}`, kind: 'new', section: 'production', constructionId: e.constructionIds[0]!, track: 'produce', mode: 'B', phase: 'check', stage: 5, difficulty: e.difficulty, estSeconds: 40, reason: '', exampleId: e.id } as const;
    const rt: ResolvedTask = { task, construction: content.byId.get(task.constructionId)!, example: e };
    const ev = evaluateTyped({ text, accepted: acceptedOf(e), hintsUsed: [], latencyMs: 3000, durationMs: 9000, fastMs: 20000, promptRu: e.ru, promptEn: e.en, ...(i > 0 ? { selfGrade: (i === 1 ? 1 : 3) as 1 | 3, errorTags: [] } : {}) });
    const a = toAttempt(rt, ev.outcome!, { sessionId: 's1', counter: i, ts: T0 + i * 60_000, attemptNo: 1 });
    attempts.push(a);
    state = applyAttempt(state, a).state;
  });
  return { attempts, state, rows: typed.map((text, i) => ({ text, example: ex[i]! })) };
}

describe('answer review loop: save -> prompt -> reply -> preview -> apply -> persist -> reload', () => {
  it('end to end through the repos (memory backend, same migrations as IndexedDB)', async () => {
    const repos = createRepos(memoryBackend());
    const { attempts, state } = seed();
    for (const a of attempts) await repos.attempts.add(a);
    await repos.learner.save(emptyLearner(), state);

    // 1. the queue is built from the stored log; the answers that did not match the template come first
    const log = await repos.attempts.all();
    const queue = buildReviewQueue(log);
    expect(queue).toHaveLength(3);
    expect(queue[0]!.autoVerdict).toBe('no-match');
    expect(queue.at(-1)!.autoVerdict).toBe('match');
    const batch = queue.slice(0, REVIEW_BATCH);
    const prompt = buildAnswerReviewPrompt(batch);
    for (const q of batch) { expect(prompt).toContain(q.id); expect(prompt).toContain(q.answerText); }
    expect(aggregate(log, { now: T0 + 1e6 }).indicators.verification).toMatchObject({ awaitingReview: 3, aiVerified: 0, unverifiedShare: 1 });

    // 2. the chatbot's reply (prose around a fenced JSON, one bad id, one bad tag): the "template match" was too generous for the first answer
    const [good, almost, bad] = log;
    const reply = `Конечно! Вот отчёт:\n\`\`\`json\n${JSON.stringify({
      format: REPORT_FORMAT, v: 1, source: 'answer-review', reviewer: 'ChatGPT', attemptReviews: [
        { id: good!.id, verdict: 'incorrect', correctedEn: 'Fixed sentence.', noteRu: 'Ошибка.', errorTags: ['tense', 'nonsense-tag'] },
        { id: almost!.id, verdict: 'correct' },
        { id: bad!.id, verdict: 'acceptable', correctedEn: 'A natural one.' },
        { id: 'a-9-ghost-9', verdict: 'correct' },
      ],
    })}\n\`\`\``;
    const parsed = parseAiReport(reply, { attempts: log, knownConstructionIds: content.order });
    expect(parsed.ok).toBe(true);
    expect(parsed.report!.attemptReviews).toHaveLength(3);
    expect(parsed.dropped).toContain('attemptReviews[3]');
    expect(parsed.preview).toMatchObject({ applicable: 3, passToFail: 1 });
    expect(parsed.preview!.failToPass).toBe(1);

    // 3. apply + persist exactly as the screen does
    const before = await repos.learner.load();
    const res = applyReport(parsed.report!, { state: before, attempts: log, now: T0 + 5e6 });
    expect(res).toMatchObject({ reviewed: 3, added: 0, skipped: 0, passToFail: 1, failToPass: 1 });
    expect(res.changed).toHaveLength(3);
    await repos.attempts.putMany(res.changed);
    await repos.learner.save(before, res.state);

    // 4. reload from storage: the verdicts are stored, the old grading is kept, the skill state moved with the log
    const after = await repos.attempts.all();
    const byId = new Map(after.map((a) => [a.id, a]));
    expect(byId.get(good!.id)).toMatchObject({ graded: 'ai', result: 0, errorTags: ['tense'], preReview: { result: good!.result, graded: 'auto' }, aiReview: { verdict: 'incorrect', correctedEn: 'Fixed sentence.', reviewer: 'ChatGPT', reviewedAt: T0 + 5e6 } });
    expect(byId.get(almost!.id)).toMatchObject({ graded: 'ai', result: 2, aiReview: { verdict: 'correct' } });
    expect(byId.get(bad!.id)).toMatchObject({ graded: 'ai', result: 2, aiReview: { verdict: 'acceptable' } });
    expect(after.map((a) => a.answerText)).toEqual(log.map((a) => a.answerText));
    expect(buildReviewQueue(after)).toEqual([]);
    const loaded = await repos.learner.load();
    expect(loaded).toEqual(res.state);
    expect(loaded.skills).not.toEqual(before.skills);
    const k = skillKey(good!.constructionId, 'produce');
    expect(loaded.skills[k]).toEqual(replayLog(after).skills[k]);
    expect(aggregate(after, { now: T0 + 1e6 }).indicators.verification).toMatchObject({ awaitingReview: 0, aiVerified: 3, unverifiedShare: 0, flippedToFail: 1, flippedToPass: 1 });

    // 5. importing the same report again is a second review of the same attempts, computed from preReview (nothing compounds)
    const again = applyReport(parsed.report!, { state: loaded, attempts: after, now: T0 + 9e6 });
    expect(again.attempts.map((a) => [a.result, a.preReview?.result])).toEqual(after.map((a) => [a.result, a.preReview?.result]));
  });

  it('a report with an unknown format or no JSON is rejected with a reason and changes nothing', () => {
    const { attempts } = seed();
    expect(parseAiReport('Извини, не могу', { attempts })).toMatchObject({ ok: false });
    const wrong = parseAiReport(JSON.stringify({ format: 'something-else', v: 1 }), { attempts });
    expect(wrong.ok).toBe(false);
    expect(wrong.errors[0]).toMatch(/format/);
    const noReviews = parseAiReport(JSON.stringify({ format: REPORT_FORMAT, v: 1, source: 'answer-review', attemptReviews: [{ id: 'nope-1', verdict: 'correct' }] }), { attempts });
    expect(noReviews.ok).toBe(false);
  });
});
