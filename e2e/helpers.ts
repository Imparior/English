// Shared e2e helpers: content lookup, IndexedDB dump, the diagnostic and task solvers (the tests know the right answers from the content files).
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page } from '@playwright/test';
import { indexContent, type ContentIndex } from '../src/engine';
import type { ContentPack, Example } from '../src/content/types';
import { makePlan } from '../src/session/diag';

export function loadContent(): { pack: ContentPack; index: ContentIndex } {
  const dir = join(fileURLToPath(new URL('.', import.meta.url)), '../src/content/data');
  const pack: ContentPack = { constructions: [], examples: [], transforms: [], questions: [], topics: [] };
  for (const f of readdirSync(dir).filter((x) => /^unit-\d+\.json$/.test(x)).sort()) {
    const p = JSON.parse(readFileSync(join(dir, f), 'utf8')) as ContentPack;
    pack.constructions.push(...p.constructions); pack.examples.push(...p.examples); pack.transforms.push(...p.transforms); pack.questions.push(...p.questions); pack.topics.push(...p.topics);
  }
  return { pack, index: indexContent(pack) };
}

export interface Dump { attempts: any[]; sessions: any[]; progress: any[]; skills: any[]; meta: any[]; seen: any[]; recordings: any[] }
export async function dumpDb(page: Page, stores = ['attempts', 'sessions', 'progress', 'skills', 'meta']): Promise<Dump> {
  return page.evaluate(async (names) => {
    const db = await new Promise<IDBDatabase>((res, rej) => { const r = indexedDB.open('english-trainer'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    const out: Record<string, unknown[]> = { attempts: [], sessions: [], progress: [], skills: [], meta: [], seen: [], recordings: [] };
    for (const n of names) out[n] = await new Promise<unknown[]>((res, rej) => { const r = db.transaction(n).objectStore(n).getAll(); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
    db.close();
    return out;
  }, stores) as unknown as Promise<Dump>;
}

const norm = (s: string) => s.trim();

/** Diagnostic, every probe answered right (the plan is rebuilt from the seed the app saved). */
export async function runDiagnostic(page: Page, index: ContentIndex, opts: { voice?: boolean } = {}) {
  await page.getByRole('button', { name: 'Пройти диагностику' }).click();
  await page.getByTestId('diag-start').click();
  let seed: number | null = null;
  for (let guard = 0; guard < 60; guard++) {
    // a fresh probe has its "Дальше" disabled; the voice step has its own button
    await page.locator('[data-testid=diag-next][disabled], [data-testid=diag-voice-next]').first().waitFor();
    if (await page.getByTestId('diag-voice-next').count()) break;
    const state = await page.locator('main.page').getAttribute('data-state');
    const prompt = norm((await page.getByTestId('prompt').textContent({ timeout: 1000 }).catch(() => '')) ?? '');
    if (seed === null) {
      const d = (await dumpDb(page, ['meta'])).meta.find((m: any) => m.key === 'diagnostic');
      if (d) seed = d.value.seed;
    }
    if (state === 'read') {
      const ex = [...index.examples.values()].find((e) => e.en === prompt) as Example;
      await optionWith(page, ex.ru).click();
      await page.getByTestId('diag-next').click();
    } else if (state === 'produce') {
      const ex = [...index.examples.values()].find((e) => e.ru === prompt) as Example;
      await page.getByTestId('answer').fill(ex.en);
      await page.getByTestId('diag-next').click();
    } else {
      // listen: the text is hidden, so use the plan rebuilt from the seed. Before the first answer the seed is unknown: pick by elimination below.
      const ex = await listenExample(page, index, seed);
      await optionWith(page, ex.ru).click();
      await page.getByTestId('diag-next').click();
    }
  }
  // the voice part: 3 samples, skipped here (the button of each step is `diag-voice-next`)
  for (let k = 0; k < 3; k++) {
    if (opts.voice) {
      await page.getByTestId('rec-btn').click();
      await page.waitForTimeout(2200);
      await page.getByTestId('rec-stop').click();
      await page.getByTestId('measures').waitFor({ timeout: 30000 });
    }
    await page.getByTestId('diag-voice-next').click();
  }
  await page.getByTestId('diag-finish').click();
}

const optionWith = (page: Page, ru: string) => page.locator('[data-testid^="opt-"]', { hasText: ru }).first();

async function listenExample(page: Page, index: ContentIndex, seed: number | null): Promise<Example> {
  if (seed === null) {
    seed = (await dumpDb(page, ['meta'])).meta.find((m: any) => m.key === 'diagnostic')?.value.seed ?? null;
  }
  if (seed === null) throw new Error('diagnostic seed is not saved yet');
  const plan = makePlan(index, seed);
  const answered = new Set(((await dumpDb(page, ['meta'])).meta.find((m: any) => m.key === 'diagnostic')?.value.answers ?? []).map((a: any) => a.probeId));
  const opts = await page.locator('[data-testid^="opt-"]').allTextContents();
  const probe = plan.probes.filter((p) => p.track === 'listen' && !answered.has(p.id)).find((p) => opts.includes((index.examples.get(p.exampleId) as Example).ru));
  if (!probe) throw new Error(`no listen probe for options ${JSON.stringify(opts)}`);
  return index.examples.get(probe.exampleId) as Example;
}

export interface SolveLog { mode: string; prompt: string; typed?: string; kind?: 'wrong' | 'right' }

/** Play the task on screen. `wrongB` = answer the next B task wrongly (then self grade 2nd button "С ошибкой"). Returns what was done. */
export async function solveTask(page: Page, index: ContentIndex, opts: { wrongB?: boolean } = {}): Promise<SolveLog> {
  const mode = (await page.locator('main.page').getAttribute('data-state')) as string;
  const next = page.getByTestId('next');
  if (mode === 'A') {
    await page.getByTestId('understood').click();
    await page.getByRole('button', { name: 'Дальше' }).click();
    return { mode, prompt: '' };
  }
  if (mode === 'E') {
    await page.getByTestId('reveal').click();
    await page.getByTestId('done').click();
    await next.click();
    return { mode, prompt: '' };
  }
  if (mode === 'B') {
    const prompt = norm((await page.getByTestId('prompt').textContent()) ?? '');
    const ex = [...index.examples.values()].find((e) => e.ru === prompt) as Example;
    const typed = opts.wrongB ? 'I am used for run in morning' : ex.en;
    await page.getByTestId('answer').fill(typed);
    await page.getByTestId('check').click();
    if (opts.wrongB) {
      await page.getByRole('button', { name: /С ошибкой/ }).click();
      await page.getByRole('button', { name: 'Форма глагола' }).click();
    }
    await next.click();
    return { mode, prompt, typed, kind: opts.wrongB ? 'wrong' : 'right' };
  }
  if (mode === 'C') {
    const prompt = norm((await page.getByTestId('prompt').textContent()) ?? '');
    const ex = [...index.examples.values()].find((e) => e.ru === prompt) as Example;
    for (const w of ex.en.split(/\s+/).map((x) => x.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '')).filter(Boolean)) {
      await page.locator('[data-testid=tiles] .tile:not(.used)', { hasText: new RegExp(`^${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`) }).first().click();
    }
    await page.getByTestId('check').click();
    await next.click();
    return { mode, prompt };
  }
  if (mode === 'D') {
    const base = norm((await page.getByTestId('prompt').textContent()) ?? '');
    const set = index.constructions.flatMap((c) => index.transformsOf.get(c.id) ?? []).find((t) => t.base === base);
    if (!set) throw new Error(`no transform set for ${base}`);
    for (let i = 0; i < set.steps.length; i++) {
      await page.getByTestId('answer').fill(set.steps[i]!.answers[0]!);
      await page.getByTestId('check').click();
      await next.click();
    }
    return { mode, prompt: base };
  }
  // voice tasks (stage 8): F and H are recorded with the fake microphone, G is typed; each is graded "Верно" with the 4th button
  if (mode === 'F' || mode === 'H') {
    await page.getByTestId('rec-btn').click();
    await page.waitForTimeout(1500);
    await page.getByTestId('rec-stop').click();
    await page.getByTestId('measures').waitFor({ timeout: 30000 });
    await page.locator('.grade button').nth(3).click();
    await next.click();
    return { mode, prompt: '' };
  }
  if (mode === 'G') {
    await page.getByTestId('type-answer').click();
    await page.getByTestId('answer').fill('I used to play soccer with my friends.');
    await page.getByTestId('check').click();
    await page.locator('.grade button').nth(3).click();
    await next.click();
    return { mode, prompt: '' };
  }
  throw new Error(`unknown mode ${mode}`);
}

/** Play tasks until the summary shows. Returns the log. */
export async function playSession(page: Page, index: ContentIndex, hook?: (mode: string, log: SolveLog[]) => Promise<{ wrongB?: boolean } | void>): Promise<SolveLog[]> {
  const log: SolveLog[] = [];
  for (let guard = 0; guard < 60; guard++) {
    if (page.url().includes('#/summary')) break;
    await page.locator('main.page[data-screen^="train"], main.page[data-screen="summary"]').first().waitFor();
    if (page.url().includes('#/summary')) break;
    const mode = (await page.locator('main.page').getAttribute('data-state')) as string;
    const o = (await hook?.(mode, log)) ?? {};
    const task = await page.locator('main.page').getAttribute('data-task');
    log.push(await solveTask(page, index, o));
    // the next task (or the summary) is on screen once the saved session moved on
    await page.waitForFunction((t) => { const m = document.querySelector('main.page'); return m?.getAttribute('data-screen') === 'summary' || m?.getAttribute('data-task') !== t; }, task);
  }
  return log;
}
