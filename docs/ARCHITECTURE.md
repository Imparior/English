# Hand-off: English Trainer architecture and stage plan (Fable high thread, 2026-12-14)

STATUS: architecture + stage plan written, WAITING for Viktor's approval. Nothing implemented, repo Imparior/English still empty. Do not start any stage thread before Viktor says so (he approves every new thread).
FILES: plan for Viktor (Russian) = Claude Doc https://claude.ai/artifact/8tzv3SfuaeM3db8ffejDEc ; this file = technical contract for build threads; Piano review = `english/handoff-piano-review.md`.
NEXT: after approval, commit this contract as `docs/ARCHITECTURE.md` + `docs/CODEMAP.md` in stage 1.
OPEN (asked Viktor): (1) repo is private, GitHub Pages on Free needs a public repo: make public like Piano, or Pro; (2) pre-rendered audio from day one vs system TTS first; (3) start stages 1, 2, 4 at once or one by one.

## Stack
Vite + React + TypeScript strict, static build, no backend, no paid API. vite-plugin-pwa (offline, install, update banner: brain `modules/INDEX.md` "Newest version", "Autoupdate", "Back = one step"). IndexedDB (progress, attempt log, audio blobs) + `navigator.storage.persist()` + storage usage screen. Vitest (engine, analyzer core), Playwright e2e with fake microphone (`--use-fake-device-for-media-stream --use-file-for-fake-audio-capture`). Hosting GitHub Pages (HTTPS for mic). UI Russian only, content American English. Design: brain `design/README.md` + Imparior `packages/ui` copies in brain `modules/code/imparior/` (record origin in `docs/from-imparior.md`).

## Layers (hard boundaries)
```
src/content/   authored data + schema + lint (constructions, examples, transform sets, questions, speech topics, curriculum of 12 units)
src/engine/    PURE TS, no DOM, no clock (callers pass now, rnd): srs, adaptive, planner, check, diagnostic
src/stats/     attempt log -> aggregates; AI export JSON with FIELDS descriptions; AI report import + validation
src/voice/     capture (getUserMedia, MediaRecorder + PCM tap), wav encode, tts providers, export pack, analyzer worker glue
src/storage/   IndexedDB repos, schema version + migrations, backup export/import/merge (whitelist clean, as Piano store.js)
src/ai/        prompt builders (ChatGPT voice practice, audio analysis), report schema; AiProvider interface (Manual now, API later)
src/ui/        screens + shared components, themes, Fold folded/unfolded/tablet/desktop layouts
packages/voice-analyzer/  PURE TS library (Float32Array + sampleRate in, AnalysisResult out), own tests, no app imports
```
Rules: ui imports engine/stats/voice/storage/ai only through each layer's `index.ts`; engine imports only content types; analyzer core imports nothing from the app.

## Data model (sketch)
- `Construction {id, pattern, meaningRu, explainRu, ruPitfall, confusedWith[], unit(1..12), prereq[], tags[]}`
- `Example {id, constructionIds[], en, ru, altEn[], blocks[{en, ru}], topic: daily|work|usLife|hobby|opinion, difficulty 1..5, audio?}`; topic mix 40/25/15/10/10.
- `TransformSet {base, steps[{instructionRu, answers[], explainRu}]}`, `Question {en, sampleAnswers[], targets[]}`, `SpeechTopic {ru, targets[]}`.
- Modes: A comprehension, B reverse translation, C construction drill, D transformation, E listening, F shadowing, G quick answer, H free speech.
- Skill tracks per construction, each with own SRS state: `read` (A), `listen` (E), `produce` (B, C, D), `speak` (F, G, H). Passive = read + listen, active = produce + speak. Derived from the log, not stored: grammar accuracy (error tags), speed (latency), no-hint rate, retention (delayed checks). Together = the 7 indicators of the spec.
- `SkillState {constructionId, track, intervalIdx, due, streak, lapses, last}`; intervals 1, 3, 7, 14, 30, 60 days; clean no-hint check -> next; with hint -> stay; fail -> back 1-2; consistently easy -> skip one.
- Construction ladder (8 stages): 1 meaning, 2 recognize (A), 3 listen (E), 4 produce with hint (C), 5 produce alone (B, D), 6 other topic, 7 conversation (G, H, AI report), 8 delayed check (>= 3 days, no hints).
- `Attempt {ts, sessionId, constructionId, exampleId, mode, track, phase: learn|practice|check|delayed, hints, result 0..3, graded: auto|self|ai, errorTags[], latencyMs, durationMs, difficulty, attemptNo, recordingId?}`. Level is computed from `check` and `delayed` only; compare same difficulty only. Keep the full log (no cap; IndexedDB).
- `Recording {id, ts, taskId, mode, referenceText?, constructionIds[], attemptNo, durationMs, hints, mime, size, analysis?, aiReport?}`.
- `Session {id, plannedMinutes, queue[], cursor}` saved after every task (resume).
- Planner: due reviews -> weak spots -> new; cap on unsettled constructions (Piano MAX_OPEN); time shares scaled from the 30 min sample (review 4, new 5, listening 5, production 5, shadowing 4, free voice 5, error wrap-up 2); durations 5/10/20/30/60/unlimited.
- Answer check: normalize (case, punctuation, contractions) and match accepted variants -> auto; else show variants + diff, 4-button self grade + quick error tags; comprehension: tap the misunderstood meaning block. No CEFR, no invented percentages.
- Diagnostic: 15-20 min probes over the 12 units (read, listen, produce) + 3 voice samples; owned constructions skip ladder stages and go to check.

