// Audit fixes (fixB): double tap on "Дальше" / "Проверить", a failed save with retry, "Не знаю" with typed text.
import { expect, test, type Page } from '@playwright/test';
import { dumpDb, loadContent } from './helpers';
import { putRows } from './voice-helpers';

test.setTimeout(120_000);
const { index } = loadContent();
const T0 = Date.now();

/** An active session with two B tasks of one construction. */
function bSession() {
  const cid = [...index.examplesOf.keys()].find((id) => (index.examplesOf.get(id)?.length ?? 0) >= 2)!;
  const [e1, e2] = index.examplesOf.get(cid)!;
  const task = (i: number, ex: typeof e1) => ({
    id: `fb:${i}`, kind: 'new', section: 'production', constructionId: cid, track: 'produce', mode: 'B', phase: 'check', stage: 5, difficulty: ex!.difficulty, estSeconds: 40, reason: 'e2e', exampleId: ex!.id,
  });
  const session = { id: 'sfb', plannedMinutes: 20, createdAt: T0, queue: [task(0, e1), task(1, e2)], cursor: 0, wrapupSeconds: 0, status: 'active', startedAt: T0, results: [], wrapupAdded: false, attemptCounter: 0 };
  return { session, e1: e1!, e2: e2! };
}

async function boot(page: Page) {
  await page.goto('/');
  await page.locator('main.page').waitFor();
  const v = bSession();
  await putRows(page, { sessions: [v.session] });
  await page.reload();
  await page.locator('main.page').waitFor();
  await page.evaluate(() => { location.hash = '#/train-b'; });
  await expect(page.locator('main.page[data-screen="train-b"]')).toBeVisible();
  return v;
}
const taskId = (page: Page) => page.locator('main.page').getAttribute('data-task') as Promise<string>;
const twice = (page: Page, testId: string) => page.evaluate((id) => { const b = document.querySelector<HTMLButtonElement>(`[data-testid=${id}]`)!; b.click(); b.click(); }, testId);

test('double tap on "Проверить" and on "Дальше" writes one attempt and moves one task', async ({ page }) => {
  const v = await boot(page);
  await page.getByTestId('answer').fill(v.e1.en);
  await twice(page, 'check');
  await expect(page.getByTestId('next')).toBeVisible();
  await expect.poll(async () => (await dumpDb(page)).attempts.length).toBe(1);
  await twice(page, 'next');
  await expect.poll(async () => taskId(page)).toBe('fb:1');
  await page.waitForTimeout(400);
  const db = await dumpDb(page);
  expect(db.attempts).toHaveLength(1);
  const s = db.sessions.find((x: any) => x.id === 'sfb');
  expect(s.results).toHaveLength(1);
  expect(s.cursor).toBe(1);
  // the next task works as well (the one-shot guards were reset for it)
  await page.getByTestId('answer').fill(v.e2.en);
  await page.getByTestId('check').click();
  await page.getByTestId('next').click();
  await expect(page.locator('main.page')).toHaveAttribute('data-screen', 'summary');
  expect((await dumpDb(page)).attempts).toHaveLength(2);
});

test('a failed save shows an error with a retry, the answer stays, nothing is lost', async ({ page }) => {
  const v = await boot(page);
  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.put;
    (window as any).__failPut = true;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: [unknown, IDBValidKey?]) {
      if ((window as any).__failPut && this.name === 'attempts') { (window as any).__failPut = false; throw new DOMException('disk full', 'QuotaExceededError'); }
      return orig.apply(this, a as never);
    };
  });
  await page.getByTestId('answer').fill(v.e1.en);
  await page.getByTestId('check').click();
  await expect(page.getByTestId('save-error')).toBeVisible();
  await expect(page.getByTestId('save-error')).toContainText('Не удалось сохранить');
  expect((await dumpDb(page)).attempts).toHaveLength(0);
  // "Дальше" does not leave the task while the attempt is unsaved: it retries the save first (the failure was one-off, so it works now)
  await page.getByTestId('next').click();
  await expect.poll(async () => taskId(page)).toBe('fb:1');
  const db = await dumpDb(page);
  expect(db.attempts).toHaveLength(1);
  expect(db.attempts[0]).toMatchObject({ answerText: v.e1.en, graded: 'auto', autoVerdict: 'match' });
  await expect(page.getByTestId('save-error')).toHaveCount(0);
});

