// Screenshots for the visual comparison with design/mockup/shots (Fold folded 412 x 915, device scale 2, light + dark) -> e2e-shots/.
import { expect, test } from '@playwright/test';
import { loadContent, runDiagnostic, solveTask } from './helpers';

const { index } = loadContent();
test.setTimeout(240_000);

for (const scheme of ['light', 'dark'] as const) {
  test(`screenshots ${scheme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, colorScheme: scheme, permissions: ['microphone'] });
    const page = await ctx.newPage();
    const shot = (name: string) => page.screenshot({ path: `e2e-shots/${name}-${scheme}.png` });
    await page.goto('/');
    await expect(page.getByText('Узнаем, с чего начать')).toBeVisible();
    await shot('home--first');
    await runDiagnostic(page, index);
    await expect(page.getByText('ПЛАН НА СЕГОДНЯ')).toBeVisible();
    await page.waitForTimeout(700);
    await shot('home--plan');

    const got = new Set<string>();
    let summaryShot = false;
    await page.getByTestId('start').click();
    for (let n = 0; n < 80; n++) {
      if (page.url().includes('#/summary')) {
        await expect(page.getByText('СЕССИЯ ЗАКОНЧЕНА')).toBeVisible();
        await page.waitForTimeout(700);
        if (!summaryShot) { await shot('summary--today'); summaryShot = true; }
        if (got.has('b') && got.has('e')) break;
        await page.getByRole('button', { name: 'Ещё 5 минут' }).click();
      }
      await page.locator('main.page[data-screen^="train"]').first().waitFor();
      const mode = (await page.locator('main.page').getAttribute('data-state')) as string;
      const task = await page.locator('main.page').getAttribute('data-task');
      if (mode === 'B' && !got.has('b')) {
        got.add('b');
        await page.waitForTimeout(700);
        await shot('train-b--ask');
        await page.getByTestId('answer').fill('I used to running every morning');
        await page.getByTestId('check').click();
        await expect(page.getByText('Не совпало с вариантами')).toBeVisible();
        await page.waitForTimeout(300);
        await shot('train-b--review');
        await page.getByRole('button', { name: /С ошибкой/ }).click();
        await page.getByTestId('next').click();
      } else if (mode === 'E' && !got.has('e')) {
        got.add('e');
        await page.waitForTimeout(700);
        await shot('train-e--ask');
        await solveTask(page, index);
      } else {
        await solveTask(page, index);
      }
      await page.waitForFunction((t) => { const m = document.querySelector('main.page'); return m?.getAttribute('data-screen') === 'summary' || m?.getAttribute('data-task') !== t; }, task);
    }
    expect([...got].sort()).toEqual(['b', 'e']);
    await ctx.close();
  });
}
