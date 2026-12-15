// Authored content types (contract: docs/ARCHITECTURE.md "Data model", authoring guide: docs/CONTENT.md).
// This file imports nothing. Engine and stats import these types only.

export const TOPICS = ['daily', 'work', 'usLife', 'hobby', 'opinion'] as const;
export type Topic = (typeof TOPICS)[number];

/** Target share of examples per topic (sums to 1): daily 40, work 25, usLife 15, hobby 10, opinion 10. */
export const TOPIC_MIX: Record<Topic, number> = { daily: 0.4, work: 0.25, usLife: 0.15, hobby: 0.1, opinion: 0.1 };

export const UNIT_MIN = 1;
export const UNIT_MAX = 12;
export type Difficulty = 1 | 2 | 3 | 4 | 5;

export interface Construction {
  id: string;
  /** Pattern with slots, e.g. "be going to + V". */
  pattern: string;
  meaningRu: string;
  explainRu: string;
  /** Typical mistake of a Russian speaker with this construction. */
  ruPitfall: string;
  /** Ids of constructions this one is often confused with (must exist). */
  confusedWith: string[];
  unit: number;
  /** Ids that should be learned before this one (must exist, acyclic, unit <= own unit). */
  prereq: string[];
  tags: string[];
}

/** One meaning block of a sentence (tap target in comprehension mode A). */
export interface Block {
  en: string;
  ru: string;
}

export interface Example {
  id: string;
  constructionIds: string[];
  /** Main American English sentence. */
  en: string;
  ru: string;
  /** Other accepted English variants for reverse translation (at least one). */
  altEn: string[];
  /** The sentence cut into meaning blocks; joined `en` of blocks must equal `en` (ignoring case/punctuation). */
  blocks: Block[];
  topic: Topic;
  difficulty: Difficulty;
  /** Pre-rendered audio file name, optional (stage 6 of the plan fills it). */
  audio?: string;
}

export interface TransformStep {
  instructionRu: string;
  /** Accepted answers, at least one. */
  answers: string[];
  explainRu: string;
}

/** Mode D: a base sentence changed step by step (question, negative, past, ...). */
export interface TransformSet {
  id: string;
  constructionIds: string[];
  base: string;
  steps: TransformStep[];
}

/** Mode G: quick spoken answer. */
export interface Question {
  id: string;
  en: string;
  sampleAnswers: string[];
  /** Construction ids the answer should use. */
  targets: string[];
}

/** Mode H: free speech prompt. */
export interface SpeechTopic {
  id: string;
  ru: string;
  targets: string[];
}

export interface ContentPack {
  constructions: Construction[];
  examples: Example[];
  transforms: TransformSet[];
  questions: Question[];
  topics: SpeechTopic[];
}

export const emptyPack = (): ContentPack => ({ constructions: [], examples: [], transforms: [], questions: [], topics: [] });
