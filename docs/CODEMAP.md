# Code map (stages 1, 2, 4, 5, 5b)
| Feature | Where |
|---|---|
| Screens (home, record, voice lab, storage), Back = history | `src/ui/App.tsx`, `Record.tsx`, `VoiceLab.tsx`, `Storage.tsx` |
| Recorder (mic, pause/resume, raw capture) | `src/voice/capture.ts`, `mime.ts` |
| TTS interface + system voice | `src/voice/tts.ts` |
| Blob -> mono PCM (AudioContext.decodeAudioData) | `src/voice/decode.ts` |
| Analyzer in a Web Worker + glue (`analyzeBlob`, `analyzePcm`) | `src/voice/analyzer.worker.ts`, `src/voice/analyzer.ts` |
| Voice analyzer T1 library (pure DSP, no app imports) | `packages/voice-analyzer/src/` (import as `voice-analyzer`: alias in `vite.config.ts`, `paths` in `tsconfig.json`) |
| - pipeline `analyze(samples, sampleRate, {reference?})` | `analyze.ts` (quality gate, 16 kHz resample, rates, pauses, pitch stats, final rise/fall, prominence) |
| - result types, units, `notMeasured` codes | `types.ts` |
| - resample / downmix | `resample.ts` |
| - energy frames, VAD (adaptive threshold, hysteresis, 200 ms hangover) | `frames.ts`, `vad.ts` |
| - F0 (YIN) + octave guard | `pitch.ts` |
| - syllable nuclei (de Jong & Wempe style) | `syllables.ts` |
| - DTW comparison against a reference result | `dtw.ts` |
| - tests with synthetic signals | `packages/voice-analyzer/test/` (`synth.ts` = seeded generators) |
| IndexedDB recordings, persist, usage | `src/storage/db.ts` |
| PWA, base path, worker format | `vite.config.ts` (BASE_PATH, default `/English/`) |
| Pages deploy (on push to main) | `.github/workflows/pages.yml` |
| e2e with fake mic | `e2e/record.spec.ts`, `e2e/voicelab.spec.ts` (fake mic from a generated WAV), `playwright.config.ts` (set `PW_CHROMIUM` to a local Chromium) |
| Content types, schema check, lint | `src/content/types.ts`, `schema.ts`, `lint.ts`; test seed `src/content/seed/`; authoring guide `docs/CONTENT.md` |
| SRS (intervals 1-60 d, skill per construction x track) | `src/engine/srs.ts` |
| Ladder (8 stages), weak spots, same-difficulty rules | `src/engine/adaptive.ts` |
| Learner state reducer (`applyAttempt`, diagnostic apply), replay (`replayLog`, `replayConstruction`), AI reviews (`applyAiReview(s)`) | `src/engine/learner.ts`, `learner.test.ts` |
| Attempt type with the answer record and AI review, `makeAttemptId`, `ensureAttemptIds` | `src/engine/types.ts` |
| Session planner (shares, MAX_OPEN, unlocks, wrap-up) | `src/engine/planner.ts` |
| Answer check (normalize, variants, diff, self grade tags), answer record (`answerFields`), AI verdict -> result (`verdictResult`, `reviewAttempt`, `sanitizeTags`) | `src/engine/check.ts` |
| Diagnostic probes and start levels | `src/engine/diagnostic.ts` |
| 30-day simulation harness (synthetic pack, simulated learners) | `src/engine/simulate.ts`, `simulate.test.ts` |
| Aggregates (7 indicators + `verification` = AI-verified vs template/self share), AI export + FIELDS + review queue (`buildReviewQueue`, `reviewQueueOnly`), AI report import (`parseAiReport`, `attemptReviews[]`, `previewAttemptReviews`, `toAttemptReviews`) | `src/stats/aggregate.ts`, `export.ts`, `report.ts` |
| Answer review prompt for ChatGPT / Claude (`buildAnswerReviewPrompt`, schema, batch size), pure | `src/ai/answer-review.ts`, `index.ts`, `answer-review.test.ts` |

Analyzer conventions: everything except level/clipping is computed at 16 kHz; frames are 10 ms, frame i centred at i*10 ms; every value is `{value, unit}` or null with a `notMeasured` entry (`field`, `code`, English `reason`; the UI translates `code`). No scores. About 1.5 s of worker time per minute of 48 kHz audio.
| e2e with fake mic | `e2e/record.spec.ts`, `playwright.config.ts` (set `PW_CHROMIUM` to a local Chromium) |
| Design mockup of every screen (HTML, file://), screen list + components for UI stages | `design/mockup/` (`README.md`, `SCREENS.md`, `shots/`) |
Layers and contracts: `docs/ARCHITECTURE.md`.
