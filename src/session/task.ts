// Task view data: what a planned `Task` needs from the content, and the pure helpers of each trainer.
import type { Construction, Example, Question, SpeechTopic, TransformSet } from '../content';
import { type ContentIndex, type Mode, type Task, mulberry32 } from '../engine';

/** Modes the app can play: all eight (voice F, G, H since stage 8). */
export const PLAYABLE_MODES: readonly Mode[] = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
/** What this device can do. A device with no English voice cannot play the listening task E (M10). */
export interface DeviceCaps { listening: boolean }
export const isPlayable = (m: Mode, caps?: DeviceCaps) => PLAYABLE_MODES.includes(m) && !(m === 'E' && caps?.listening === false);

export interface ResolvedTask {
  task: Task;
  construction: Construction;
  example?: Example;
  transform?: TransformSet;
  /** G quick answer. */
  question?: Question;
  /** H free speech. */
  topic?: SpeechTopic;
}

export function resolveTask(content: ContentIndex, task: Task): ResolvedTask | null {
  const construction = content.byId.get(task.constructionId);
  if (!construction) return null;
  const example = task.exampleId ? content.examples.get(task.exampleId) : undefined;
  const transform = task.mode === 'D' && task.itemId ? content.transformsOf.get(task.constructionId)?.find((t) => t.id === task.itemId) : undefined;
  const question = task.mode === 'G' && task.itemId ? content.questionsOf.get(task.constructionId)?.find((q) => q.id === task.itemId) : undefined;
  const topic = task.mode === 'H' && task.itemId ? content.topicsOf.get(task.constructionId)?.find((t) => t.id === task.itemId) : undefined;
  if ((task.mode === 'D' && !transform) || (task.mode === 'G' && !question) || (task.mode === 'H' && !topic) || (!['D', 'G', 'H'].includes(task.mode) && !example)) return null;
  return { task, construction, ...(example ? { example } : {}), ...(transform ? { transform } : {}), ...(question ? { question } : {}), ...(topic ? { topic } : {}) };
}

/** Variants the typed answer is compared to: the main sentence first, then the alternatives. */
export const acceptedOf = (e: Example): string[] => [e.en, ...e.altEn];

/** "Fast" = auto-checked answers quicker than this get result 3 instead of 2. */
export const FAST_MS: Record<Mode, number> = { A: 6000, B: 20000, C: 15000, D: 25000, E: 8000, F: 20000, G: 10000, H: 60000 };

export const hashSeed = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
};

const stripEdge = (w: string) => w.replace(/^[^\p{L}\p{N}']+|[^\p{L}\p{N}']+$/gu, '');

export interface Tile { id: number; word: string }

/** Word tiles for mode C: the words of the sentence + up to 2 distractors from its alternatives, in a seeded order that is never the right one. */
export function buildTiles(example: Example, seed: string): Tile[] {
  const right = example.en.split(/\s+/).map(stripEdge).filter(Boolean);
  const have = new Set(right.map((w) => w.toLowerCase()));
  const extra: string[] = [];
  for (const alt of example.altEn) {
    for (const w of alt.split(/\s+/).map(stripEdge).filter(Boolean)) {
      if (!have.has(w.toLowerCase()) && !extra.some((x) => x.toLowerCase() === w.toLowerCase())) extra.push(w);
    }
  }
  const words = [...right, ...extra.slice(0, 2)];
  const rnd = mulberry32(hashSeed(seed));
  const idx = words.map((_, i) => i);
  for (let i = idx.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [idx[i], idx[j]] = [idx[j] as number, idx[i] as number]; }
  if (idx.length > 1 && idx.every((v, i) => v === i)) idx.push(idx.shift() as number);
  return idx.map((i) => ({ id: i, word: words[i] as string }));
}

/** The sentence a learner built from tiles (placed ids in order). */
export const tilesText = (tiles: Tile[], placed: number[]) => placed.map((id) => tiles.find((t) => t.id === id)?.word ?? '').join(' ');

/** Three Russian meanings for a read / listen probe: the right one + 2 others from different constructions (same unit first), seeded order. */
export function meaningOptions(content: ContentIndex, example: Example, seed: string): { text: string; correct: boolean }[] {
  const unit = content.byId.get(example.constructionIds[0] ?? '')?.unit;
  const pool = [...content.examples.values()]
    .filter((e) => e.id !== example.id && e.ru !== example.ru && !e.constructionIds.some((c) => example.constructionIds.includes(c)))
    .sort((a, b) => {
      const ua = content.byId.get(a.constructionIds[0] ?? '')?.unit === unit ? 0 : 1;
      const ub = content.byId.get(b.constructionIds[0] ?? '')?.unit === unit ? 0 : 1;
      return ua - ub || (a.id < b.id ? -1 : 1);
    });
  const rnd = mulberry32(hashSeed(seed));
  const near = pool.slice(0, 12);
  const picks: string[] = [];
  while (picks.length < 2 && near.length) {
    const e = near.splice(Math.floor(rnd() * near.length), 1)[0] as Example;
    if (!picks.includes(e.ru)) picks.push(e.ru);
  }
  const all = [{ text: example.ru, correct: true }, ...picks.map((text) => ({ text, correct: false }))];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [all[i], all[j]] = [all[j] as (typeof all)[number], all[i] as (typeof all)[number]]; }
  return all;
}
