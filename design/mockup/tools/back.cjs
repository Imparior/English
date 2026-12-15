// Back = one step (brain interaction.md Navigation): browser Back and the in-app ‹ each go one step;
// a deep link or reload with no history goes to the screen's parent; a layer (dialog) is one step.
// node design/mockup/tools/back.cjs → exit 1 on a failure.
const { chromium } = require('playwright');
const path = require('path');
const base = 'file://' + path.resolve(__dirname, '../index.html') + '?shot=1&theme=dark';
const route = (p) => p.evaluate(() => location.hash.replace('#/', ''));
let fail = 0;
const expect = async (p, want, what) => { const got = await route(p); const ok = got === want; if (!ok) fail++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}: ${got}${ok ? '' : ` (want ${want})`}`); };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 412, height: 915 } });
  await p.goto(base + '#/home');
  await p.click('.bar [data-go="stats"]'); await expect(p, 'stats', 'tab hop replaces');
  await p.click('.bh .act[data-go="history"]'); await expect(p, 'history', 'open history');
  await p.click('.r[data-go="summary?s=past"]'); await expect(p, 'summary?s=past', 'open a session');
  await p.click('.top [data-act="back"]'); await expect(p, 'history', 'in-app ‹ = one step');
  await p.goBack(); await expect(p, 'stats', 'browser Back = one step');
  await p.goto(base + '#/train-b?s=typed');
  await p.goto(base + '#/train-b?s=discard'); // a reload with the dialog open: no history of ours
  await p.click('.card [data-act="back"]'); await expect(p, 'train-b', 'dialog closes to its screen after reload');
  await p.goto(base + '#/home');
  await p.click('[data-go="train-a"]'); await expect(p, 'train-a', 'start session');
  await p.click('.foot [data-rep="train-b"]'); await expect(p, 'train-b', 'next task replaces');
  await p.goBack(); await expect(p, 'home', 'Back leaves the session in one step (progress is saved)');
  await p.goto(base + '#/lab');
  await p.click('.top [data-act="back"]'); await expect(p, 'record', 'deep link ‹ goes to the parent');
  await b.close();
  console.log(fail ? `${fail} failed` : 'all ok');
  process.exit(fail ? 1 : 0);
})();
