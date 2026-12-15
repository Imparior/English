import { expect, test } from '@playwright/test';

test('record, save, persists after reload, delete', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Запись голоса').click();
  await page.getByRole('button', { name: 'Запись', exact: true }).click();
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: 'Пауза' }).click();
  await page.getByRole('button', { name: 'Продолжить' }).click();
  await page.waitForTimeout(500);
  await page.getByRole('button', { name: 'Стоп' }).click();
  await expect(page.getByTestId('take')).toBeVisible();
  await page.getByRole('button', { name: 'Сохранить' }).click();
  await expect(page.getByTestId('saved')).toHaveCount(1);
  await page.reload();
  await page.getByText('Запись голоса').click();
  await expect(page.getByTestId('saved')).toHaveCount(1);
  await page.getByRole('button', { name: 'Удалить' }).click();
  await expect(page.getByTestId('saved')).toHaveCount(0);
});

test('back is one step', async ({ page }) => {
  await page.goto('/');
  await page.locator('.top').getByRole('button', { name: 'Настройки' }).click();
  await page.locator('.page').getByText('Хранилище', { exact: true }).click();
  await expect(page.getByText('Защита от очистки браузером')).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Версия')).toBeVisible();
  await page.goBack();
  await expect(page.getByText('Узнаем, с чего начать')).toBeVisible();
});
