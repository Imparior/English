// Stage 9: stats, weak spots, history, library, construction detail, backup export + import, settings, storage.
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { dumpDb, loadContent } from './helpers';
import { C1, C3, WRONG_ANSWER, seedAttempts, seedDb } from './seed';

test.setTimeout(120_000);
const { index } = loadContent();

async function seeded(page: Page, hash: string) {
  await page.goto('/');
  await expect(page.getByText('Узнаем, с чего начать').or(page.getByText('ПЛАН НА СЕГОДНЯ'))).toBeVisible();
  await seedDb(page);
  await page.goto(`/#/${hash}`);
  await page.reload();
}
const main = (page: Page) => page.locator('main.page');

test('stats: indicators are counts from the log, period switch, unverified hint, ladder, weak, history', async ({ page }) => {
  await seeded(page, 'stats');
  await expect(main(page)).toHaveAttribute('data-state', 'week');
  const a = seedAttempts();
  const checks = (f: (x: (typeof a)[number]) => boolean) => a.filter((x) => (x.phase === 'check' || x.phase === 'delayed') && f(x));
  const passive = checks((x) => x.track === 'read' || x.track === 'listen');
  const produce = checks((x) => x.track === 'produce');
  const text = (xs: typeof a) => `${xs.filter((x) => x.result >= 2).length} из ${xs.length}`;
  // the 7-day window covers all seeded days (5 days ago .. today)
  await expect(page.getByTestId('ind-passive')).toContainText(text(passive));
  await expect(page.getByTestId('ind-produce')).toContainText(text(produce));
  await expect(page.getByTestId('ind-speak')).toContainText('—');
  await expect(page.getByTestId('ind-speed')).toContainText('2,5 с');
  await expect(page.getByTestId('ind-retention')).toContainText('—');
  expect(await page.locator('[data-testid^="ind-"]').allTextContents()).not.toContain('%');
  // every answer here was graded by template or self
  await expect(page.getByTestId('unverified')).toContainText(new RegExp(`${a.length} ответ\\S* ещё не проверено AI \\(из ${a.length} за период\\)`));
  await expect(page.getByTestId('bar-chart')).toBeVisible();
  await expect(page.getByText('СЛАБЫЕ МЕСТА · 2')).toBeVisible();
  await expect(page.getByText(/ИСТОРИЯ · 6 СЕССИЙ/)).toBeVisible();
  await page.locator('[data-capsule=period]').getByRole('button', { name: 'Всё время' }).click();
  await expect(page.locator('[data-capsule=period] [aria-pressed=true]')).toHaveText('Всё время');
  await expect(page.getByTestId('ind-passive')).toContainText(text(passive));
});

test('stats: empty state with no data', async ({ page }) => {
  await page.goto('/#/stats');
  await expect(main(page)).toHaveAttribute('data-state', 'empty');
  await expect(page.getByTestId('stats-empty')).toContainText('Пока мало данных');
  await expect(page.getByTestId('bar-chart')).toBeVisible();
});

