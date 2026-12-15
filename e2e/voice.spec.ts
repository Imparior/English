// Stage 8 e2e: voice trainings H, F, G with a fake microphone (saved attempt + recording + analysis), the recordings pack, and the ai screen answer-review loop.
import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { unzip } from '../src/voice/zip';
import { dumpDb, loadContent, runDiagnostic } from './helpers';
import { MIC_ARGS, putRows, typedLog, voiceSession } from './voice-helpers';

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM, args: MIC_ARGS }, permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
test.setTimeout(240_000);

const recordings = (page: Page) => page.evaluate(async () => {
  const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('english-trainer'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  const rows = await new Promise<any[]>((res, rej) => { const r = db.transaction('recordings').objectStore('recordings').getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  db.close();
  return rows.map(({ blob, ...m }) => ({ ...m, blobSize: (blob as Blob).size })).sort((a, b) => a.ts - b.ts);
});

async function boot(page: Page, modes: ('F' | 'G' | 'H')[]) {
  await page.goto('/');
  await page.locator('main.page').waitFor();
  const v = voiceSession(modes);
  await putRows(page, { sessions: [v.session] });
  await page.reload();
  await page.locator('main.page').waitFor();
  await page.evaluate((m) => { location.hash = `#/train-${m}`; }, modes[0]!.toLowerCase());
  await expect(page.locator('main.page[data-screen^="train"]')).toBeVisible();
  return v;
}
async function recordFor(page: Page, ms: number) {
  await page.getByTestId('rec-btn').click();
  await expect(page.locator('[data-rec=recording]')).toBeVisible();
  await page.waitForTimeout(ms);
  await page.getByTestId('rec-stop').click();
  await expect(page.getByTestId('measures')).toBeVisible({ timeout: 30000 });
}
const grade = (page: Page, i: number) => page.locator('.grade button').nth(i).click();
const nextTask = async (page: Page, task: string) => {
  await page.getByTestId('next').click();
  await page.waitForFunction((t) => { const m = document.querySelector('main.page'); return m?.getAttribute('data-screen') === 'summary' || m?.getAttribute('data-task') !== t; }, task);
};
const taskId = (page: Page) => page.locator('main.page').getAttribute('data-task') as Promise<string>;

test('H, F, F, G voice, G typed: every attempt is saved with its recording and analysis; recordings pack; own take is the only comparison', async ({ page }) => {
  const v = await boot(page, ['H', 'F', 'F', 'G', 'G']);

  // ---- H: topic in Russian, record with a pause, review, targets, grade, queued for AI
  await expect(page.getByTestId('prompt')).toHaveText(v.topic.ru);
  await page.getByTestId('rec-btn').click();
  await expect(page.locator('[data-rec=recording]')).toBeVisible();
  await page.waitForTimeout(1500);
  await page.getByTestId('rec-pause').click();
  await expect(page.locator('[data-rec=paused]')).toBeVisible();
  const t1 = await page.getByTestId('rec-time').textContent();
  await page.waitForTimeout(1200);
  expect(await page.getByTestId('rec-time').textContent(), 'the timer does not count a pause').toBe(t1);
  await page.getByTestId('rec-resume').click();
  await page.waitForTimeout(2500);
  await page.getByTestId('rec-stop').click();
  await expect(page.getByTestId('measures')).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId('measures')).toContainText('сл/с');
  await expect(page.getByTestId('not-measured')).toContainText('Звуки');
  await expect(page.getByTestId('next')).toBeDisabled();
  await page.getByTestId(`target-${v.cid}`).click();
  await grade(page, 2);
  await nextTask(page, await taskId(page));
  let db = await dumpDb(page);
  expect(db.attempts).toHaveLength(1);
  const h: any = db.attempts[0];
  let recs = await recordings(page);
  expect(h).toMatchObject({ mode: 'H', track: 'speak', graded: 'self', selfGrade: 2, result: 1, promptRu: v.topic.ru, itemId: v.topic.id, constructionId: v.cid });
  expect(h.id).toMatch(/^a-\d+-se2e-0$/);
  expect(h.recordingId).toBe(recs[0].id);
  expect(recs[0]).toMatchObject({ mode: 'H', queued: true, promptRu: v.topic.ru, constructionIds: [v.cid], taskId: 'e2e:0', sessionId: 'se2e', used: [v.cid] });
  expect(recs[0].blobSize).toBeGreaterThan(1000);
  expect(recs[0].analysis.pitchMedianHz).toBeGreaterThan(150);
  expect(recs[0].analysis.pitchMedianHz).toBeLessThan(170);
  expect(recs[0].analysis.syllableCount).toBeGreaterThan(3);
  expect(recs[0].analysis.latencyMs).toBeGreaterThanOrEqual(0);

  // ---- F: system voice, no reference contour, learner contour only; the 2nd take of the same phrase is compared with the 1st
  await expect(page.getByTestId('prompt')).toHaveText(v.example.en);
  await recordFor(page, 3000);
  await expect(page.getByTestId('pitch-chart').locator('path.ln')).toHaveCount(1);
  await expect(page.getByTestId('pitch-chart').locator('path.ref')).toHaveCount(0);
  await expect(page.getByText('Эталон — системный голос, сравнения нет')).toBeVisible();
  await expect(page.getByTestId('not-measured')).toContainText('Сравнение с эталоном');
  await expect(page.getByTestId('next')).toHaveText('Оцени запись');
  await grade(page, 3);
  await nextTask(page, await taskId(page));
  await expect(page.getByTestId('prompt')).toHaveText(v.example.en);
  await recordFor(page, 3000);
  await expect(page.getByTestId('pitch-chart').locator('path.ref')).toHaveCount(1);
  await expect(page.getByTestId('measures')).toContainText('к прошлой записи');
  await expect(page.getByText('Пунктир — твоя прошлая запись')).toBeVisible();
  await grade(page, 1);
  await nextTask(page, await taskId(page));
  db = await dumpDb(page);
  recs = await recordings(page);
  const fs = db.attempts.filter((a: any) => a.mode === 'F');
  expect(fs).toHaveLength(2);
  expect(fs[0]).toMatchObject({ exampleId: v.example.id, promptEn: v.example.en, selfGrade: 3, result: 2, graded: 'self' });
  expect(fs[0].recordingId).toBe(recs[1].id);
  expect(recs[2].analysis.comparison).toMatchObject({ to: 'own-take', recordingId: recs[1].id });
  expect(recs[1]).toMatchObject({ mode: 'F', referenceText: v.example.en });
  expect(recs[1].analysis.comparison).toBeUndefined();

  // ---- G by voice: the question is spoken, the recording starts by itself, latency comes from the analyzer
  await expect(page.getByTestId('prompt')).toHaveText(v.question.en);
  await page.getByRole('button', { name: 'Слушать вопрос' }).click();
  await expect(page.locator('[data-rec=recording]')).toBeVisible({ timeout: 20000 });
  await page.waitForTimeout(3000);
  await page.getByTestId('rec-stop').click();
  await expect(page.getByTestId('measures')).toBeVisible({ timeout: 30000 });
  await expect(page.getByTestId('measures')).toContainText('до первого слова');
  await expect(page.getByTestId('variants')).toContainText(v.question.sampleAnswers[0]!);
  await grade(page, 1);
  await page.getByRole('button', { name: 'Артикль' }).click();
  await page.getByTestId(`target-${v.question.targets[0]}`).click();
  await nextTask(page, await taskId(page));
  db = await dumpDb(page);
  recs = await recordings(page);
  const gv: any = db.attempts.find((a: any) => a.mode === 'G');
  expect(gv).toMatchObject({ promptEn: v.question.en, itemId: v.question.id, selfGrade: 1, result: 1, errorTags: ['article'], graded: 'self' });
  expect(gv.recordingId).toBe(recs[3].id);
  expect(gv.answerText).toBeUndefined();
  expect(gv.latencyMs).toBe(recs[3].analysis.latencyMs);
  expect(recs[3]).toMatchObject({ mode: 'G', used: [v.question.targets[0]] });

  // ---- G typed: answerText is saved, no recording
  await page.getByTestId('type-answer').click();
  await page.getByTestId('answer').fill('I used to play soccer with my friends.');
  await page.getByTestId('check').click();
  await expect(page.getByText('Ответ записан текстом')).toBeVisible();
  await grade(page, 3);
  await nextTask(page, await taskId(page));
  await expect(page.locator('main.page')).toHaveAttribute('data-screen', 'summary');
  db = await dumpDb(page);
  const gt: any = db.attempts.find((a: any) => a.mode === 'G' && a.answerText);
  expect(gt).toMatchObject({ answerText: 'I used to play soccer with my friends.', selfGrade: 3, result: 2, acceptedSnapshot: v.question.sampleAnswers.slice(0, 20) });
  expect(gt.recordingId).toBeUndefined();
  expect(db.attempts).toHaveLength(5);
  expect(db.sessions[0].status).toBe('done');
  expect(db.progress.length).toBeGreaterThan(0);

  // ---- recordings pack from the ai screen: queued (H) first, then all
  await page.goto('/#/ai');
  await expect(page.getByTestId('rec-row')).toHaveCount(4);
  const dl = async () => {
    const [d] = await Promise.all([page.waitForEvent('download'), page.getByTestId('download-pack').click()]);
    expect(d.suggestedFilename()).toMatch(/^english-recordings-\d{4}-\d\d-\d\d\.zip$/);
    return unzip(readFileSync((await d.path())!));
  };
  let files = await dl();
  expect(files.map((f) => f.name.split('/')[0])).toEqual(['audio', 'prompts', 'metadata.json', 'README.txt']);
  expect(files[0]!.data.length).toBe(recs[0].blobSize);
  expect(new TextDecoder().decode(files[1]!.data)).toContain(v.topic.ru);
  expect(new TextDecoder().decode(files.at(-1)!.data)).toContain('"source": "audio-analysis"');
  await page.getByRole('button', { name: 'Все', exact: true }).click();
  files = await dl();
  expect(files.filter((f) => f.name.startsWith('audio/'))).toHaveLength(4);
  const meta = JSON.parse(new TextDecoder().decode(files.find((f) => f.name === 'metadata.json')!.data));
  expect(meta.recordings.map((r: any) => r.mode).sort()).toEqual(['F', 'F', 'G', 'H']);
  expect(meta.recordings.find((r: any) => r.mode === 'F' && r.analysis.comparison).analysis.comparison.to).toBe('own-take');
});

test('a denied microphone offers retry and typing for G; skip moves on without an attempt', async ({ page }) => {
  // the browser has a fake device: emulate a refused permission by overriding getUserMedia
  await page.addInitScript(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('denied', 'NotAllowedError')); });
  await boot(page, ['H', 'G']);
  await page.getByTestId('rec-btn').click();
  await expect(page.locator('[data-rec=denied]')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Повторить' })).toBeVisible();
  await page.getByTestId('skip').click();
  await page.waitForFunction(() => document.querySelector('main.page')?.getAttribute('data-state') === 'G');
  const db = await dumpDb(page);
  expect(db.attempts).toHaveLength(0);
  expect(db.sessions[0].results[0]).toMatchObject({ taskId: 'e2e:0', skipped: true });
});

test('ai screen: answer review loop (copy prompt, paste a hand-written report, preview, apply), error state, verdicts stored, skills re-derived', async ({ page }) => {
  await page.goto('/');
  await page.locator('main.page').waitFor();
  const { attempts, state } = typedLog();
  await putRows(page, {
    attempts, progress: Object.values(state.progress),
    skills: Object.entries(state.skills).map(([key, s]) => ({ ...s, key })),
  });
  await page.goto('/#/ai');
  await page.reload();
  await expect(page.locator('main.page')).toHaveAttribute('data-state', 'export');
  await expect(page.getByTestId('review-count')).toContainText('3 ответа');

  // the prompt lists every saved answer with its id; copy puts exactly it on the clipboard
  const prompt = (await page.getByTestId('review-prompt').textContent())!;
  for (const a of attempts) { expect(prompt).toContain(a.id!); expect(prompt).toContain(a.answerText!); }
  expect(prompt).toContain('"source": "answer-review"');
  await page.getByTestId('copy-review').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(prompt);
  await expect(page.getByTestId('practice-prompt')).toContainText('American English speaking partner');

  const before = await dumpDb(page);
  const beforeSkills = JSON.stringify(before.skills.sort((a: any, b: any) => (a.key < b.key ? -1 : 1)));
  const [first, second, third] = attempts;

  // error state: not JSON, then a wrong format; a fix request can be copied
  await page.getByRole('button', { name: 'Импорт отчёта' }).first().click();
  await expect(page.locator('main.page')).toHaveAttribute('data-state', 'import');
  await expect(page.getByTestId('ai-check')).toBeDisabled();
  await page.getByTestId('ai-paste').fill('Извини, я не могу проверить эти ответы.');
  await page.getByTestId('ai-check').click();
  await expect(page.getByTestId('import-error')).toContainText('JSON не найден');
  await expect(page.locator('main.page')).toHaveAttribute('data-state', 'error');
  await page.getByTestId('copy-fix').click();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('СТРОГО один JSON');
  await page.getByRole('button', { name: 'Вставить другой ответ' }).click();

  // a valid hand-written reply (prose + fenced JSON, one unknown id, one tag outside the list)
  const report = {
    format: 'english-trainer-ai-report', v: 1, source: 'answer-review', reviewer: 'ChatGPT', attemptReviews: [
      { id: first!.id, verdict: 'incorrect', correctedEn: 'A better sentence.', noteRu: 'Не по смыслу.', errorTags: ['tense', 'not-a-tag'] },
      { id: second!.id, verdict: 'correct' },
      { id: third!.id, verdict: 'acceptable', correctedEn: 'More natural.', errorTags: ['vocab'] },
      { id: 'a-1-ghost-0', verdict: 'correct' },
    ],
  };
  await page.getByTestId('ai-paste').fill(`Вот результат проверки:\n\`\`\`json\n${JSON.stringify(report, null, 2)}\n\`\`\`\nНадеюсь, поможет!`);
  await page.getByTestId('ai-check').click();
  await expect(page.locator('main.page')).toHaveAttribute('data-state', 'preview');
  await expect(page.getByTestId('import-preview')).toContainText('3');
  await expect(page.getByTestId('import-warnings')).toContainText('пропущена');
  await expect(page.getByTestId('review-row')).toHaveCount(3);
  await expect(page.getByTestId('review-row').first()).toContainText('A better sentence.');
  // nothing is written until the learner confirms
  expect((await dumpDb(page)).attempts.filter((a: any) => a.aiReview)).toHaveLength(0);
  await page.getByTestId('import-apply').click();
  await expect(page.getByTestId('import-done')).toBeVisible();

  const after = await dumpDb(page);
  const by = (id: string | undefined) => after.attempts.find((a: any) => a.id === id);
  expect(by(first!.id)).toMatchObject({ graded: 'ai', result: 0, errorTags: ['tense'], aiReview: { verdict: 'incorrect', correctedEn: 'A better sentence.', reviewer: 'ChatGPT' }, preReview: { result: first!.result, graded: 'auto' }, answerText: first!.answerText });
  expect(by(second!.id)).toMatchObject({ graded: 'ai', result: 2, aiReview: { verdict: 'correct' }, preReview: { result: 1, graded: 'self' } });
  expect(by(third!.id)).toMatchObject({ graded: 'ai', result: 2, aiReview: { verdict: 'acceptable' } });
  const afterSkills = JSON.stringify(after.skills.sort((a: any, b: any) => (a.key < b.key ? -1 : 1)));
  expect(afterSkills, 'skill state re-derived from the reviewed log').not.toBe(beforeSkills);

  // the screen mirrors it: the queue is empty, verification tiles moved
  await page.getByRole('button', { name: 'Готово' }).click();
  await page.getByRole('button', { name: 'Промпт' }).first().click();
  await expect(page.getByTestId('review-empty')).toBeVisible();
  // survives a reload (it is in IndexedDB, not only in memory)
  await page.reload();
  await expect(page.getByTestId('review-empty')).toBeVisible();
});

test('diagnostic voice part: three samples are recorded, analysed and saved (mode D), saved with the diagnostic', async ({ page }) => {
  await page.goto('/');
  await runDiagnostic(page, loadContent().index, { voice: true });
  await expect(page.getByText('ПЛАН НА СЕГОДНЯ')).toBeVisible();
  const recs = await recordings(page);
  expect(recs).toHaveLength(3);
  expect(recs.map((r) => r.taskId)).toEqual(['diag-voice-read', 'diag-voice-answer', 'diag-voice-story']);
  expect(recs.every((r) => r.mode === 'D' && r.analysis?.pitchMedianHz > 100)).toBe(true);
  expect(recs[0].referenceText).toBe('We ended up ordering pizza because the kitchen was closed.');
  const d = (await dumpDb(page, ['meta'])).meta.find((m: any) => m.key === 'diagnostic').value;
  expect(d.recordingIds).toEqual(recs.map((r) => r.id));
  expect(d.partial).toBeUndefined();
});
