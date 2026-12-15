// Quick look: node tools/shot-one.cjs "<hash route>" <frame-w> <frame-h> <theme> <out.png>
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const [route = 'home', w = 412, h = 915, theme = 'dark', out = '/tmp/one.png'] = process.argv.slice(2);
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  const errs = []; p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  await p.goto('file://' + path.resolve(__dirname, '../index.html') + `?shot=1&theme=${theme}#/${route}`);
  await p.waitForTimeout(300);
  const hh = await p.evaluate(() => document.documentElement.scrollHeight); if (hh > +h) { await p.setViewportSize({ width: +w, height: hh }); await p.waitForTimeout(150); } await p.screenshot({ path: out });
  if (errs.length) console.log('ERRORS', errs);
  await b.close();
})();
