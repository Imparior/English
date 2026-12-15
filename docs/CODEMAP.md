# Code map (stage 1)
| Feature | Where |
|---|---|
| Screens (home, record, storage), Back = history | `src/ui/App.tsx`, `Record.tsx`, `Storage.tsx` |
| Recorder (mic, pause/resume, raw capture) | `src/voice/capture.ts`, `mime.ts` |
| TTS interface + system voice | `src/voice/tts.ts` |
| IndexedDB recordings, persist, usage | `src/storage/db.ts` |
| PWA, base path | `vite.config.ts` (BASE_PATH, default `/English/`) |
| Pages deploy (on push to main) | `.github/workflows/pages.yml` |
| e2e with fake mic | `e2e/record.spec.ts`, `playwright.config.ts` (set `PW_CHROMIUM` to a local Chromium) |
| Design mockup of every screen (HTML, file://), screen list + components for UI stages | `design/mockup/` (`README.md`, `SCREENS.md`, `shots/`) |
Layers and contracts: `docs/ARCHITECTURE.md`.
