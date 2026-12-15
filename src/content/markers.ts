// Per-construction markers (H4 of the 2026-12-15 audit): every accepted English variant of an example must show the construction it trains.
// A variant that skips it ("People speak English here" for the passive, "need to" for have to) is right English but not the target, and an
// auto-match on it would count as a clean pass on the ladder. Each entry is a list of regexes that ALL must match the variant after
// the contractions are spelled out ("I'd rather" -> "i would rather", "can't" -> "can not"), lowercase, no punctuation.
// Reviewed by hand against the whole authored pack; the lint (`alt-bypass`) keeps new variants honest.

const V3 = "(?:\\w+ed|\\w+en|been|done|gone|made|had|got|lost|sent|left|told|known|seen|come|become|met|read|paid|heard|found|kept|brought|built|bought|caught|held|hurt|let|put|run|said|sold|spent|taught|thought|understood|won|begun|drunk|flown|swum|sung|shown|stuck|struck|slept|shot|led|lent|meant|set|shut|sat|stood|dug|fed|fled|hung|laid|spun|woken|written|cut|hit|quit|split|spread|cost|stolen|torn|worn|sworn)";
const ADV = "(?:(?:not|never|just|already|finally|ever|still|yet|really|only|also) )*";
const PERFECT = new RegExp(`\\b(?:have|has)\\b(?: [\\w]+){0,3}? ${V3}\\b`);
const BE = "(?:am|is|are|was|were)";
const IF = /\bif\b/;

export const CONSTRUCTION_MARKERS: Record<string, RegExp[]> = {
  'get-adj': [/\b(?:get|gets|got|getting|gotten)\b(?! (?:to|a|an|the|my|your|his|her|our|their|some|any|into|out|up|back|home|there|here|in|on|off|over|away|through|along)\b)/],
  'there-is-are': [/\bthere (?:is|are|was|were|has|have|will|would|can|must|should)\b|\b(?:is|are|was|were) there\b/],
  'present-continuous': [new RegExp(`\\b${BE}\\b(?: [\\w]+){0,3}? \\w{2,}ing\\b`)],
  'have-got': [/\b(?:have|has|had)\b/],
  'can-cant': [/\bcan(?:not)?\b/],
  'present-perfect': [PERFECT],
  'have-been-to': [/\b(?:have|has)\b(?: \w+){0,2}? (?:been|gone)\b/],
  'already-yet-just': [PERFECT, /\b(?:already|yet|just)\b/],
  'for-since': [PERFECT, /\b(?:for|since)\b/],
  'ever-never': [PERFECT, /\b(?:ever|never)\b/],
  'used-to': [/\bused? to\b/],
  'would-habit': [/\bwould\b/],
  'be-used-to': [new RegExp(`\\b(?:am|is|are|was|were|be|been) ${ADV}used to\\b`)],
  'get-used-to': [/\b(?:get|gets|got|getting|gotten)\b(?: \w+)? used to\b/],
  'past-simple-vs-continuous': [/\b(?:was|were)\b(?: not)? \w{2,}ing\b/],
  'would-rather': [/\b(?:would|had)(?: you)? rather\b/],
  'had-better': [/\bhad(?: not)? better\b/],
  'should-ought-to': [/\bshould\b|\bought\b/],
  'why-dont-we': [/\bwhy do not (?:we|you)\b|\blet us\b/],
  'its-time-to': [/\bit is (?:about |high )?time to\b/],
  'would-you-mind': [/\bwould you mind\b/],
  'could-would-you': [/\b(?:could|would) you\b/],
  'worth-v-ing': [/\bworth \w+ing\b/],
  'be-good-at': [/\b(?:good|great|bad|terrible|poor|awful|excellent|brilliant|better|worse|best|skilled) at (?:\w+ ){0,2}?\w+ing\b/],
  'how-about': [/\b(?:how|what) about \w+ing\b/],
  'be-supposed-to': [/\bsupposed to\b/],
  'be-going-to': [/\bgoing to\b/],
  'be-about-to': [/\babout to\b/],
  'be-likely-to': [/\b(?:likely|unlikely) to\b/],
  'expect-to': [/\b(?:expect|expects|expected|expecting|hope|hopes|hoped|hoping|plan|plans|planned|planning)\b(?: [\w]+){0,3}? to\b/],
  'zero-conditional': [IF],
  'first-conditional': [IF, /\bwill\b/],
  'second-conditional': [IF, /\b(?:would|could)\b/],
  'third-conditional': [IF, /\bwould(?: not)? have\b/],
  'unless-as-long-as': [/\bunless\b|\bas long as\b|\bso long as\b|\bprovided\b|\bproviding\b/],
  'end-up-v-ing': [/\b(?:end|ends|ended|ending|wind|winds|wound|winding) up \w+ing\b/],
  'turn-out': [/\bturn(?:s|ed|ing)? out\b/],
  'by-the-time': [/\bby the time\b/],
  'past-perfect': [new RegExp(`\\bhad\\b(?: ${ADV.slice(0, -1)})?(?: [\\w]+){0,2}? ${V3}\\b`)],
  'wish-past': [/\bwish\b/],
  'must-cant-deduce': [/\bmust\b|\bcan not\b|\bcannot\b/],
  'have-to': [/\b(?:have|has|had) (?:got )?to\b/],
  'might-may-could': [/\b(?:might|may|could)\b/],
  'modal-perfect': [/\b(?:should|might|must|may|could|would)(?: not)? have\b/],
  'need-to': [/\bneed(?:s|ed)? to\b/],
  'say-tell': [/\b(?:said|says|say|told|tells|tell)\b/],
  'reported-questions': [/\bask(?:ed|s)?\b/, /\b(?:if|whether|where|when|what|how|why|who)\b/],
  'indirect-questions': [/\b(?:know|tell me|idea|like to know|wonder)\b/, /\b(?:if|whether|where|when|what|how|why|who|which)\b/],
  'i-wonder-if': [/\bwonder(?:ing)?\b/],
  'reporting-verbs': [/\b(?:suggest|admit|promise|deny|denied|apologi[sz]e|insist|agree|claim|warn|refuse|offer)\w*\b/],
  'passive-simple': [new RegExp(`\\b${BE}\\b(?: not)?(?: \\w+)? ${V3}\\b`)],
  'passive-perfect-modal': [new RegExp(`\\b(?:has|have|had) been ${V3}\\b|\\b(?:can|could|must|should|may|might|will|would|has to|have to|had to|need to|needs to) be ${V3}\\b`)],
  'get-something-done': [new RegExp(`\\b(?:have|has|had|having|get|gets|got|getting|gotten)\\b(?: [\\w]+){1,5}? ${V3}\\b`)],
  'have-sb-do': [/\b(?:have|has|had|having|make|makes|made|making|let|lets|letting)\b \w+/],
  'it-is-said-that': [/\b(?:is|are|was|were) (?:\w+ )?(?:said|known|believed|thought|considered|reported|expected|supposed|understood|claimed)\b/],
  'although-despite': [/\balthough\b|\bdespite\b|\bin spite of\b|\beven though\b/],
  'in-order-to': [/\bin order\b|\bso as\b|\bso that\b/],
  'the-more-the-more': [/\bthe (?:\w+er|more|less|better|worse|fewer)\b.*\bthe (?:\w+er|more|less|better|worse|fewer)\b/],
  'opinion-phrases': [/\bi would say\b|\bas far as i am concerned\b|\bit seems to me\b/],
  'so-such-enough': [/\b(?:so|such|enough|too)\b/],
};
