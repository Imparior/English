# Content authoring (stage 6 writes the data, stage 5 defines the format)

Code: `src/content/types.ts` (types), `schema.ts` (shape check), `lint.ts` (rules). Seed for tests only: `src/content/seed/`. The real 30-day pack goes to `src/content/data/` (one JSON file per unit, `uNN.json`, each a `ContentPack`; `mergePacks` joins them). Text for the learner is Russian, English is American.

## Pack format
A pack is one object with five arrays (all required, may be empty in a unit file):
```
{ constructions: Construction[], examples: Example[], transforms: TransformSet[], questions: Question[], topics: SpeechTopic[] }
```
| Type | Fields (all required unless marked) |
|---|---|
| Construction | `id`, `pattern` ("be going to + V"), `meaningRu`, `explainRu`, `ruPitfall` (typical mistake of a Russian speaker), `confusedWith[]` (construction ids), `unit` 1..12, `prereq[]` (construction ids), `tags[]` |
| Example | `id`, `constructionIds[]` (>= 1), `en`, `ru`, `altEn[]` (other accepted English, >= 1), `blocks[{en, ru}]` (meaning blocks, tap targets of mode A), `topic` (daily, work, usLife, hobby, opinion), `difficulty` 1..5, `audio?` |
| TransformSet (mode D) | `id`, `constructionIds[]`, `base`, `steps[{instructionRu, answers[] (>= 1), explainRu}]` |
| Question (mode G) | `id`, `en`, `sampleAnswers[]` (>= 1), `targets[]` (construction ids) |
| SpeechTopic (mode H) | `id`, `ru`, `targets[]` (construction ids) |

Ids: lowercase `a-z 0-9 . _ -`, start with a letter or digit, unique per collection. Suggested: `be-going-to`, `be-going-to.03` for examples, `be-going-to.t1` for transforms.

## Lint rules (`lintContent(pack, options)`, errors block the build, warnings do not)
Errors:
- ids: valid format, unique inside each collection (`id-format`, `id-duplicate`).
- no empty `ru`/`en`/text fields, no empty answers (`empty-text`, `transform-answers`, `question-answers`).
- `unit` is an integer 1..12 (`unit-range`); every unit 1..12 has a construction (`unit-empty`, option `requireAllUnits`).
- `prereq` and `confusedWith` exist (`prereq-missing`, `confused-missing`), no self reference, prereq graph is acyclic (`prereq-cycle`), a prereq is never from a later unit (`prereq-unit`).
- every example refers to existing constructions (`example-construction`), has `difficulty` 1..5 (`difficulty-range`), at least `minAltEn` (1) alternative in `altEn` (`alt-missing`), and blocks whose `en` joined equals `en` ignoring case and punctuation (`blocks-missing`, `blocks-mismatch`).
- every construction has at least `minExamples` examples (default 5; `examples-few`).
- topic mix of all examples is 40/25/15/10/10 (daily/work/usLife/hobby/opinion) within +-5 percentage points (`topic-mix`; measured from 20 examples up).
- transforms, questions, speech topics point at existing constructions and have steps / sample answers / targets.
- ambiguous `'s` / `'d` (it's, he's, I'd, you'd, ain't; a noun + 's only when a verb follows it, "My brother's good at...") in an accepted variant must come with the spelled-out sentence as another variant, with the one right reading: `It's been raining` + `It has been raining` (`contraction-unresolved`); a sibling that spells out a wrong reading is an error (`contraction-wrong`). The checker expands `'s` / `'d` / `ain't` only on the typed side (H3 of the audit), so `It is been raining` is never accepted. Possessives (driver's license) are not touched. `src/content/readings.ts` decides which reading is right.
- every accepted variant (`en` and `altEn`) of an example must show the construction it trains (`alt-bypass`): a regex marker per construction in `src/content/markers.ts` (all of a construction's regexes must match the variant with contractions spelled out). Right English that skips the target (active for passive, `need to` for `have to`, `when` for `if`) does not belong in `altEn`: an auto-match on it would pass the ladder. A new construction needs a marker (`marker-missing` warns; the pack test demands one).
- option `minPerDifficulty` (the pack test uses 2): every construction has that many examples at each of difficulty 1, 2, 3, so "two clean answers at the same difficulty" can be two different sentences and the planner never repeats a check example in a session (`difficulty-thin`); option `minTopicsMid` (3): the examples of difficulty 3-4 cover that many topics, so stage 6 ("another topic") always has one outside the two used at stage 5 (`topic-spread`).
Warnings: `altEn` equal to `en` (`alt-same`), all examples of a construction share one difficulty (`difficulty-flat`).

Authoring checklist for stage 6:
1. 60+ constructions, 300+ examples; 5+ examples per construction; spread difficulty 1..5 and give each construction at least 2 examples on the levels 1-3 where possible (the ladder compares attempts only at the same difficulty; the planner reuses an example when no other one has the target difficulty).
2. `altEn` lists every natural variant the learner could type that still uses the target construction: different word order and synonyms are, with and without a one-reading contraction (n't, 're, 've, 'll, 'm) is NOT needed (the checker normalizes case, punctuation, accents, `p.m.` = `pm`, `five` = `5`, `OK` = `okay` and those contractions). For an ambiguous `'s` / `'d` write the spelled-out sentence as a variant (see lint). Never list a variant that uses a different construction.
3. `blocks` are meaning chunks (3-5 per sentence), not single words.
4. Examples of one construction should cover several topics; stage 6 of the ladder asks for a topic different from the one used at stage 5.
5. Unit order = teaching order; within a unit authoring order is teaching order. Put real dependencies in `prereq`.
6. Every construction has a `TransformSet`, a `Question` and a `SpeechTopic` (modes D, G, H fall back to B or F when missing).
7. Run `lintContent(pack)`; there is a test that runs it on the real pack once it exists.
