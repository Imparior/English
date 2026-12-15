import { expect, test } from '@playwright/test';
import { dumpDb, loadContent, playSession, runDiagnostic } from './helpers';

const { index } = loadContent();
test.setTimeout(180_000);

test('first run -> diagnostic -> 10 minute session -> B wrong and right -> summary -> reload -> full answers in the log', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByText('Узнаем, с чего начать')).toBeVisible();
  await runDiagnostic(page, index);
  // home: the plan, no longer the first-run card
  await expect(page.getByText('ПЛАН НА СЕГОДНЯ')).toBeVisible();
  const diag = (await dumpDb(page, ['meta'])).meta.find((m: any) => m.key === 'diagnostic').value;
  expect(diag.skipped).toBe(false);
  expect(Object.keys(diag.startLevels).length).toBeGreaterThan(0);
  expect(diag.answers.length).toBeGreaterThan(10);
  expect(diag.answers.find((a: any) => a.probeId.endsWith('produce')).answerText).toBeTruthy();

  await page.getByRole('group', { name: 'Время на сегодня' }).getByRole('button', { name: '10', exact: true }).click();
  await page.getByTestId('start').click();
  // the plan is random and voice tasks (stage 8) take part of it: restart until the queue has a B task
  for (let tries = 0; tries < 8; tries++) {
    const active = (await dumpDb(page, ['sessions'])).sessions.filter((x: any) => x.status === 'active').sort((a: any, b: any) => b.startedAt - a.startedAt)[0];
    if (active.queue.some((t: any) => t.mode === 'B')) break;
    await page.goto('/#/home');
    await page.getByTestId('start').click();
    await page.waitForTimeout(50);
  }

  // play: the first B task wrongly (self grade), the next ones rightly
  let wrongDone = false;
  const log = await playSession(page, index, async (mode) => {
    if (mode === 'B' && !wrongDone) { wrongDone = true; return { wrongB: true }; }
  });
  await expect(page.getByText('СЕССИЯ ЗАКОНЧЕНА')).toBeVisible();
  const bs = log.filter((l) => l.mode === 'B');
  expect(bs.length, 'the session had B tasks').toBeGreaterThanOrEqual(1);
  await page.getByTestId('finish').click();

  await page.reload();
  await expect(page.getByText('ПОСЛЕДНЯЯ СЕССИЯ')).toBeVisible();
  const db = await dumpDb(page);
  // the typed diagnostic answers are in the log too (phase 'diagnostic', M9); the session's own attempts are the rest
  const diagAttempts: any[] = db.attempts.filter((a: any) => a.phase === 'diagnostic');
  expect(diagAttempts.length).toBeGreaterThan(0);
  for (const d of diagAttempts) { expect(d).toMatchObject({ mode: 'B', sessionId: 'diagnostic', graded: 'auto' }); expect(d.answerText).toBeTruthy(); }
  expect(diag.answers.filter((a: any) => a.attemptId).length).toBe(diagAttempts.length);
  const attempts: any[] = db.attempts.filter((a: any) => a.phase !== 'diagnostic');
  expect(attempts.length).toBe(log.length);
  for (const a of attempts) {
    expect(a.id).toMatch(/^a-\d+-/);
    expect(a.promptRu || a.promptEn, 'prompt snapshot').toBeTruthy();
    expect(Array.isArray(a.hintsUsed)).toBe(true);
  }
  const wrong: any = attempts.find((a) => a.mode === 'B' && a.autoVerdict === 'no-match');
  expect(wrong.answerText).toBe('I am used for run in morning');
  expect(wrong.promptRu).toBe(bs[0]!.prompt);
  expect(wrong.acceptedSnapshot.length).toBeGreaterThanOrEqual(2);
  expect(wrong.selfGrade).toBe(1);
  expect(wrong.graded).toBe('self');
  expect(wrong.errorTags).toContain('verb-form');
  const rights = attempts.filter((a) => a.mode === 'B' && a.autoVerdict === 'match');
  for (const r of rights) { expect(r.answerText).toBe(r.acceptedSnapshot[0]); expect(r.graded).toBe('auto'); expect(r.promptEn).toBeTruthy(); }
  const session = db.sessions.find((x: any) => x.status === 'done');
  expect(session.status).toBe('done');
  expect(session.results.length).toBe(log.length);
  expect(db.progress.length).toBeGreaterThan(0);
});

test('resume after a reload in the middle of a session', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Начать без неё' }).click();
  await page.getByRole('group', { name: 'Время на сегодня' }).getByRole('button', { name: '10', exact: true }).click();
  await page.getByTestId('start').click();
  await expect(page.locator('main.page[data-screen^="train"]')).toBeVisible();
  await page.getByTestId('understood').click();
  await page.getByRole('button', { name: 'Дальше' }).click();
  await expect.poll(async () => (await dumpDb(page)).sessions[0]?.cursor).toBe(1);
  await page.reload();
  await expect(page.locator('main.page[data-screen^="train"]')).toBeVisible();
  await page.goBack();
  await expect(page.getByText('СЕССИЯ НЕ ЗАКОНЧЕНА')).toBeVisible();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await expect(page.locator('main.page[data-screen^="train"]')).toBeVisible();
});
