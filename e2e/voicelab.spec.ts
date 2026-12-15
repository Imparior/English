import { expect, test } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

// Fake microphone fed from a synthetic "voice": 160 Hz harmonic tone, 4 syllables/s, with silences. Looped by Chromium.
function voiceWav(): string {
  const sr = 48000;
  const parts: [number, boolean][] = [[0.5, false], [1.5, true], [0.6, false], [1.0, true], [0.4, false]];
  const n = Math.round(parts.reduce((s, [d]) => s + d, 0) * sr);
  const pcm = new Int16Array(n);
  let i = 0, phase = 0;
  for (const [dur, on] of parts) {
    const len = Math.round(dur * sr);
    for (let k = 0; k < len; k++, i++) {
      if (!on) continue;
      const t = k / sr;
      phase += (2 * Math.PI * 160) / sr;
      let s = 0;
      for (let h = 1; h <= 8; h++) s += Math.sin(h * phase) / h;
      const env = (0.5 - 0.5 * Math.cos(2 * Math.PI * 4 * t)) * Math.min(1, k / 480, (len - k) / 480);
      pcm[i] = Math.round(0.25 * env * s * 32767 / 2.7);
    }
  }
  const buf = Buffer.alloc(44 + n * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + n * 2, 4); buf.write('WAVE', 8); buf.write('fmt ', 12);
  buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22); buf.writeUInt32LE(sr, 24);
  buf.writeUInt32LE(sr * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34); buf.write('data', 36); buf.writeUInt32LE(n * 2, 40);
  Buffer.from(pcm.buffer).copy(buf, 44);
  const path = join(tmpdir(), 'english-e2e-voice.wav');
  writeFileSync(path, buf);
  return path;
}

test.use({
  launchOptions: {
    executablePath: process.env.PW_CHROMIUM,
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${voiceWav()}`],
  },
});

const num = (s: string | null) => Number((s ?? '').replace(/\s/g, '').replace(',', '.').match(/-?[\d.]+/)?.[0]);

test('record, open voice lab, see measurements', async ({ page }) => {
  await page.goto('/');
  await page.getByText('Голосовая лаборатория').click();
  await page.getByRole('button', { name: 'Записать', exact: true }).click();
  await page.waitForTimeout(4500);
  await page.getByRole('button', { name: 'Стоп' }).click();
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 20000 });
  await expect(page.getByTestId('plot')).toBeVisible();
  // Quality values are always measured.
  await expect(page.getByTestId('m-quality.rms')).toContainText('дБFS');
  // The synthetic voice is found, its pitch is measured near 160 Hz and syllables are counted.
  await expect(page.getByTestId('m-speech.latency')).toContainText('мс');
  const f0 = num(await page.getByTestId('m-pitch.median').locator('b').textContent());
  expect(f0).toBeGreaterThan(150);
  expect(f0).toBeLessThan(170);
  expect(num(await page.getByTestId('m-rate.syllableCount').locator('b').textContent())).toBeGreaterThan(3);
  // No reference chosen -> listed under "not measured" with a reason.
  await expect(page.getByTestId('not-measured')).toContainText('эталон не выбран');
  // Save it, then re-analyse it from storage against itself as reference.
  await page.getByRole('button', { name: 'Сохранить запись' }).click();
  await page.getByRole('button', { name: 'Записать заново' }).click();
  await page.waitForTimeout(3000);
  await page.getByRole('button', { name: 'Стоп' }).click();
  await expect(page.getByTestId('results')).toBeVisible({ timeout: 20000 });
  const saved = await page.getByTestId('pick').locator('option').nth(2).getAttribute('value');
  await page.getByTestId('ref-pick').selectOption(saved!);
  await page.getByRole('button', { name: 'Анализировать' }).click();
  await expect(page.getByTestId('m-comparison.durationRatio')).toContainText('×', { timeout: 20000 });
});
