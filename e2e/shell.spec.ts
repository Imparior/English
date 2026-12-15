import { expect, test } from '@playwright/test';
import { dumpDb, loadContent, runDiagnostic, solveTask } from './helpers';

const { index } = loadContent();

test.setTimeout(150_000);

test('Back on a half-typed answer asks first; Stay keeps the text, Exit leaves', async ({ page }) => {
  await page.goto('/');
  await runDiagnostic(page, index);
  await page.getByRole('group', { name: 'Время на сегодня' }).getByRole('button', { name: '30', exact: true }).click();
  await page.getByTestId('start').click();
  await expect(page.locator('main.page[data-screen^="train"]')).toBeVisible();
  // play on until a task with a typed answer (B or D) shows
  for (let i = 0; i < 40; i++) {
    const mode = await page.locator('main.page').getAttribute('data-state');
    if (mode === 'B' || mode === 'D') break;
    const task = await page.locator('main.page').getAttribute('data-task');
    await solveTask(page, index);
    await page.waitForFunction((t) => document.querySelector('main.page')?.getAttribute('data-task') !== t, task);
  }
  const answer = page.getByTestId('answer');
  await expect(answer).toBeVisible();
  await answer.fill('half typed');
  await page.goBack();
  await expect(page.getByText('Выйти из сессии?')).toBeVisible();
  await page.getByRole('button', { name: 'Остаться' }).click();
  await expect(page.getByText('Выйти из сессии?')).toBeHidden();
  await expect(answer).toHaveValue('half typed');
  await page.goBack();
  await page.getByTestId('exit-confirm').click();
  await expect(page.locator('main.page[data-screen="home"]')).toBeVisible();
});

test('theme pick is stored in settings and survives a reload', async ({ page }) => {
  await page.goto('/#/settings');
  await page.getByRole('group', { name: 'Тема' }).getByText('Тёмная', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-pal', 'graphite');
  await expect.poll(async () => (await dumpDb(page, ['meta'])).meta.find((m: any) => m.key === 'settings')?.value?.theme).toBe('dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-pal', 'graphite');
  await page.getByRole('group', { name: 'Тема' }).getByText('Светлая', { exact: true }).click();
  await expect(page.locator('html')).toHaveAttribute('data-pal', 'light');
});

test('update banner shows in the design-check mode', async ({ page }) => {
  await page.goto('/?update=1#/home');
  await expect(page.getByText('Доступно обновление')).toBeVisible();
  await expect(page.getByText('Обновить')).toBeVisible();
});

test('voice trainings without a session go back to Home (no stub screen any more)', async ({ page }) => {
  await page.goto('/#/home');
  await page.evaluate(() => { location.hash = '#/train-g'; });
  await expect(page.locator('main.page[data-screen="home"]')).toBeVisible();
  await expect(page.getByText('Скоро')).toHaveCount(0);
});