test('weak spots and history lead to the construction and the session summary', async ({ page }) => {
  await seeded(page, 'weak');
  await expect(page.getByText(/2 ошибки · время/)).toBeVisible();
  await expect(page.getByText(C3.pattern).first()).toBeVisible();
  await page.getByText(C3.pattern).first().click();
  await expect(page).toHaveURL(new RegExp(`#/construction\\?id=${C3.id}`));
  await page.goBack();
  await page.getByTestId('train-weak').click();
  await expect(page.locator('main.page[data-screen^="train"]')).toBeVisible();

  await page.goto('/#/history');
  await page.reload();
  await expect(page.getByTestId('history-row')).toHaveCount(6);
  await page.getByTestId('history-row').first().click();
  await expect(page).toHaveURL(/#\/summary\?id=seed-0/);
  await expect(main(page)).toHaveAttribute('data-state', 'past');
  await page.goBack();
  await expect(page.getByTestId('history-row').first()).toBeVisible();
});

test('library on a phone: search, filters, row -> construction detail with exact answers', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 915 });
  await seeded(page, 'library');
  await expect(page.getByTestId('lib-row').first()).toBeVisible();
  const total = await page.getByTestId('lib-row').count();
  expect(total).toBe(index.constructions.length);
  await page.getByPlaceholder('Поиск: конструкция или перевод').fill('zzzzqq');
  await expect(page.getByTestId('lib-empty')).toContainText('Ничего не найдено');
  await page.getByPlaceholder('Поиск: конструкция или перевод').fill(C1.pattern.split(' ')[0]!);
  await expect(page.getByTestId('lib-row').filter({ hasText: C1.pattern }).first()).toBeVisible();
  await page.getByPlaceholder('Поиск: конструкция или перевод').fill('');
  await page.locator('[data-capsule=lib]').getByRole('button', { name: 'Новые' }).click();
  await expect(page.getByTestId('lib-row').filter({ hasText: C1.pattern })).toHaveCount(0);
  await page.locator('[data-capsule=lib]').getByRole('button', { name: 'Все' }).click();

  await page.getByTestId('lib-row').filter({ hasText: C1.pattern }).first().click();
  await expect(page).toHaveURL(new RegExp(`#/construction\\?id=${C1.id}`));
  await expect(page.getByTestId('meaning')).toHaveText(C1.meaningRu);
  await expect(page.getByTestId('explain')).toHaveText(C1.explainRu);
  if (C1.ruPitfall) await expect(page.getByTestId('pitfall')).toHaveText(C1.ruPitfall);
  await expect(page.getByTestId('stage')).toContainText('ступень');
  await expect(page.getByTestId('skill')).toHaveCount(4);
  expect(await page.getByTestId('example').count()).toBeGreaterThan(0);
  // the learner's exact answer, newest first: the wrong one is yesterday's
  const answers = await page.getByTestId('recent-answer').allTextContents();
  expect(answers).toContain(WRONG_ANSWER);
  await expect(page.getByTestId('recent-attempt').filter({ hasText: 'С ошибкой' })).toHaveCount(1);
  await page.goBack();
  await expect(page.getByTestId('lib-row').first()).toBeVisible();
});

test('library on a wide screen: list | detail, a row is always picked and a click only swaps the detail', async ({ page }) => {
  await page.setViewportSize({ width: 1400, height: 900 });
  await seeded(page, 'library');
  await expect(page.getByTestId('explain')).toBeVisible();
  const url = page.url();
  const first = await page.getByTestId('meaning').textContent();
  await page.getByTestId('lib-row').nth(2).click();
  expect(page.url()).toBe(url);
  await expect(page.getByTestId('meaning')).not.toHaveText(first ?? '');
  await expect(page.locator('.r[aria-current=true]')).toHaveCount(1);
});

