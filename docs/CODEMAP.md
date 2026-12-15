# Code map (stages 1, 2, 4, 5, 5b, 7)
| Feature | Where |
|---|---|
| Old screens (record, voice lab, storage) wrapped in `.legacy` styles | `src/ui/screens/Legacy.tsx`, `src/ui/legacy.css`, `Record.tsx`, `VoiceLab.tsx`, `Storage.tsx` |
| Recorder (mic, pause/resume, raw capture) | `src/voice/capture.ts` (idempotent start, `release`, `onUnexpectedEnd`), `mime.ts` |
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
| Storage: `Backend` (idb / memory), schema version + `MIGRATIONS` (v1 recordings, v2 attempts, sessions, progress, skills, seen, meta) | `src/storage/backend.ts`, `idb.ts`, `memory.ts` |
| Repos: attempt log (no cap), sessions, learner state, settings, diagnostic, `commitTask` (attempt + learner + session in one tx); `repos` singleton | `src/storage/repos.ts`, `types.ts`, `index.ts`, `storage.test.ts` |
| Session flow, pure (queue from planner, `recordTask`/`moveNext`, resume, wrap-up, summary, home model, diagnostic flow, answer evaluation -> `Attempt`) | `src/session/` (`runner.ts`, `attempt.ts`, `task.ts`, `summary.ts`, `home.ts`, `diag.ts`, `diff.ts`, `tags.ts`, `format.ts`, `session.test.ts`) |
| Playable modes switch (all eight since stage 8) | `PLAYABLE_MODES` in `src/session/task.ts` |
| Design tokens (light `data-pal="light"`, dark `data-pal="graphite"`) and app CSS (ported from the mockup; layout by container query on `#app`: page <600, split 600-1279, wide >=1280) | `src/ui/tokens.css`, `app.css`, `fonts/` |
| Theme light/dark/auto (settings + localStorage copy), update banner (`vite-plugin-pwa`, `registerType: 'prompt'`, `?update=1` preview) | `src/ui/theme.ts`, `update.tsx` (one `UpdateProvider` at the root), `components/nav.tsx` (`UpdateBanner`) |
| Router: hash `#/<id>?k=v`, Back = one step, layers `?l=`, back guard (`useBackGuard`), `ROUTES` table | `src/ui/router.tsx` |
| Component library (catalog of `design/mockup/SCREENS.md`) | `src/ui/components/` (`atoms`, `layout`, `nav`, `layers`, `task`, `index`), icons `src/ui/icons.tsx` |
| App data (loads repos, content, learner state; `beginSession`, `commitTask`, `saveSession`, `patchSettings`) | `src/ui/app-data.tsx` |
| Screens: home, diagnostic, summary, settings, Soon stub | `src/ui/screens/` (`Home.tsx`, `Diagnostic.tsx`, `Summary.tsx`, `Settings.tsx`, `Soon.tsx`, `frame.tsx`) |
| Trainings A-E (ask / review, hints, self grade, error tags, TTS for E), one file per mode; `TaskScreen` picks by `TRAINERS` | `src/ui/screens/task/` (`TaskScreen.tsx`, `TrainerA..E.tsx`, `shared.tsx`) |
| e2e: full flow (diagnostic, session, B wrong/right, reload, attempt log), shell (Back guard, theme, update banner, Soon), screenshots light + dark at 412 x 915 into `e2e-shots/` | `e2e/trainer.spec.ts`, `shell.spec.ts`, `shots.spec.ts`, `helpers.ts` |
| Stage 9: screens stats, weak, history, library, construction, backup, storage, settings (lazy chunks via `lazyScreen`; content pack is its own chunk) | `src/ui/screens/` (`Stats`, `Weak`, `History`, `Library`, `Construction`, `ConstructionDetail`, `Backup`, `StoragePage`, `Settings`), `src/ui/lazy.tsx`, charts `src/ui/components/charts.tsx` |
| Stage 9 pure screen models (stats indicators as counts, activity, weak, history, library filter/search, construction detail) | `src/models/` (`models.test.ts`) |
| Backup: export (no audio), parse + whitelist clean + validate, preview, merge (newer wins, never deletes) / replace | `src/storage/backup.ts`, `rows.ts` (whitelist builders per row), `backup.test.ts`; merge copies attempts, sessions, seen, meta and rebuilds progress and skills from the merged log |
| e2e stage 9 (seed helper, screens, backup round trip, shots at 412 light/dark); `PW_PORT` picks the preview port | `e2e/stage9.spec.ts`, `shots9.spec.ts`, `seed.ts` |
| PWA, base path, worker format | `vite.config.ts` (BASE_PATH, default `/English/`) |
| Pages deploy (on push to main) | `.github/workflows/pages.yml` |
| e2e with fake mic | `e2e/record.spec.ts`, `e2e/voicelab.spec.ts` (fake mic from a generated WAV), `playwright.config.ts` (set `PW_CHROMIUM` to a local Chromium) |
| Content types, schema check, lint (contractions, per-construction markers, ladder supply) | `src/content/types.ts`, `schema.ts`, `lint.ts`, `readings.ts` (right reading of 's / 'd), `markers.ts`; test seed `src/content/seed/`; authoring guide `docs/CONTENT.md` |
| SRS (intervals 1-60 d, skill per construction x track) | `src/engine/srs.ts` |
| Ladder (8 stages), weak spots, same-difficulty rules | `src/engine/adaptive.ts` |
| Learner state reducer (`applyAttempt`, diagnostic apply), replay (`replayLog`, `replayConstruction`), AI reviews (`applyAiReview(s)`) | `src/engine/learner.ts`, `learner.test.ts` |
| Attempt type with the answer record and AI review, `makeAttemptId`, `ensureAttemptIds` | `src/engine/types.ts` |
| Session planner (shares, MAX_OPEN, unlocks, wrap-up) | `src/engine/planner.ts` |
| Answer check (normalize, variants, diff, self grade tags), answer record (`answerFields`), AI verdict -> result (`verdictResult`, `reviewAttempt`, `sanitizeTags`) | `src/engine/check.ts` |
| Diagnostic probes and start levels | `src/engine/diagnostic.ts` |
| 30-day simulation harness (synthetic pack and the authored pack, simulated learners) | `src/engine/simulate.ts`, `simulate.test.ts`, `simulate-authored.test.ts`; audit regressions `audit-fixes.test.ts` |
| Aggregates (7 indicators + `verification` = AI-verified vs template/self share), AI export + FIELDS + review queue (`buildReviewQueue`, `reviewQueueOnly`), AI report import (`parseAiReport`, `attemptReviews[]`, `previewAttemptReviews`, `toAttemptReviews`) | `src/stats/aggregate.ts`, `export.ts`, `report.ts` |
| Answer review prompt for ChatGPT / Claude (`buildAnswerReviewPrompt`, schema, batch size), pure | `src/ai/answer-review.ts`, `index.ts`, `answer-review.test.ts` |