test('the retry button saves, then the learner goes on', async ({ page }) => {
  const v = await boot(page);
  await page.evaluate(() => {
    const orig = IDBObjectStore.prototype.put;
    (window as any).__failPut = true;
    IDBObjectStore.prototype.put = function (this: IDBObjectStore, ...a: [unknown, IDBValidKey?]) {
      if ((window as any).__failPut && this.name === 'attempts') { (window as any).__failPut = false; throw new DOMException('disk full', 'QuotaExceededError'); }
      return orig.apply(this, a as never);
    };
  });
  await page.getByTestId('answer').fill(v.e1.en);
  await page.getByTestId('check').click();
  await page.getByTestId('save-retry').click();
  await expect(page.getByTestId('save-error')).toHaveCount(0);
  await expect.poll(async () => (await dumpDb(page)).attempts.length).toBe(1);
});

test('"Не знаю" with the right answer typed is saved as result 0, graded by himself, with the text verbatim', async ({ page }) => {
  const v = await boot(page);
  await page.getByTestId('answer').fill(v.e1.en);
  await page.getByRole('button', { name: 'Не знаю' }).click();
  await expect(page.getByText('Не знаю: ответ не засчитан')).toBeVisible();
  await expect(page.locator('.grade button')).toHaveCount(0);
  await page.getByTestId('next').click();
  await expect.poll(async () => taskId(page)).toBe('fb:1');
  const a: any = (await dumpDb(page)).attempts[0];
  expect(a).toMatchObject({ mode: 'B', result: 0, graded: 'self', selfGrade: 0, autoVerdict: 'no-match', answerText: v.e1.en });
  expect(a.acceptedSnapshot).toContain(v.e1.en);
});

test('self grade buttons: Почти is result 1 with its error tags, Верно is 2 (never 3)', async ({ page }) => {
  const v = await boot(page);
  await page.getByTestId('answer').fill('completely wrong');
  await page.getByTestId('check').click();
  await page.getByRole('button', { name: /Почти/ }).click();
  await page.getByRole('button', { name: 'Артикль' }).click();
  await page.getByTestId('next').click();
  await expect.poll(async () => taskId(page)).toBe('fb:1');
  await page.getByTestId('answer').fill('still wrong');
  await page.getByTestId('check').click();
  await page.getByRole('button', { name: /^Верно/ }).click();
  await page.getByTestId('next').click();
  await expect(page.locator('main.page')).toHaveAttribute('data-screen', 'summary');
  const as: any[] = (await dumpDb(page)).attempts.sort((x: any, y: any) => x.ts - y.ts);
  expect(as[0]).toMatchObject({ selfGrade: 2, result: 1, graded: 'self', errorTags: ['article'], answerText: 'completely wrong' });
  expect(as[1]).toMatchObject({ selfGrade: 3, result: 2, graded: 'self', errorTags: [] });
  void v;
});

test('capsule buttons are tappable 8 px above and below the visible capsule (L4)', async ({ page }) => {
  await page.goto('/#/stats');
  const btn = page.locator('[data-capsule=period] button').first();
  await expect(btn).toBeVisible();
  const box = (await btn.boundingBox())!;
  for (const dy of [-8, box.height + 8]) {
    const hit = await page.evaluate(([x, y]) => { const el = document.elementFromPoint(x!, y!); return !!el?.closest('[data-capsule=period] button'); }, [box.x + box.width / 2, box.y + dy]);
    expect(hit, `point ${dy}px from the top of the button`).toBe(true);
  }
});

test('a tab whose database was closed by a newer version asks for a reload (L3)', async ({ page }) => {
  await page.goto('/#/home');
  await page.locator('main.page').waitFor();
  await expect(page.getByTestId('db-stale')).toHaveCount(0);
  await page.evaluate(() => window.dispatchEvent(new Event('et-db-stale')));
  await expect(page.getByTestId('db-stale')).toContainText('Перезагрузи страницу');
});

test('one update banner, honest text (L2)', async ({ page }) => {
  await page.goto('/?update=1#/home');
  await expect(page.getByText('Доступно обновление')).toHaveCount(1);
  await expect(page.getByText('Новая версия')).toHaveCount(0);
});
