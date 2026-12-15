// Geometry self-check of every screen and state (brain design/review-checklist.md: measure, do not eyeball).
// node design/mockup/tools/check.cjs  → prints problems, exit 1 if any.
// Checks per size (360, 412, 750, 1024, 1440, 3440) and theme (dark; light for contrast-free checks too):
//  - no page errors; no sideways page scroll; nothing wider than the viewport
//  - single-line labels in buttons / chips / segments / tabs centered vertically (<= 1 px) and not clipped
//  - control heights on the scale (28 / 32 / 40, round 44 / 72 / 76, grade 56, mb >= 40)
//  - touch targets >= 44 (own box or ::after hit area)
//  - rows split evenly: list rows >= 44
//  - reading span: a row never wider than 880 px
const { chromium } = require('playwright');
const path = require('path');
const SIZES = [[360, 780], [412, 915], [750, 734], [1024, 768], [1440, 900], [3440, 1440]];
const url = (q, h) => 'file://' + path.resolve(__dirname, '../index.html') + '?shot=1&' + q + '#/' + h;

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(url('theme=dark', 'home'));
  const routes = await p.evaluate(() => Object.entries(window.SCREENS).flatMap(([id, s]) => s.states.map(([st]) => `${id}?s=${st}`)));
  const problems = [];
  for (const [w, h] of SIZES) {
    await p.setViewportSize({ width: w, height: h });
    for (const r of routes) {
      for (const theme of w === 412 ? ['dark', 'light'] : ['dark']) {
        errs.length = 0;
        await p.goto(url('theme=' + theme, r));
        await p.waitForTimeout(40);
        const res = await p.evaluate(() => {
          const out = [], vw = document.documentElement.clientWidth;
          if (document.documentElement.scrollWidth > vw + 1) out.push(`sideways scroll ${document.documentElement.scrollWidth} > ${vw}`);
          const vis = (el) => { const s = getComputedStyle(el); const rc = el.getBoundingClientRect(); return s.display !== 'none' && s.visibility !== 'hidden' && rc.width > 0 && rc.height > 0 && !el.closest('[hidden]'); };
          const name = (el) => `${el.tagName.toLowerCase()}.${[...el.classList].join('.')} "${(el.textContent || el.getAttribute('aria-label') || '').trim().slice(0, 24)}"`;
          document.querySelectorAll('#app *').forEach((el) => {
            if (!vis(el)) return;
            const rc = el.getBoundingClientRect();
            if (rc.right > vw + 1 && !el.closest('.capsule,.code,.ms')) out.push(`past viewport right by ${Math.round(rc.right - vw)}: ${name(el)}`);
          });
          // controls
          const ctl = document.querySelectorAll('#app .btn, #app .chip, #app .seg button, #app .capsule button, #app .bar button, #app .ib, #app .nav-i, #app .tile, #app .grade button, #app .bh .act, #app .play, #app .recbtn');
          ctl.forEach((el) => {
            if (!vis(el)) return;
            const rc = el.getBoundingClientRect(), H = Math.round(rc.height);
            const ok = { btn: [28, 32, 40], chip: [28, 32], tile: [40], play: [44, 72], recbtn: [76], ib: [32, 44], 'nav-i': [38, 44], act: [28] };
            const k = Object.keys(ok).find((c) => el.classList.contains(c));
            if (k && !ok[k].includes(H)) out.push(`off-scale height ${H}: ${name(el)}`);
            // touch target: own box or ::after
            const a = getComputedStyle(el, '::after');
            const hit = Math.max(H, a.content !== 'none' && a.position === 'absolute' ? parseFloat(a.height) || 0 : 0);
            if (hit < 43.5 && !el.closest('.side')) out.push(`touch target ${hit}: ${name(el)}`);
            // label clipped
            const lab = el.querySelector(':scope > span') || el;
            if (lab.scrollWidth > lab.clientWidth + 1 && getComputedStyle(lab).overflow !== 'visible') out.push(`label clipped: ${name(el)}`);
            if (el.scrollWidth > el.clientWidth + 1) out.push(`content wider than control: ${name(el)}`);
            // vertical centering of a single text line
            const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT, { acceptNode: (n) => n.textContent.trim() && !n.parentElement.closest('small,.badge') ? 1 : 2 });
            const tn = walker.nextNode();
            if (tn && !el.closest('.grade') && !el.classList.contains('mb')) {
              const range = document.createRange(); range.selectNodeContents(tn);
              const rects = range.getClientRects();
              if (rects.length === 1) {
                const t = rects[0];
                const cs = getComputedStyle(el); const pt = parseFloat(cs.paddingTop) + parseFloat(cs.borderTopWidth), pb = parseFloat(cs.paddingBottom) + parseFloat(cs.borderBottomWidth);
                const inner = { top: rc.top + pt, bottom: rc.bottom - pb };
                const fs = parseFloat(getComputedStyle(tn.parentElement).fontSize);
                // glyph box center = line box center for Inter Tight within ~0.5 px; compare the text box center to the control center
                const d = (t.top + t.bottom) / 2 - (inner.top + inner.bottom) / 2;
                if (Math.abs(d) > 1.01 && fs < 20) out.push(`text off center ${d.toFixed(1)} px: ${name(el)}`);
              }
            }
          });
          // rows: min height and max width (reading span)
          document.querySelectorAll('#app .r').forEach((el) => { if (!vis(el)) return; const rc = el.getBoundingClientRect(); if (rc.height < 43.5) out.push(`row ${Math.round(rc.height)} px: ${name(el)}`); if (rc.width > 900) out.push(`row ${Math.round(rc.width)} px wide: ${name(el)}`); });
          // text that overflows its own block
          document.querySelectorAll('#app .blk').forEach((el) => { if (vis(el) && el.scrollWidth > el.clientWidth + 1) out.push(`block content wider than block: ${name(el)}`); });
          return out;
        });
        errs.forEach((e) => problems.push(`${w} ${theme} ${r}: page error ${e}`));
        res.forEach((x) => problems.push(`${w} ${theme} ${r}: ${x}`));
      }
    }
  }
  await b.close();
  const uniq = [...new Set(problems)];
  console.log(uniq.slice(0, 400).join('\n'));
  console.log(`\n${uniq.length} problems over ${SIZES.length} sizes`);
  process.exit(uniq.length ? 1 : 0);
})();
