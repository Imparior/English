/* English Trainer mockup: shared components. Each function returns an HTML string.
   Component names match SCREENS.md; build stages make one React component per name. */
(function () {
  'use strict';
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  // ---------- icons (stroke 1.8, 24 grid) ----------
  const P = {
    today: '<path d="M4 10.5 12 4l8 6.5V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
    stats: '<path d="M5 20V11M12 20V5M19 20v-6"/>',
    library: '<path d="M5 4.5h4.5a2.5 2.5 0 0 1 2.5 2.5v13a2 2 0 0 0-2-2H5zM19 4.5h-4.5A2.5 2.5 0 0 0 12 7v13a2 2 0 0 1 2-2h5z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>',
    lab: '<path d="M3 12h2.5l2-6 3.5 13 3-10 2 5H21"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    back: '<path d="M15 5l-7 7 7 7"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    chev: '<path d="M9 6l6 6-6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    play: '<path d="M8 5.5v13l10.5-6.5z" fill="currentColor" stroke="none"/>',
    pause: '<path d="M8 5v14M16 5v14" stroke-width="3"/>',
    stop: '<rect x="6.5" y="6.5" width="11" height="11" rx="2" fill="currentColor" stroke="none"/>',
    redo: '<path d="M4 12a8 8 0 1 0 2.4-5.7L4 8.5M4 4v4.5h4.5"/>',
    share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6"/>',
    download: '<path d="M12 4v11M8 11l4 4 4-4M5 19h14"/>',
    upload: '<path d="M12 15V4M8 8l4-4 4 4M5 19h14"/>',
    check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
    x: '<path d="M7 7l10 10M17 7 7 17"/>',
    tilde: '<path d="M5 13c2-3 4-3 7 0s5 3 7 0"/>',
    bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
    ear: '<path d="M7 9a5 5 0 0 1 10 0c0 3-3 4-3 7a3 3 0 0 1-5.5 1.7M10 9.5a2 2 0 0 1 4 0"/>',
    book: '<path d="M6 4h11a1 1 0 0 1 1 1v15H7a2 2 0 0 1 0-4h11M6 4a2 2 0 0 0-2 2v12"/>',
    pen: '<path d="M4 20l4-1 11-11-3-3L5 16zM14 6l3 3"/>',
    blocks: '<rect x="3.5" y="5" width="7" height="5" rx="1.5"/><rect x="13.5" y="5" width="7" height="5" rx="1.5"/><rect x="3.5" y="14" width="17" height="5" rx="1.5"/>',
    swap: '<path d="M7 7h11l-3-3M17 17H6l3 3"/>',
    speak: '<path d="M4 9.5h3l4-3.5v12l-4-3.5H4zM15 9a4 4 0 0 1 0 6M17.5 6.5a7.5 7.5 0 0 1 0 11"/>',
    bolt: '<path d="M13 3 5 13.5h6L10 21l8-10.5h-6z"/>',
    chat: '<path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3.5V16H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/>',
    flame: '<path d="M12 21c3.9 0 6.5-2.6 6.5-6.2 0-3.6-2.6-5.6-3.6-8.8-.4 1.8-1.3 3-2.4 3.6.1-2.8-1.2-5.6-3.5-6.6.3 3.2-1.6 5.2-2.8 7A7 7 0 0 0 5.5 14.8C5.5 18.4 8.1 21 12 21z"/>',
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
    spark: '<path d="M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9zM18.5 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
    archive: '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1"/><path d="M5 9v9.5a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V9M10 13h4"/>',
    disk: '<ellipse cx="12" cy="6" rx="7.5" ry="2.5"/><path d="M4.5 6v12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5V6M4.5 12c0 1.4 3.4 2.5 7.5 2.5s7.5-1.1 7.5-2.5"/>',
    copy: '<rect x="8.5" y="8.5" width="11" height="11" rx="2"/><path d="M15.5 8.5V6a1.5 1.5 0 0 0-1.5-1.5H6A1.5 1.5 0 0 0 4.5 6v8A1.5 1.5 0 0 0 6 15.5h2.5"/>',
    more: '<circle cx="6" cy="12" r="1.3" fill="currentColor"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><circle cx="18" cy="12" r="1.3" fill="currentColor"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/>',
    trash: '<path d="M5 7h14M10 7V5h4v2M7 7l1 12.5h8L17 7"/>',
    warn: '<path d="M12 4 2.8 19.5h18.4zM12 10v4.5M12 17.2v.1"/>',
    info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8v.1"/>',
    file: '<path d="M7 3.5h7l4 4V20a.5.5 0 0 1-.5.5h-10A.5.5 0 0 1 6.5 20V4a.5.5 0 0 1 .5-.5zM14 3.5V8h4"/>',
    refresh: '<path d="M20 12a8 8 0 0 1-14.3 4.9M4 12a8 8 0 0 1 14.3-4.9M18.5 3v4.5H14M5.5 21v-4.5H10"/>',
    eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    weak: '<path d="M4 18l5-5 3.5 3.5L20 9M20 9v5M20 9h-5"/>',
    queue: '<path d="M5 6.5h14M5 12h14M5 17.5h9"/>',
  };
  const icon = (n, extra = '') => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${P[n] || ''}</svg>`;

  // ---------- seeded random for stable demo pictures ----------
  const rnd = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

  // ---------- numbers and dates (Russian: decimal comma, thin space thousands, 24 h) ----------
  const num = (n, d = 0) => n.toFixed(d).replace('.', ',').replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
  const plural = (n, one, few, many) => { const a = Math.abs(n) % 100, b = a % 10; return a > 10 && a < 20 ? many : b === 1 ? one : b > 1 && b < 5 ? few : many; };
  const minus = (s) => String(s).replace(/^-/, '−');

  // ---------- atoms ----------
  const btn = (label, o = {}) => `<button class="btn ${o.cls || ''}" ${o.go ? `data-go="${o.go}"` : ''} ${o.rep ? `data-rep="${o.rep}"` : ''} ${o.act ? `data-act="${o.act}"` : ''} ${o.dis ? 'disabled' : ''} ${o.title ? `title="${esc(o.title)}"` : ''}>${o.icon ? icon(o.icon) : ''}${label ? `<span>${label}</span>` : ''}</button>`;
  const ib = (name, label, o = {}) => `<button class="ib ${o.cls || ''}" aria-label="${esc(label)}" title="${esc(label)}" ${o.go ? `data-go="${o.go}"` : ''} ${o.act ? `data-act="${o.act}"` : ''}>${icon(name)}</button>`;
  const seg = (items, picked, o = {}) => `<div class="seg ${o.cls || ''}" role="group" ${o.name ? `data-seg="${o.name}"` : ''} ${o.label ? `aria-label="${esc(o.label)}"` : ''}><i class="bub"></i>${items.map((it) => {
    const [v, l] = Array.isArray(it) ? it : [it, it];
    return `<button aria-pressed="${String(v) === String(picked)}" data-v="${v}">${l}</button>`;
  }).join('')}</div>`;
  const capsule = (items, picked, name = '') => `<div class="capsule" role="group" data-capsule="${name}">${items.map((it) => {
    const [v, l] = Array.isArray(it) ? it : [it, it];
    return `<button aria-pressed="${String(v) === String(picked)}" data-v="${v}">${l}</button>`;
  }).join('')}</div>`;
  const chip = (label, on = false, count) => `<button class="chip" data-toggle aria-pressed="${on}">${label}${count != null ? ` <small>${count}</small>` : ''}</button>`;
  const st = (kind, word) => `<span class="st ${kind}"><i class="dot"></i>${word}</span>`;
  const sw = (on) => `<span class="sw ${on ? 'on' : ''}" aria-hidden="true"></span>`;

  // Block: tinted film with a CAPS head NAME · total · count and a quiet action
  const block = (head, body, o = {}) => `<section class="blk ${o.cls || ''}" ${o.id ? `id="${o.id}"` : ''}>${head ? `<div class="bh"><span class="caps">${head}</span>${o.act ? `<button class="act" data-go="${o.act[1]}">${o.act[0]}${icon('chev')}</button>` : ''}</div>` : ''}${body}</section>`;
  const bb = (html, cls = '') => `<div class="bb ${cls}">${html}</div>`;

  // Row: lead | title / sub | value / sub | chevron
  const row = (o) => {
    const tag = o.go || o.act || o.toggle ? 'button' : 'div';
    return `<${tag} class="r ${o.cls || ''}" ${o.go ? `data-go="${o.go}"` : ''} ${o.act ? `data-act="${o.act}"` : ''} ${o.toggle ? 'data-swrow' : ''} ${o.cur ? 'aria-current="true"' : ''}>`
      + (o.lead ? `<span class="lead ${o.leadCls || ''}">${o.lead.startsWith('<') ? o.lead : icon(o.lead)}</span>` : '')
      + `<span class="tx"><span class="t ${o.wrap ? 'w' : ''}">${o.t}</span>${o.s ? `<span class="s">${o.s}</span>` : ''}</span>`
      + (o.right ? o.right : '')
      + (o.v != null || o.vs ? `<span class="v">${o.v != null ? `<b>${o.v}</b>` : ''}${o.vs ? `<span>${o.vs}</span>` : ''}</span>` : '')
      + (o.sw != null ? sw(o.sw) : '')
      + ((o.go || o.chev) && !o.noChev ? icon('chev', 'class="chev"') : '')
      + `</${tag}>`;
  };
  const rows = (arr) => `<div class="rows">${arr.join('')}</div>`;

  // ---------- charts: drawn at the box's real width (re-drawn on resize), so 11 px axis text stays 11 px ----------
  let CH = {}, chN = 0;
  const chartBox = (fn, label) => { const k = 'c' + (++chN); CH[k] = fn; return `<div class="chartbox" data-ch="${k}" role="img" aria-label="${label}"></div>`; };
  const resetCharts = () => { CH = {}; };
  const fillCharts = (root) => root.querySelectorAll('.chartbox').forEach((el) => { const f = CH[el.dataset.ch]; const w = Math.round(el.clientWidth); if (f && w && el._w !== w) { el._w = w; el.innerHTML = f(w); } });
  function spark(vals, w = 62, h = 24) {
    let mn = Math.min(...vals), mx = Math.max(...vals);
    const span = Math.max(mx - mn, Math.abs(mx) * 0.2 || 1); mn -= (span - (mx - mn)) / 2; mx = mn + span;
    const k = (h - 4) / span;
    const pts = vals.map((v, i) => `${(i * (w / (vals.length - 1))).toFixed(1)},${(h - 2 - (v - mn) * k).toFixed(1)}`).join(' ');
    return `<svg class="spark" viewBox="0 0 ${w} ${h}" aria-hidden="true"><polyline class="ln" points="${pts}" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
  }
  // Waveform: bars, the played part in ink
  function wave(seed, n = 64, played = 0.35) {
    const r = rnd(seed); let out = '';
    for (let i = 0; i < n; i++) {
      const env = Math.sin(Math.PI * (i / n)) * 0.7 + 0.3;
      const gap = (i > n * 0.42 && i < n * 0.48) ? 0.08 : 1; // a pause
      const hgt = Math.max(2, Math.round(52 * env * gap * (0.35 + r() * 0.65)));
      out += `<rect class="${i / n < played ? 'on' : ''}" x="${i * (600 / n) + 1}" y="${28 - hgt / 2}" width="${600 / n - 3}" height="${hgt}" rx="1.5"/>`;
    }
    return `<svg class="wave" viewBox="0 0 600 56" preserveAspectRatio="none" aria-hidden="true">${out}</svg>`;
  }
  // Pitch contour in semitones re the speaker's median; reference dashed, yours solid; gaps where unvoiced
  const pitch = (ref, you, o = {}) => chartBox((W) => pitchSvg(ref, you, o, W), 'Мелодия речи: эталон и ты, полутона');
  function pitchSvg(ref, you, o, W) {
    const H = o.h || 180, L = 30, B = 22, T = 8;
    const ticks = [-6, 0, 6, 12], lo = -8, hi = 13;
    const y = (st) => T + (H - T - B) * (1 - (st - lo) / (hi - lo));
    const x = (i, n) => L + (W - L - 6) * (i / (n - 1));
    const path = (arr) => { let d = '', pen = false; arr.forEach((v, i) => { if (v == null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x(i, arr.length).toFixed(1)},${y(v).toFixed(1)}`; pen = true; }); return d; };
    let g = ticks.map((t) => `<line class="grid" x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${minus(t > 0 ? '+' + t : t)}</text>`).join('');
    const secs = o.secs || 3.2;
    for (let s = 0; s <= Math.floor(secs); s++) { const xx = L + (W - L - 6) * (s / secs); g += `<text class="axis" x="${xx}" y="${H - 6}" text-anchor="middle">${s} с</text>`; }
    return `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${g}${ref ? `<path class="ref" d="${path(ref)}"/>` : ''}${you ? `<path class="ln" d="${path(you)}"/>` : ''}</svg>`;
  }
  // Day bars (minutes); the quiet days in line grey; round ticks
  const bars = (vals, labels, o = {}) => chartBox((W) => barsSvg(vals, labels, o, W), o.label || 'График');
  function barsSvg(vals, labels, o, W) {
    const H = o.h || 150, L = 26, B = 20, T = 6, mx = o.max || 30;
    const y = (v) => T + (H - T - B) * (1 - v / mx);
    const bw = (W - L) / vals.length;
    let g = (o.ticks || [0, 15, 30]).map((t) => `<line class="grid" x1="${L}" x2="${W}" y1="${y(t)}" y2="${y(t)}"/><text class="axis" x="${L - 6}" y="${y(t) + 4}" text-anchor="end">${t}</text>`).join('');
    vals.forEach((v, i) => {
      const h = Math.max(v ? 3 : 0, (H - T - B) * v / mx);
      g += `<rect class="cb ${o.goal && v < o.goal ? 'q' : ''}" x="${L + i * bw + bw * 0.18}" y="${H - B - h}" width="${bw * 0.64}" height="${h}" rx="2"/>`;
      if (labels[i]) g += `<text class="axis" x="${L + i * bw + bw / 2}" y="${H - 5}" text-anchor="middle">${labels[i]}</text>`;
    });
    return `<svg class="chart" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" aria-hidden="true">${g}</svg>`;
  }

  // ---------- composite components ----------
  const ladder = (stage, now) => `<span class="lad" title="Ступень ${stage} из 8">${Array.from({ length: 8 }, (_, i) => `<i class="${i < stage ? (i === stage - 1 && now ? 'now' : 'on') : ''}"></i>`).join('')}</span>`;
  const player = (o = {}) => `<div class="player">${`<button class="play ${o.primary ? 'p' : ''}" data-act="play" aria-label="Слушать">${icon(o.playing ? 'pause' : 'play')}</button>`}<div class="scrub"><div class="tr"><i style="width:${(o.at || 0) * 100}%"></i></div><div class="tm"><span>${o.t0 || '0:00'}</span><span>${o.t1 || '0:04'}</span></div></div>${o.after || ''}</div>`;
  const speedSeg = (v = '1') => seg([['0.6', '0,6'], ['0.75', '0,75'], ['0.9', '0,9'], ['1', '1'], ['1.15', '1,15']], v, { name: 'speed', label: 'Скорость' });

  window.UI = { fillCharts, resetCharts, plural, esc, icon, rnd, num, minus, btn, ib, seg, capsule, chip, st, sw, block, bb, row, rows, spark, wave, pitch, bars, ladder, player, speedSeg };
})();
