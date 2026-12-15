// Read-only lookup built once from a ContentPack. Engine reads content only through this.
import type { Construction, ContentPack, Example, Question, SpeechTopic, TransformSet } from '../content/types';

export interface ContentIndex {
  constructions: Construction[];
  /** Construction ids in teaching order: by unit, then authoring order. */
  order: string[];
  orderOf: Map<string, number>;
  byId: Map<string, Construction>;
  examples: Map<string, Example>;
  examplesOf: Map<string, Example[]>;
  transformsOf: Map<string, TransformSet[]>;
  questionsOf: Map<string, Question[]>;
  topicsOf: Map<string, SpeechTopic[]>;
}

function push<T>(m: Map<string, T[]>, k: string, v: T) {
  const l = m.get(k);
  if (l) l.push(v);
  else m.set(k, [v]);
}

export function indexContent(pack: ContentPack): ContentIndex {
  const constructions = pack.constructions
    .map((c, i) => ({ c, i }))
    .sort((a, b) => a.c.unit - b.c.unit || a.i - b.i)
    .map((x) => x.c);
  const order = constructions.map((c) => c.id);
  const examplesOf = new Map<string, Example[]>();
  const transformsOf = new Map<string, TransformSet[]>();
  const questionsOf = new Map<string, Question[]>();
  const topicsOf = new Map<string, SpeechTopic[]>();
  for (const e of pack.examples) for (const id of new Set(e.constructionIds)) push(examplesOf, id, e);
  for (const t of pack.transforms) for (const id of new Set(t.constructionIds)) push(transformsOf, id, t);
  for (const q of pack.questions) for (const id of new Set(q.targets)) push(questionsOf, id, q);
  for (const s of pack.topics) for (const id of new Set(s.targets)) push(topicsOf, id, s);
  return {
    constructions, order, orderOf: new Map(order.map((id, i) => [id, i])), byId: new Map(constructions.map((c) => [c.id, c])),
    examples: new Map(pack.examples.map((e) => [e.id, e])), examplesOf, transformsOf, questionsOf, topicsOf,
  };
}