## Voice
- Capture: detect MediaRecorder mime (webm/opus, mp4/aac); request echoCancellation/noiseSuppression/autoGainControl off; store original blob; WAV made on export; PCM handed to the analyzer right after recording. Record, pause, resume, stop, play, re-record, save, download, Web Share with files (audio + .txt prompt; zip download for a whole session).
- TTS: `TtsProvider` interface; `PrerenderedProvider` (build-time neural TTS, candidate Kokoro-82M Apache-2.0, audio files + block timestamps + reference features; playbackRate 0.6/0.75/0.9/1/1.15 with preservesPitch) and `SystemProvider` (speechSynthesis en-US fallback).
- Analyzer tiers. T1 (pure DSP): quality gate (level, clipping, noise), VAD, latency to first speech, pauses, syllable nuclei -> rate, F0 track (YIN/MPM), pitch range in semitones, final rise/fall, prominence, DTW alignment to the reference for contour/timing comparison. Output = measurements with units + `notMeasured` reasons, never a 0-100 score. T2 (phones): small phoneme CTC model via onnxruntime-web in a Worker, forced alignment to expected phones, GOP per phone; starts with a model spike measured on the Fold; ships scores only after a validation set passes (reference audio must pass, synthesized wrong-phoneme variants must be flagged); results aggregated over many attempts (human phone-level agreement is only ~0.56 PCC on speechocean762). T3 later: local ASR transcript for free speech.
- Nothing is uploaded automatically. No Web Speech / cloud recognition.

## Stages (one thread each, Viktor approves each start; result shown before "done")
Models revised 2026-12-14 after Viktor: "Не много опусов хай?" Opus high only in stages 2 and 4; UI stages are built by Sonnet from the signed-off mockup of stage 4, so that mockup must cover ALL screens.
1 Scaffold + storage + PWA + Pages + recorder (Sonnet medium) | 2 Analyzer T1 + "Voice lab" screen (Opus high: DSP, wrong math looks like a plausible number) | 3 Analyzer T2 phones, after 2 (Sonnet high; one Opus high pass only if the validation set fails) | 4 Design mockup of all screens: home, trainings, answer review, voice recording, stats; Fold folded/open, light/dark (Opus high) | 5 Learning engine + 30-day simulation (Sonnet high, contract above) | 6 Content for 30 days: 60+ constructions, 300+ examples, lint, audio prerender, voice samples (Sonnet high, proofreading Sonnet high in fresh context) | 7 Trainings A-E + home + diagnostic, after 4, 5, 6 (Sonnet high) | 8 Voice trainings F-H + AI export + ChatGPT prompt + report import, after 2 and 7 (Sonnet high) | 9 Stats, weak spots, library, backup, stats export (Sonnet medium) | 10 Audit (Fable high). Small fixes after a showing (labels, values, typos): Haiku.
Stages 1, 2, 4 are independent and can start together. Later, outside v1: analyzer T3, AI API provider.
