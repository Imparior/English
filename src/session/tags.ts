import { ERROR_TAGS } from '../engine';

/** The 7 quick tags of the self grade (Russian labels from the mockup); ids come from the engine's fixed tag list. */
export const SELF_TAGS: { tag: string; ru: string }[] = [
  { tag: 'article', ru: 'Артикль' }, { tag: 'tense', ru: 'Время' }, { tag: 'word-order', ru: 'Порядок слов' }, { tag: 'preposition', ru: 'Предлог' },
  { tag: 'verb-form', ru: 'Форма глагола' }, { tag: 'vocab', ru: 'Слово' }, { tag: 'spelling', ru: 'Опечатка' },
];

/** Russian label of any engine tag (sentence case). */
export function tagRu(tag: string): string {
  const own = SELF_TAGS.find((t) => t.tag === tag)?.ru;
  if (own) return own;
  const ru = ERROR_TAGS.find((t) => t.tag === tag)?.ru ?? tag;
  return ru.charAt(0).toUpperCase() + ru.slice(1);
}
