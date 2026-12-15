# Screens: the contract for UI build stages

One line per screen: route (`#/<id>`) and name · states (`?s=`) · data it needs (types from `docs/ARCHITECTURE.md`) · components (catalog below). Shots: `shots/folded/<id>--<state>-<light|dark>.png`; Fold unfolded, tablet and desktop for the key screens in `shots/unfolded/`, `shots/tablet/`, `shots/desktop/`. "Tab" = a bottom-bar root; "flow" = no bottom bar, SessionBar or Back header, sticky Foot.

## Screens

| Route · name | States | Data | Components |
|---|---|---|---|
| `home` · Сегодня (tab) | `plan` (default), `first` (no diagnostic yet: DiagCard), `resume` (unfinished Session: ResumeCard), `done` (today's plan met), `unlimited` (∞ picked) | planner output for the picked minutes (share rows: name, minutes, count), due count, new count, streak days + last 7 days done/today, top 3 weak constructions (id, pattern, why, error count), recordings count + size, last Session summary; wide only: 4 indicators + today's due constructions with LadderDots | TopBar.Root (title + date, streak pill, gear), Board, Block, TimePicker, PlanList, Button.primary, FactTiles, WeekStrip, Row, LadderDots, IndicatorRow, BottomBar |
| `diag` · Диагностика (flow) | `intro`, `read` (sentence + 3 meanings), `listen` (BigPlay + 3 meanings, text hidden), `produce` (ru → field, «Не знаю»), `voice` (read aloud, Recorder recording), `result` (known / partly / new per unit, 3 voice samples) | probes over 12 units (Example + options), part progress (n of 12), time left; result: counts, per unit status, 3 Recordings | TopBar.Back / SessionBar, ModeHead, TaskCard, Row (option rows, pick = aria-current), BigPlay, Field, Recorder, FactTiles, StatusWord, Foot |
| `train-a` · A Понимание (flow) | `ask`, `marked` (tapped blocks show ru), `review` | Example (en, ru, blocks[{en,ru}], audio), Construction, SessionQueue | SessionBar, ModeHead, TaskLayout, TaskCard, AudioPlayer, MeaningBlocks, ReviewPanel (verdict mid, translation), ConstructionCard, SessionQueue (wide), Foot |
| `train-b` · B Перевод на английский (flow) | `ask` (primary disabled «Напиши ответ»), `typed`, `hint` (hint shown, logged as hint), `ok` (auto-checked), `self` (no match: diff + variants + grade + tags, primary disabled «Оцени ответ»), `graded`, `discard` (Back with an unchecked answer: dialog) | Example (ru, en, altEn[]), Construction (pattern, meaningRu, stage), check result (match / nearest variant + diff ops), next interval per grade, SessionQueue | SessionBar, ModeHead, TaskLayout, TaskCard, Field, HintPanel / Hint line, Button.icon (hint), ReviewPanel (Verdict, Answer, Diff, Variants, explain Hint, GradeBar, ErrorTagPicker), Dialog, Foot |
| `train-c` · C Конструкция (flow) | `ask` (2 tiles placed), `built`, `ok` | Construction, Example (ru, en tokens + distractors) | SessionBar, ConstructionCard, WordTiles (slot + pool; tap moves a tile, tap in slot returns it), ReviewPanel ok, Foot |
| `train-d` · D Трансформация (flow) | `ask` (step 2 of 4), `self` (step review) | TransformSet (base, steps[{instructionRu, answers[], explainRu}]), step results | SessionBar, TaskCard, step Rows (done step = StatusWord), Field, ReviewPanel, Foot |
| `train-e` · E Аудирование (flow) | `ask` (text hidden), `reveal` (tap the block not heard), `review` | Example + audio + blocks, playback rate, listen count | SessionBar, BigPlay, SpeedPicker, MeaningBlocks, ReviewPanel, ConstructionCard, Foot |
| `train-f` · F Шэдоуинг (flow) | `ask`, `recording`, `review` (contours overlaid, measurements vs reference, not measured, self grade) | Example + reference audio + reference features (F0 track, rate, pauses, final rise/fall), the take's AnalysisResult | SessionBar, TaskCard, AudioPlayer, SpeedPicker, Recorder, PitchChart (ref dashed, you solid), MeasureGrid, NotMeasuredList, GradeBar, Foot |
| `train-g` · G Быстрый ответ (flow) | `ask` (question plays once, recording starts by itself), `recording` (latency shown), `review` | Question (en, audio, sampleAnswers[], targets[]), take + latencyMs + measurements | SessionBar, AudioPlayer (small), Recorder, MeasureGrid, Variants, SwitchRow (target used, self-marked), GradeBar, Foot |
| `train-h` · H Свободная речь (flow) | `ask`, `recording` (targets tickable while talking), `review` | SpeechTopic (ru, targets[]), take + measurements | SessionBar, TaskCard, Recorder, SwitchRow (targets), Waveform, AudioPlayer, MeasureGrid, Row → `ai?s=export`, GradeBar, Foot |
| ReviewPanel (inside A-H) | auto ok: `train-b?s=ok`, `train-c?s=ok`; self grade: `train-b?s=self`, `graded`, `train-d?s=self`; comprehension: `train-a?s=review`, `train-e?s=review`; voice: `train-f/g/h?s=review` | Attempt fields it writes: result 0..3, graded auto/self, errorTags[], hints, latencyMs | Verdict (ok / mid / no), Answer, Diff (`del` red, `ins` green), Variants, GradeBar (4: Неверно / С ошибкой / Почти / Верно + next review), ErrorTagPicker (7 tags: Артикль, Время, Порядок слов, Предлог, Форма глагола, Слово, Опечатка) |
| `summary` · Итоги сессии (flow) | `today` (after a session, streak +1, foot «Ещё 5 минут» / «Готово»), `past` (from history, no foot) | Session + its Attempts: tasks, clean count, minutes, per mode n / clean, ladder moves (from → to), error tags with counts, upcoming reviews by day | TopBar.Back, FactTiles, Verdict, Row + LadderDots, Chip (counts), Foot |
| `stats` · Статистика (tab) | `week`, `month`, `empty` (fewer than 3 days of checks) | 7 indicators (value, delta, 7-point trend) from check / delayed only, minutes per day, ladder distribution (8 stages), weak spots, last sessions | TopBar.Root (export → `ai`), Capsule (period), Block, IndicatorRow + Sparkline, BarChart, LadderBar + legend, Row, BottomBar |
| `weak` · Слабые места | `list`, `empty` | constructions with errors in 30 days: why line, error tags + counts | TopBar.Back, Button.primary («Потренировать · 10 мин»), Row, Chip.sm (read-only) |
| `history` · История | `list` | Sessions grouped by month (count, total time); row: day · time, minutes · tasks, clean of tasks | TopBar.Back, Block per month, Row, «Показать ещё N» |
| `library` · Библиотека (tab) | `list`, `search`, `empty` | Constructions grouped by unit (pattern, meaningRu, stage, next review, due) | TopBar.Root, SearchField, Capsule (Все / К повторению / Слабые / Новые / Освоены), Block per unit, Row + LadderDots; split / wide: ListDetail with ConstructionDetail (a row always picked) |
| `construction` · Конструкция | `detail` | Construction (+ explainRu, ruPitfall, confusedWith[]), Examples with audio, 4 SkillStates (read, listen, produce, speak: stage, due), last Attempts | TopBar.Back + ⋯ menu, ConstructionDetail = Block head (Pattern, meaning, LadderDots, primary) + explain + Hint (pitfall) + example Rows (tap plays) + skill Rows + confused Rows + attempt Rows with StatusWord |
| `record` · Голос (tab) | `idle`, `recording`, `paused`, `take` (play, save, re-record, download, share), `saved` (toast), `deleted` (toast + Отменить), `denied` (no mic) | Recorder state, take (blob, mime, size, duration), Recordings list (task, when, duration, size) | TopBar.Root (→ lab), Recorder, Waveform, AudioPlayer, TakeActions, Row, Toast |
| `lab` · Голосовая лаборатория | `result` (with reference), `noref` (free speech), `analysing`, `quality` (quality gate failed) | Recording + AnalysisResult: F0 track (semitones re median), rate syl/s, pauses count + total, latency, range st, final rise/fall st, peak dBFS, clipping, noise dB; `notMeasured[{what, reason}]` | TopBar.Back (→ ai export), Row (recording picker), PitchChart, MeasureGrid (value + unit + label, never a score), Waveform + AudioPlayer, NotMeasuredList, Hint (warn) |
| `ai` · Практика с ChatGPT | `export` (voice practice prompt, recordings pack, stats JSON), `import` (empty), `preview` (validated report: what changes), `error` (validation failed) | prompt built from weak / due / free, Recordings to pack, AI report JSON (version, date, errors[{said, correct, construction, tag}], used[]), validation result | TopBar.Back, Capsule, Segmented, CodeBox, Button (Копировать primary, Поделиться), SwitchRow, DropZone, Field, Hint (warn), Diff rows, FactTiles, Toast with Отменить |
| `backup` · Резервная копия | `idle`, `preview` (counts, Объединить / Заменить всё), `done` | last backup date, sizes, file summary (attempts, sessions, recordings, constructions: total + new) | TopBar.Back, Button (download), DropZone, Row, Segmented, Verdict |
| `storage` · Хранилище | `normal`, `unprotected` (persist off), `clean` | usage by part (recordings, TTS cache, progress), quota, persisted, old recordings count + size | TopBar.Back, UsageBar, Row (dot lead), SwitchRow, Button.s (Удалить, danger), Toast with Отменить |
| `settings` · Настройки | `main` | theme pref, reduce motion, TTS voice (neural / system), TTS rate, default minutes, show listening text at once, last diagnostic, storage size, last backup, app version | TopBar.Back, ThemePicker (Светлая / Тёмная / Авто), SwitchRow, Segmented, SpeedPicker, Button.m (sample), TimePicker, Row |
| UpdateBanner (every screen) | `?update=1` · shot `*/update-banner--home-dark.png` | new version from the service worker | UpdateBanner (accent-soft, dot, «Новая версия 0.4.1 · Обновить»), tap reloads |

## Layout modes (the app's own width, container queries on `#app`)

- **page < 600** (phone, Fold folded): one column; tabs show the BottomBar (icons only, 4 tabs: Сегодня, Статистика, Библиотека, Голос; badge = due count); flows hide it and pin the Foot.
- **split 600-1279** (Fold unfolded 750, tablet): Board = 2 columns; TaskLayout = task | review (50/50, review pane is HintPanel before the check); ListDetail = list | detail with a row always picked; Card = right half. BottomBar up to 899, Rail 64 from 900.
- **wide >= 1280** (desktop, 3440): Sidebar 240 (tabs, Практика: Слабые места, ChatGPT, Лаборатория; foot: Настройки, Резервная копия, Хранилище); Board columns of ~400 (3440 shows more blocks: Home adds indicators and today's due list); TaskLayout = task 640 | review 520 | SessionQueue 440 with the Foot under the task; ListDetail = 640 | 560; reading span <= 720, rows never over 880; Card 520 centred.

## Component catalog (one component each; class in `app.css`, builder in `ui.js` / `screens.js`)

| Component | Class | Spec |
|---|---|---|
| AppShell | `.shell .main` | grid: sidebar + main; layers (Card, Toast) fixed over it |
| Sidebar / Rail | `.side .nav-i` | opaque painted plate; item 38 (rail 44, icon only); current = blk2 fill + accent icon; count in accent |
| BottomBar | `.bar` | sticky 8 px over the bottom; height bar3-h + 9; radius 12; icon 20; current = blk2 plate + accent icon; 44 hit area; page ends with `--bar-room` |
| TopBar | `.top` | 56, one line, transparent fade over the page; Root: title 20/600 + sub 13 muted + bare glyph buttons (44 box, no circles); Back: ‹ + title; SessionBar: ✕ + ProgressSegments (4 px, done muted, current peach) + time left 13/600 |
| UpdateBanner | `.upd` | 40, radius 12, accent-soft, dot + words + «Обновить» in accent |
| Board | `.board` | CSS columns 340 (400 from 1280), gap 8, blocks never split |
| TaskLayout | `.panes .pane-a/-b/-c` + `.modehead` + `.foot` | see Layout modes; ModeHead = caps «B · ПЕРЕВОД НА АНГЛИЙСКИЙ» in accent + 12 meta help |
| Block | `.blk .bh .bb` | tinted film (glass blk), radius 18, block shadow token, no border; head 40: CAPS 11/600 muted «NAME · count» + quiet «Все ›» 28 |
| Row | `.r` | min 59 (`.det` 44); lead 32 (radius 10, blk2); title 15/600 + sub 13 muted; value 16/600 + sub 13; chevron 16 dim; 1 px line between rows from 16 px |
| StatusWord | `.st` | 7 px dot + 13/600 word in pos / neg / acc / muted; never a pill |
| Button | `.btn` | 40 radius 12 15/600 (`.m` 32 r10 13, `.s` 28 r8 13); primary `.p` = peach fill gradient + acc-ink; quiet `.q`; danger `.d`; `.icon` 48 wide; press .95; 44 hit area; a disabled primary names what is missing |
| Foot | `.foot` | sticky bottom CTA row, one primary + quiet ones, opaque fade; static under the task pane on wide |
| Segmented | `.seg` | 32 (`.lg` 40) recessed well + sliding bubble (.45 s spring); TimePicker 5/10/20/30/60/∞; SpeedPicker 0,6/0,75/0,9/1/1,15; ThemePicker |
| Capsule | `.capsule` | ONE capsule of filter picks, picks as wide as words, sideways scroll with edge fade |
| Chip | `.chip` | 32 (`.sm` 28) radius 10, toggle = filled sel plaque; count in `small` |
| Field / SearchField | `.field` `.search` | 40 min, radius 10, 1 px inner line, focus 1.5 px accent; 16 px text on touch |
| Switch / SwitchRow | `.sw` | 36 x 22, green on; the whole row toggles |
| PlanList | `.plan .pl` | 40 rows: icon 18 · name (+ count muted) · minutes 13/600 muted |
| FactTiles | `.facts .fact` | 3 equal tiles blk2 radius 12: number 28/600 (accent only for «к повторению») + 12 label |
| WeekStrip | `.week` | 7 bars 6 px: done green, today peach, missed line grey |
| MeaningBlocks | `.mbs .mb` | blocks >= 40, 18/500; tapped = accent-soft + accent ring, ru under in 13 |
| WordTiles | `.slot .tiles .tile` | slot = recessed well; tile 40, 16/500 |
| Pattern | `.pattern` | keyword 16/600 accent + slot chip («+ V-ing») 13 muted on blk2 |
| ConstructionCard / ConstructionDetail | Block + Pattern | meaning, LadderDots + «Ступень n из 8 · stage name», example inset |
| HintPanel / Hint | Block / `.hint` | hidden by default with «Показать подсказку» (logged as hint); Hint line = blk2 radius 12 with icon 18 accent |
| SessionQueue | Block + Row.det | done rows with StatusWord, current with accent lead and «Сейчас» |
| ReviewPanel | `.verdict .ans .diff .variants .grade` | verdict 16/600 with 28 round icon (pos / accent / neg soft); Diff: del = neg on neg-soft struck, ins = pos on pos-soft 600; GradeBar 4 x 56 buttons with next review in 11; ErrorTagPicker = Chips |
| AudioPlayer / BigPlay | `.player .play .scrub` | play 44 round (primary = peach), xl 72; track 4 px, times 12 |
| Waveform | `.wave` | bars, played part ink, rest muted, 56 high |
| Recorder | `.recbox .recbtn .reclevel` | time 44/600, level bars, state word (Идёт запись = neg dot), record button 76 (red dot → rounded square), Pause / Stop as Button.m beside it; take state shows time + «Запись готова»; denied = warn Hint + «Повторить» |
| TakeActions | `.btns.wrap` | Сохранить (primary), Записать заново, Скачать, Поделиться (Web Share with files, download fallback) |
| PitchChart | `.chartbox .chart` | drawn at the box's real width; semitone grid −6 / 0 / +6 / +12 and seconds, 11 px labels; reference = muted dashed 1.5, you = chart line 1.8; gaps where unvoiced |
| BarChart | `.chart .cb` | minutes per day, ticks 0 / 30 / 60, days under goal in line grey |
| Sparkline / IndicatorRow | `.spark` `.ind` | 62 x 24 line; row: name + description | value 16/600 + delta (pos / neg / muted) | spark |
| LadderDots / LadderBar | `.lad` `.ladbar .ladleg` | 8 squares 8 px (done muted, current peach); stacked bar of 8 stages grey → green + legend with counts |
| MeasureGrid / NotMeasuredList | `.ms` | 2 columns, value 16/600 + unit 13 muted + label 12; NotMeasured rows = info icon, what + reason |
| CodeBox / DropZone / UsageBar | `.code .drop .usage` | prompt text mono 13 scroll 240; dashed 1.5 drop 96; stacked 12 px usage bar |
| Card / Dialog | `.card .dim` | opaque, radius 22; head (title + ⋯ / ×), body, foot (main + quiet); phone = bottom card, split = right half, wide = 520 centred; dialog 360 centred; Back / Escape / tap on dim close it (one history step) |
| Toast | `.toast` | capsule radius 18 over the bar, what happened + «Отменить»; springs up 24 px |

## Behaviour the build must keep

- Back = one step: every screen and layer is a history entry; tab hops and task-to-task moves replace; a reload with no history goes ‹ to the parent (`parent` in `screens.js`). Back with an unchecked typed answer asks «Выйти из сессии?» (Остаться / Выйти); progress is saved after every task.
- One primary (peach) per screen; accent only for the primary, current nav, due counts, the current task and the construction keyword.
- Nothing shows a 0-100 score or invented percent; voice values always carry units; unmeasured values say why.
- Motion (motion.md 3.0): bubble .45 s spring, blocks blur in 60 ms apart on page change, card rises, toast springs, press .95; all off with «Меньше анимации» or the system's reduced motion.
