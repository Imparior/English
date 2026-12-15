// Ambiguous contractions in authored English (content lint, H3 of the 2026-12-15 audit). Pure, imports nothing.
// The checker (engine/check.ts) expands a one-reading contraction (n't, 're, 've, 'll, 'm, won't, let's ...) on both sides and an ambiguous
// 's / 'd / ain't on the INPUT side only. An accepted variant that keeps "It's been raining" must therefore come with a sibling variant
// that spells out the one right reading ("It has been raining"), or the learner who types the full form is rejected.
// engine/check.test.ts checks that this file and the checker agree on every authored variant.

const PRONOUN_S = new Set(['he', 'she', 'it', 'that', 'there', 'here', 'what', 'who', 'where', 'how', 'when', 'why', 'everyone', 'someone', 'nobody', 'everything', 'something', 'nothing', 'anyone', 'anybody', 'somebody', 'everybody']);
/** A noun + 's is a possessive unless one of these words follows ("My brother's good at ...", "The movie's about to start"). */
const NOUN_S_VERBAL = new Set(['good', 'great', 'bad', 'about', 'supposed', 'going', 'likely', 'unlikely', 'here', 'there', 'been', 'got', 'gone', 'not', 'a', 'an', 'ready', 'late', 'very', 'really', 'so', 'too', 'always', 'never']);
/** Progressive forms that make a noun + 's an "is" ("The soup's getting cold"); other -ing words are nouns ("tomorrow morning's meeting"). */
const ING_VERBS = new Set(['going', 'getting', 'coming', 'working', 'trying', 'starting', 'looking', 'running', 'being', 'doing', 'taking', 'making', 'having', 'waiting', 'raining', 'snowing']);
const SKIP = new Set(['not', 'just', 'already', 'never', 'always', 'really', 'still', 'also', 'even', 'only', 'ever', 'finally']);
const PERFECT_PARTICIPLES = new Set(['been', 'got', 'gotten', 'gone', 'had', 'done', 'seen', 'made', 'taken', 'become', 'left', 'known', 'told', 'said', 'finished', 'lost', 'forgotten', 'heard', 'found', 'come', 'given', 'eaten', 'broken', 'written']);
/** Words in -ed that follow 's as adjectives ("She's tired"), not as the participle of "has" ("She's worked here"). */
const ADJ_ED = new Set(['tired', 'bored', 'excited', 'interested', 'scared', 'worried', 'surprised', 'annoyed', 'confused', 'married', 'pleased', 'upset', 'used', 'supposed', 'concerned', 'embarrassed', 'exhausted', 'relaxed', 'amazed', 'disappointed', 'frightened', 'located', 'crowded', 'closed', 'open', 'packed', 'booked', 'canceled', 'delayed', 'allowed', 'required', 'needed', 'qualified', 'experienced', 'limited', 'determined', 'prepared', 'ready', 'inclined', 'obsessed', 'addicted', 'involved']);
const WHOLE = new Set(["won't", "can't", "shan't", "let's", "y'all", "i'm"]);

/** Lowercase tokens: curly quotes straight, punctuation and hyphens dropped, apostrophes inside words kept. */
export function tokensOf(text: string): string[] {
  return text.replace(/[‘’‛ʼ`]/g, "'").toLowerCase().replace(/[^a-z0-9' ]+/g, ' ').replace(/(^|\s)'+|'+(?=\s|$)/g, ' ').split(/\s+/).filter(Boolean);
}

/** A token with exactly one reading, expanded the way the checker does it. */
function certain(tok: string): string[] | null {
  if (tok === "won't") return ['will', 'not'];
  if (tok === "can't" || tok === 'cannot') return ['can', 'not'];
  if (tok === "shan't") return ['shall', 'not'];
  if (tok === "let's") return ['let', 'us'];
  if (tok === "i'm") return ['i', 'am'];
  if (tok === "y'all") return ['you', 'all'];
  if (tok === "ain't" || WHOLE.has(tok)) return null;
  if (tok.endsWith("n't") && tok.length > 3) return [tok.slice(0, -3), 'not'];
  for (const [suf, w] of [["'re", 'are'], ["'ve", 'have'], ["'ll", 'will'], ["'m", 'am']] as const) {
    if (tok.endsWith(suf) && tok.length > suf.length) return [tok.slice(0, -suf.length), w];
  }
  return null;
}

export interface Ambiguity {
  /** Index in `tokensOf(text)`. */
  at: number;
  token: string;
  /** Words the token stands for, with the one right reading first. */
  readings: string[][];
}

const nextWord = (toks: string[], i: number): string => {
  for (let k = i + 1; k < toks.length; k++) if (!SKIP.has(toks[k] as string)) return toks[k] as string;
  return '';
};

/** Every unresolved 's / 'd / ain't of a text, with its right reading first. A possessive noun + 's is not one. */
export function ambiguities(text: string): Ambiguity[] {
  const toks = tokensOf(text);
  const out: Ambiguity[] = [];
  toks.forEach((tok, at) => {
    if (tok === "ain't") { out.push({ at, token: tok, readings: [['is', 'not'], ['am', 'not'], ['are', 'not'], ['has', 'not'], ['have', 'not']] }); return; }
    if (certain(tok) || tok.length < 3) return;
    const next = nextWord(toks, at);
    if (tok.endsWith("'s")) {
      const base = tok.slice(0, -2);
      if (!PRONOUN_S.has(base) && !NOUN_S_VERBAL.has(next) && !ING_VERBS.has(next)) return;
      const has = PERFECT_PARTICIPLES.has(next) || (next.endsWith('ed') && next.length > 4 && !ADJ_ED.has(next));
      out.push({ at, token: tok, readings: has ? [[base, 'has'], [base, 'is']] : [[base, 'is'], [base, 'has']] });
    } else if (tok.endsWith("'d")) {
      const base = tok.slice(0, -2);
      const had = next === 'better' || PERFECT_PARTICIPLES.has(next);
      out.push({ at, token: tok, readings: had ? [[base, 'had'], [base, 'would']] : [[base, 'would'], [base, 'had']] });
    }
  });
  return out;
}

/** Tokens of a text with the one-reading contractions expanded and any ambiguous token expanded to the reading `pick` chooses (default: the right one). */
export function resolvedTokens(text: string, pick: (a: Ambiguity) => string[] = (a) => a.readings[0] as string[]): string[] {
  const toks = tokensOf(text);
  const amb = new Map(ambiguities(text).map((a) => [a.at, a]));
  const out: string[] = [];
  toks.forEach((t, i) => {
    const a = amb.get(i);
    if (a) out.push(...pick(a));
    else out.push(...(certain(t) ?? [t]));
  });
  return out;
}

/** The text as the checker keeps it on the accepted side: one-reading contractions expanded, ambiguous ones literal. */
export const literalTokens = (text: string): string[] => resolvedTokens(text, (a) => [a.token]);
