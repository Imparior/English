# English Trainer: design mockup of all screens (stage 4)

A working HTML mockup, not pictures: plain HTML / CSS / JS, no build, opens from `file://`. Every screen of v1, every state, light and dark, phone (Fold folded), Fold unfolded, tablet and desktop. UI build stages (7, 8, 9) build the real screens from it; the screen list, states, data and component names are in `SCREENS.md`.

## Open it

Open `design/mockup/index.html` in Chrome. The dark strip on top is the mockup toolbar (not part of the app):

- **Экран**: every screen and state.
- **Тема**: Светлая / Тёмная / Авто (Авто follows the system; the app's Settings has the same switch).
- **Размер**: Окно (your window) · Узкий 360 · Fold сложен 412 · Fold раскрыт 750 · Планшет 1024 · Десктоп 1440 · Монитор 3440. A forced size draws the app in a box of that size.
- **Новая версия**: shows the update banner on every screen.
- **‹ Назад**: the same as the app's Back.

Query params (before `#`): `theme=light|dark|auto`, `frame=auto|narrow|folded|unfolded|tablet|desktop|wide`, `update=1`, `chrome=0` (hide the toolbar), `shot=1` (no toolbar, no motion). Route after `#`: `#/<screen>?s=<state>`, for example `index.html?theme=dark&frame=folded#/train-b?s=self`.

Things react: time picker, segmented controls, chips, error tags, self-grade, meaning blocks, word tiles, switches, recorder states, toasts with «Отменить». Back = one step everywhere (browser Back, the app's ‹, Escape on a dialog); a deep link or reload goes ‹ to the screen's parent.

## Files

| File | What |
|---|---|
| `index.html` | Entry |
| `tokens.css` | GENERATED from brain `design/tokens.json` (`ui3`, Look 3.0) by `tools/gen-tokens.cjs`; never edit by hand |
| `app.css` | Shell, layout modes, every component's look |
| `ui.js` | Shared components (functions that return HTML), icons, charts |
| `data.js` | Demo data shaped like `docs/ARCHITECTURE.md` |
| `screens.js` | Every screen and its states |
| `app.js` | Router (Back = one step), shell, theme, frames, mockup toolbar |
| `fonts/` | Inter Tight variable woff2 (latin, latin-ext, cyrillic), copied from brain `modules/code/imparior/packages/ui/v3/fonts/` |
| `shots/` | Screenshots: `folded/` every screen x state light + dark (412x915 x2), `unfolded/` 750x734 x2, `tablet/` 1024x768 x2, `desktop/` 3440x1440 x1 |
| `tools/` | `gen-tokens.cjs` (`--check`), `check.cjs` (geometry), `back.cjs` (Back = one step), `shots.cjs`, `compress.py`, `shot-one.cjs` |

## Checks

```
node design/mockup/tools/gen-tokens.cjs --check     # tokens.css matches brain tokens.json
node design/mockup/tools/check.cjs                  # every screen x state at 360, 412, 750, 1024, 1440, 3440: 0 problems
node design/mockup/tools/back.cjs                   # Back = one step
node design/mockup/tools/shots.cjs && python3 design/mockup/tools/compress.py
```

`check.cjs` measures: no sideways scroll, nothing past the viewport, labels centered in their control (<= 1 px) and not clipped, control heights on the 28 / 32 / 40 scale, a 44 px touch target on every control, rows >= 44 px and never wider than 880 px, no block content wider than its block. It needs Playwright with Chromium (`require('playwright')`).

## Design decisions to confirm with Viktor

1. **Painted glass, no blur.** Brain `glass.md` section 0: Imparior cut liquid glass (lag in Android WebView) and its plain look paints the glass: opaque floating parts (bottom bar, sidebar, cards, toasts) with a painted sheen, soft peach and green light painted once behind the page, content blocks as the tinted film. Whether new apps follow Imparior's plain look is still open in brain; this mockup follows it because the app is a PWA on his Fold. No Glass / Flat switch.
2. **Theme Light / Dark / Auto** as asked for this app and as `interaction.md` says; Look 3.0 in `foundations.md` says "No Theme Auto" for Imparior. Dark = Graphite, Light = Light; Rose is not offered.
3. **Sizes.** Fold folded is checked at brain's 412x915 (the Fold 7 cover) and also at 360; unfolded at brain's 750x734; tablet 1024x768; desktop 1440x900 and 3440x1440. Layout by the app's width: page < 600, split 600-1279, wide >= 1280, no bottom bar from 900 (rail 64 to 1279, sidebar 240 from 1280).
4. **No lion.** The sidebar mark is a placeholder «En»; no launch or update animation. Brain says every app carries the copper lion: needs his word for this app.
5. **No Edit layout on boards.** Brain asks for rearrangeable boards with Reset layout; this mockup has fixed boards (Home, Stats). Add it in the build stage if Viktor wants it.
6. **Russian UI copy** follows `copy.md` rules in Russian: sentence case, verbs on buttons, no «пожалуйста», no «!», decimal comma (`1,8 с`), 24 h time, dates `15 дек` / `Пн, 15 дек`, true minus (`−1`), Undo = «Отменить».
7. **Self-grade labels** (Неверно / С ошибкой / Почти / Верно = result 0..3) with the next review under each; the interval text comes from the engine (stage 5).
8. **7 indicators** read as: Понимание (read + listen), Письменно (produce), Речь (speak), Грамматика, Скорость, Без подсказок, Удержание. Values are counts from check and delayed attempts only ("41 из 48"), never invented percentages.
