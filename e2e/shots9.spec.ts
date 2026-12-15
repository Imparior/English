// Stage 9 screenshots at 412 x 915 (Fold folded), light and dark -> e2e-shots/ (compare with design/mockup/shots/folded).
import { expect, test } from '@playwright/test';
import { C1, seedDb } from './seed';

test.setTimeout(120_000);

for (const scheme of ['light', 'dark'] as const) {
  test(`stage 9 screenshots ${scheme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, colorScheme: scheme, acceptDownloads: true });
    const page = await ctx.newPage();
    const shot = async (name: string) => { await page.waitForTimeout(700); await page.screenshot({ path: `e2e-shots/${name}-${scheme}.png` }); };
    let nav = 0;
    // a changed query string makes it a real navigation (a hash-only goto would not reload the page)
    const open = async (hash: string) => { await page.goto(`/?s=${++nav}#/${hash}`); await expect(page.locator('main.page')).toBeVisible(); };
    await page.goto('/#/stats');
    await expect(page.getByTestId('stats-empty')).toBeVisible();
    await shot('stats--empty');
    await seedDb(page);
    await open('stats');
    await expect(page.getByTestId('ind-passive')).toBeVisible();
    await shot('stats--week');
    await page.locator('main.page').evaluate((el) => el.scrollIntoView());
    await page.screenshot({ path: `e2e-shots/stats--week-full-${scheme}.png`, fullPage: true });
    await open('library');
    await expect(page.getByTestId('lib-row').first()).toBeVisible();
    await shot('library--list');
    await page.getByPlaceholder('Поиск: конструкция или перевод').fill('used');
    await shot('library--search');
    await open(`construction?id=${C1.id}`);
    await expect(page.getByTestId('explain')).toBeVisible();
    await shot('construction--detail');
    await page.screenshot({ path: `e2e-shots/construction--detail-full-${scheme}.png`, fullPage: true });
    await open('weak');
    await expect(page.getByTestId('train-weak')).toBeVisible();
    await shot('weak--list');
    await open('history');
    await expect(page.getByTestId('history-row').first()).toBeVisible();
    await shot('history--list');
    await open('backup');
    await shot('backup--idle');
    const [dl] = await Promise.all([page.waitForEvent('download'), page.getByTestId('export').click()]);
    const path = await dl.path();
    await page.getByTestId('import-file').setInputFiles(path!);
    await expect(page.getByTestId('imp-attempts')).toBeVisible();
    await shot('backup--preview');
    await open('settings');
    await shot('settings--main');
    await open('storage');
    await expect(page.getByTestId('usage-row').first()).toBeVisible();
    await shot('storage--normal');
    await ctx.close();
  });
}
