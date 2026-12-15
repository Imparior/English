// Stage 8 screenshots for the comparison with design/mockup/shots (412 x 915, scale 2, light + dark) -> e2e-shots/:
// train-f--review, train-h--recording, ai--export, ai--preview, ai--error.
import { expect, test } from '@playwright/test';
import { MIC_ARGS, putRows, typedLog, voiceSession } from './voice-helpers';

test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM, args: MIC_ARGS } });
test.setTimeout(240_000);

for (const scheme of ['light', 'dark'] as const) {
  test(`stage 8 screenshots ${scheme}`, async ({ browser }) => {
    const ctx = await browser.newContext({ viewport: { width: 412, height: 915 }, deviceScaleFactor: 2, colorScheme: scheme, permissions: ['microphone', 'clipboard-read', 'clipboard-write'] });
    const page = await ctx.newPage();
    const shot = (name: string) => page.screenshot({ path: `e2e-shots/${name}-${scheme}.png` });
    await page.goto('/');
    await page.locator('main.page').waitFor();
    const v = voiceSession(['H', 'F']);
    const { attempts, state } = typedLog();
    await putRows(page, { sessions: [v.session], attempts, progress: Object.values(state.progress), skills: Object.entries(state.skills).map(([key, s]) => ({ ...s, key })) });
    await page.reload();
    await page.locator('main.page').waitFor();
    await page.evaluate(() => { location.hash = '#/train-h'; });
    await expect(page.getByTestId('rec-btn')).toBeVisible();
    await page.waitForTimeout(700);
    await shot('train-h--ask');
    await page.getByTestId('rec-btn').click();
    await expect(page.locator('[data-rec=recording]')).toBeVisible();
    await page.waitForTimeout(2600);
    await shot('train-h--recording');
    await page.getByTestId('rec-stop').click();
    await expect(page.getByTestId('measures')).toBeVisible({ timeout: 30000 });
    await page.waitForTimeout(400);
    await shot('train-h--review');
    await page.locator('.grade button').nth(2).click();
    await page.getByTestId('next').click();
    await expect(page.getByTestId('prompt')).toHaveText(v.example.en);
    await page.waitForTimeout(500);
    await shot('train-f--ask');
    await page.getByTestId('rec-btn').click();
    await expect(page.locator('[data-rec=recording]')).toBeVisible();
    await page.waitForTimeout(3000);
    await page.getByTestId('rec-stop').click();
    await expect(page.getByTestId('measures')).toBeVisible({ timeout: 30000 });
    await expect(page.getByTestId('pitch-chart').locator('path.ln')).toHaveCount(1);
    await page.waitForTimeout(500);
    await shot('train-f--review');
    await page.locator('.grade button').nth(3).click();
    await page.getByTestId('next').click();
    await expect(page.locator('main.page')).toHaveAttribute('data-screen', 'summary');

    await page.evaluate(() => { location.hash = '#/ai'; });
    await expect(page.getByTestId('review-prompt')).toBeVisible();
    await page.waitForTimeout(700);
    await shot('ai--export');
    await page.getByRole('button', { name: 'Импорт отчёта' }).first().click();
    await page.getByTestId('ai-paste').fill('Не JSON');
    await page.getByTestId('ai-check').click();
    await expect(page.getByTestId('import-error')).toBeVisible();
    await page.waitForTimeout(300);
    await shot('ai--error');
    await page.getByRole('button', { name: 'Вставить другой ответ' }).click();
    const [a, b, c] = attempts;
    await page.getByTestId('ai-paste').fill(JSON.stringify({
      format: 'english-trainer-ai-report', v: 1, source: 'answer-review', reviewer: 'ChatGPT',
      attemptReviews: [{ id: a!.id, verdict: 'incorrect', correctedEn: 'A natural sentence.', noteRu: 'Не по смыслу.', errorTags: ['vocab'] }, { id: b!.id, verdict: 'correct' }, { id: c!.id, verdict: 'acceptable', correctedEn: 'More natural.' }, { id: 'a-1-ghost-0', verdict: 'correct' }],
    }));
    await page.getByTestId('ai-check').click();
    await expect(page.getByTestId('import-preview')).toBeVisible();
    await page.waitForTimeout(400);
    await shot('ai--preview');
    await ctx.close();
  });
}