| Voice trainings F shadowing (system voice, own earlier take is the only comparison), G quick answer (voice or typed, latency from the analyzer), H free speech (timer, pause, queued for AI) | `src/ui/screens/task/TrainerF.tsx`, `TrainerG.tsx`, `TrainerH.tsx`, `voice-shared.tsx` |
| Voice take hooks (mic, level meter, analysis in the worker, save to IndexedDB), Russian formats of measurements | `src/ui/voice/use-recorder.ts`, `use-take.ts`, `format.ts`, `files.ts` (download, Web Share, clipboard) |
| Voice components (Recorder, AudioPlayer, Waveform, PitchChart, MeasureGrid, NotMeasuredList, CodeBox, DropZone) | `src/ui/components/voice.tsx` |
| Diagnostic voice samples (3 recordings, mode D) | `src/ui/screens/DiagVoice.tsx`, `DIAG_VOICE_SAMPLES` in `src/session/diag.ts` |
| Recording row fields (task, prompt, analysis summary, queued) | `src/storage/recording-types.ts`, `db.ts` (`patchRecording`, `findRecordingByReference`) |
| Analysis summary for the row and the pack, contour in semitones | `src/voice/summary.ts` |
| Zip writer (store, no dependency) + reader, recordings pack (audio, prompts, metadata.json, README prompt) | `src/voice/zip.ts`, `pack.ts` |
| AiProvider interface + Manual provider, voice practice and recordings review prompts, fix request, `applyReport` (answer reviews + items) | `src/ai/provider.ts`, `voice-practice.ts`, `fix-request.ts`, `review-import.ts`, `stage8.test.ts` |
| `ai` screen: prompts, recordings pack, stats JSON, report import (check, preview, apply, undo) | `src/ui/screens/Ai.tsx`, `AiImport.tsx` |
| e2e voice: fake mic, H/F/G flow, pack, diagnostic voice, ai review loop; shots | `e2e/voice.spec.ts`, `voice-helpers.ts`, `shots8.spec.ts` (`PW_PORT` for a second preview server) |

Analyzer conventions: everything except level/clipping is computed at 16 kHz; frames are 10 ms, frame i centred at i*10 ms; every value is `{value, unit}` or null with a `notMeasured` entry (`field`, `code`, English `reason`; the UI translates `code`). No scores. About 1.5 s of worker time per minute of 48 kHz audio.
| e2e with fake mic | `e2e/record.spec.ts`, `playwright.config.ts` (set `PW_CHROMIUM` to a local Chromium) |
| Design mockup of every screen (HTML, file://), screen list + components for UI stages | `design/mockup/` (`README.md`, `SCREENS.md`, `shots/`) |
Layers and contracts: `docs/ARCHITECTURE.md`.
