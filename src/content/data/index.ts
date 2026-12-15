// The authored 30-day pack: one JSON file per unit (unit-01.json .. unit-12.json), merged here.
import type { ContentPack } from '../types';

const files = import.meta.glob<ContentPack>('./unit-*.json', { eager: true, import: 'default' });

export function loadPack(): ContentPack {
  const pack: ContentPack = { constructions: [], examples: [], transforms: [], questions: [], topics: [] };
  for (const key of Object.keys(files).sort()) {
    const f = files[key]!;
    pack.constructions.push(...f.constructions);
    pack.examples.push(...f.examples);
    pack.transforms.push(...f.transforms);
    pack.questions.push(...f.questions);
    pack.topics.push(...f.topics);
  }
  return pack;
}
export const pack: ContentPack = loadPack();