test('backup: export, import into a clean browser (merge), exact answers survive; replace asks for confirmation', async ({ page, browser }) => {
  await seeded(page, 'backup');
  await expect(page.getByTestId('last-backup')).toContainText('Копий ещё не было');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export').click()]);
  expect(dl.suggestedFilename()).toMatch(/^english-backup-\d{4}-\d{2}-\d{2}\.json$/);
  const path = await dl.path();
  const file = JSON.parse(readFileSync(path!, 'utf8'));
  expect(file.app).toBe('english-trainer');
  expect(file.stores.attempts).toHaveLength(seedAttempts().length);
  expect(file.stores.attempts.find((x: any) => x.answerText === WRONG_ANSWER)).toBeTruthy();
  expect(JSON.stringify(file)).not.toContain('blob');
  await expect(page.getByTestId('last-backup')).toContainText('Последняя копия');

  // a second, empty browser profile
  const ctx = await browser.newContext({ viewport: { width: 412, height: 915 } });
  const p2 = await ctx.newPage();
  await p2.goto('/#/backup');
  await expect(p2.getByTestId('export')).toBeVisible();
  await p2.getByTestId('import-file').setInputFiles({ name: 'bad.json', mimeType: 'application/json', buffer: Buffer.from('{not json') });
  await expect(p2.getByTestId('import-error')).toContainText('не JSON');
  await p2.getByTestId('import-file').setInputFiles({ name: 'other.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":1}') });
  await expect(p2.getByTestId('import-error')).toContainText('не резервная копия');
  await p2.getByTestId('import-file').setInputFiles(path!);
  await expect(main(p2)).toHaveAttribute('data-state', 'preview');
  await expect(p2.getByTestId('imp-attempts')).toContainText(`${file.stores.attempts.length}`);
  await expect(p2.getByTestId('imp-attempts')).toContainText(`новых ${file.stores.attempts.length}`);
  await p2.getByTestId('do-import').click(); // merge
  await expect(main(p2)).toHaveAttribute('data-state', 'done');
  await expect(p2.getByTestId('import-done')).toContainText('Импортировано');
  const db = await dumpDb(p2);
  expect(db.attempts).toHaveLength(file.stores.attempts.length);
  expect(db.attempts.find((x: any) => x.answerText === WRONG_ANSWER)?.answerText).toBe(WRONG_ANSWER);
  expect(db.progress.length).toBe(file.stores.progress.length);
  // the app sees it after the reload: stats from the imported log
  await p2.goto('/#/stats');
  await p2.reload();
  await expect(p2.getByTestId('ind-passive')).toContainText('из');

  // merging again adds nothing; replace needs a confirmation and Back cancels it
  await p2.goto('/#/backup');
  await p2.getByTestId('import-file').setInputFiles(path!);
  await expect(p2.getByTestId('imp-attempts')).toContainText('новых 0');
  await p2.getByRole('group', { name: 'Как импортировать' }).getByRole('button', { name: 'Заменить всё' }).click();
  await p2.getByTestId('do-import').click();
  await expect(p2.getByRole('dialog', { name: 'Заменить все данные?' })).toBeVisible();
  await p2.goBack();
  await expect(p2.getByRole('dialog')).toHaveCount(0);
  expect((await dumpDb(p2)).attempts).toHaveLength(file.stores.attempts.length);
  await p2.getByTestId('do-import').click();
  await p2.getByTestId('confirm-replace').click();
  await expect(main(p2)).toHaveAttribute('data-state', 'done');
  await expect(p2.getByTestId('import-done')).toContainText('заменены');
  expect((await dumpDb(p2)).attempts).toHaveLength(file.stores.attempts.length);
  await ctx.close();
});

test('settings are saved to the store and apply; storage and backup rows are real', async ({ page }) => {
  await page.goto('/#/settings');
  await expect(main(page)).toHaveAttribute('data-state', 'main');
  await page.getByRole('group', { name: 'Тема' }).getByRole('button', { name: 'Тёмная' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-pal', 'graphite');
  await page.getByRole('group', { name: 'Скорость' }).getByRole('button', { name: '0,75' }).click();
  await page.getByRole('group', { name: 'Время по умолчанию' }).getByRole('button', { name: '30' }).click();
  // the neural voice does not exist yet: no option that does nothing (audit L7)
  await expect(page.getByRole('button', { name: 'Нейронный' })).toHaveCount(0);
  await expect(page.getByTestId('voice-note')).toContainText('скоро');
  await page.getByText('Меньше анимации').click();
  await page.getByText('Показывать текст при аудировании').click();
  await expect.poll(async () => (await dumpDb(page, ['meta'])).meta.find((m: any) => m.key === 'settings')?.value).toMatchObject({
    theme: 'dark', ttsRate: 0.75, defaultMinutes: 30, ttsVoice: 'system', reduceMotion: true, showListeningText: true,
  });
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-pal', 'graphite');
  await expect(page.getByRole('group', { name: 'Время по умолчанию' }).getByRole('button', { name: '30' })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByText('Копий ещё не было')).toBeVisible();
  await page.getByText('Хранилище').first().click();
  await expect(page).toHaveURL(/#\/storage/);
  await expect(page.getByTestId('usage-row')).toHaveCount(2);
  await expect(page.getByTestId('persist')).toBeVisible();
});

