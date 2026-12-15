# Code map (stages 1, 5)
| Feature | Where |
|---|---|
| Screens (home, record, storage), Back = history | `src/ui/App.tsx`, `Record.tsx`, `Storage.tsx` |
| Recorder (mic, pause/resume, raw capture) | `src/voice/capture.ts`, `mime.ts` |
| TTS interface + system voice | `src/voice/tts.ts` |
| IndexedDB recordings, persist, usage | `src/storage/db.ts` |
| PWA, base path | `vite.config.ts` (BASE_PATH, default `/English/`) |
| Pages deploy (on push to main) | `.github/workflows/pages.yml` |
| e2e with fake mic | `e2e/record.spec.ts`, `playwright.config.ts` (set `PW_CHROMIUM` to a local Chromium) |
| Content types, schema check, lint | `src/content/types.ts`, `schema.ts`, `lint.ts`; test seed `src/content/seed/`; authoring guide `docs/CONTENT.md` |
| SRS (intervals 1-60 d, skill per construction x track) | `src/engine/srs.ts` |
| Ladder (8 stages), weak spots, same-difficulty rules | `src/engine/adaptive.ts` |
| Learner state reducer (`applyAttempt`, diagnostic apply) | `src/engine/learner.ts` |
| Session planner (shares, MAX_OPEN, unlocks, wrap-up) | `src/engine/planner.ts` |
| Answer check (normalize, variants, diff, self grade tags) | `src/engine/check.ts` |
| Diagnostic probes and start levels | `src/engine/diagnostic.ts` |
| 30-day simulation harness (synthetic pack, simulated learners) | `src/engine/simulate.ts`, `simulate.test.ts` |
| Aggregates (7 indicators), AI export + FIELDS, AI report import | `src/stats/aggregate.ts`, `export.ts`, `report.ts` |
Layers and contracts: `docs/ARCHITECTURE.md`.
