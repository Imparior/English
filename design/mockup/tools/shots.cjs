// Screenshots of every screen and state into design/mockup/shots/.
// node design/mockup/tools/shots.cjs [filter]
//  folded/   412x915 (Fold 7 folded = phone), every screen x state, light + dark, deviceScaleFactor 2
//  unfolded/ 750x734 (Fold 7 unfolded), key screens, light + dark, x2
//  tablet/   1024x768, key screens, dark, x2
//  desktop/  3440x1440, key screens, light + dark, x1 (already 3440 wide)
// A screen taller than the device is shot whole (the viewport grows to the content, the bottom bar sits at the end);
// a state with an open card or dialog is shot at the device height.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');
const OUT = path.resolve(__dirname, '../shots');
const KEY = ['home?s=plan', 'diag?s=intro', 'train-a?s=marked', 'train-b?s=ask', 'train-b?s=self', 'train-c?s=built', 'train-e?s=review', 'train-f?s=review', 'train-g?s=review', 'train-h?s=review', 'summary?s=today', 'stats?s=week', 'library?s=list', 'record?s=take', 'lab?s=result', 'ai?s=export', 'settings?s=main'];
const SETS = [
  ['folded', 412, 915, 2, ['light', 'dark'], null],
  ['unfolded', 750, 734, 2, ['light', 'dark'], KEY],
  ['tablet', 1024, 768, 2, ['dark'], ['home?s=plan', 'train-b?s=self', 'stats?s=week', 'library?s=list']],
  ['desktop', 3440, 1440, 1, ['light', 'dark'], ['home?s=plan', 'train-b?s=self', 'train-f?s=review', 'stats?s=week', 'library?s=list', 'lab?s=result', 'record?s=take']],
];
const url = (theme, r, extra = '') => 'file://' + path.resolve(__dirname, '../index.html') + `?shot=1&theme=${theme}${extra}#/${r}`;

(async () => {
  const filter = process.argv[2] || '';
  const b = await chromium.launch();
  let n = 0;
  for (const [dir, w, h, dpr, themes, only] of SETS) {
    fs.mkdirSync(path.join(OUT, dir), { recursive: true });
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => console.error('page error', e.message));
    await p.goto(url('dark', 'home'));
    const routes = only || (await p.evaluate(() => Object.entries(window.SCREENS).flatMap(([id, s]) => s.states.map(([st]) => `${id}?s=${st}`))));
    for (const r of routes) {
      if (filter && !r.includes(filter)) continue;
      for (const theme of themes) {
        await p.setViewportSize({ width: w, height: h });
        await p.goto(url(theme, r));
        await p.evaluate(() => document.fonts.ready);
        await p.waitForTimeout(60);
        const tall = await p.evaluate(() => (document.querySelector('.card') ? 0 : document.documentElement.scrollHeight));
        if (tall > h) { await p.setViewportSize({ width: w, height: tall }); await p.waitForTimeout(60); }
        const file = path.join(OUT, dir, `${r.replace('?s=', '--')}-${theme}.png`);
        await p.screenshot({ path: file });
        n++;
      }
    }
    // the update banner, once per set (it shows on every screen)
    if (!filter && dir !== 'tablet') {
      await p.setViewportSize({ width: w, height: h });
      await p.goto(url('dark', 'home', '&update=1'));
      await p.waitForTimeout(60);
      await p.screenshot({ path: path.join(OUT, dir, 'update-banner--home-dark.png') });
      n++;
    }
    await ctx.close();
  }
  await b.close();
  console.log(`${n} shots in ${OUT}`);
})();
