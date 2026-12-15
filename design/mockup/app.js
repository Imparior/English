/* English Trainer mockup: router (Back = one step), shell (sidebar / rail / bottom bar), theme, frames, mockup toolbar.
   Query params (before #): theme=light|dark|auto · frame=auto|narrow|folded|unfolded|tablet|desktop|wide · chrome=0 · update=1 · shot=1
   Route: #/<screen>?s=<state>  (e.g. index.html?theme=dark&frame=folded#/train-b?s=self) */
(function () {
  'use strict';
  const U = window.UI, S = window.SCREENS, $ = (q, el = document) => el.querySelector(q);
  const qp = new URLSearchParams(location.search);
  const FRAMES = { auto: null, narrow: [360, 780], folded: [412, 915], unfolded: [750, 734], tablet: [1024, 768], desktop: [1440, 900], wide: [3440, 1440] };
  const FRAME_NAMES = { auto: 'Окно', narrow: 'Узкий 360', folded: 'Fold сложен 412', unfolded: 'Fold раскрыт 750', tablet: 'Планшет 1024', desktop: 'Десктоп 1440', wide: 'Монитор 3440' };
  const TABS = [['home', 'today', 'Сегодня'], ['stats', 'stats', 'Статистика'], ['library', 'library', 'Библиотека'], ['record', 'mic', 'Голос']];
  const SIDE_MORE = [['weak', 'weak', 'Слабые места', '5'], ['ai', 'spark', 'Практика с ChatGPT'], ['lab', 'lab', 'Лаборатория']];
  const SIDE_DATA = [['settings', 'gear', 'Настройки'], ['backup', 'archive', 'Резервная копия'], ['storage', 'disk', 'Хранилище']];

  const APP = (window.APP = { themePref: qp.get('theme') || localStorage.getItem('et-theme') || 'auto', frame: qp.get('frame') || 'auto', update: qp.get('update') === '1' });
  const root = document.documentElement;
  if (qp.get('chrome') === '0' || qp.get('shot') === '1') root.dataset.chrome = '0';
  if (qp.get('shot') === '1') root.dataset.shot = '1';

  // ---------- theme: light / dark / auto (auto follows the system) ----------
  const mq = matchMedia('(prefers-color-scheme: dark)');
  function applyTheme() { root.dataset.pal = APP.themePref === 'dark' || (APP.themePref === 'auto' && mq.matches) ? 'graphite' : 'light'; }
  mq.addEventListener('change', applyTheme);
  applyTheme();

  // ---------- frame ----------
  function applyFrame() {
    root.dataset.frame = APP.frame;
    const f = FRAMES[APP.frame], stage = $('#stage');
    if (f) { stage.style.setProperty('--fw', f[0] + 'px'); stage.style.setProperty('--fh', f[1] + 'px'); stage.style.setProperty('--vh', f[1] + 'px'); }
    else { stage.style.removeProperty('--fw'); stage.style.removeProperty('--fh'); stage.style.setProperty('--vh', (innerHeight - (root.dataset.chrome === '0' ? 0 : 44)) + 'px'); }
  }
  addEventListener('resize', () => { if (APP.frame === 'auto') applyFrame(); placeBubbles(); });

  // ---------- route ----------
  function parse() {
    const h = location.hash.replace(/^#\/?/, '') || 'home';
    const [id, q = ''] = h.split('?');
    const p = new URLSearchParams(q);
    const scr = S[id] ? id : 'home';
    const states = S[scr].states.map((x) => x[0]);
    return { id: scr, s: states.includes(p.get('s')) ? p.get('s') : states[0], p };
  }
  const depth = () => (history.state && history.state.d) || 0;
  function go(to, replace) {
    const url = location.pathname + location.search + '#/' + to;
    if (replace) history.replaceState({ d: depth() }, '', url); else history.pushState({ d: depth() + 1 }, '', url);
    render(true);
  }
  // Back = one step: the browser's own history when we have pushed, else the screen's parent (deep link, reload)
  function back() {
    if (depth() > 0) history.back();
    else { const r = parse(); const scr = S[r.id]; const st0 = scr.states[0][0]; go(r.s !== st0 && !scr.tab ? r.id : (scr.parent || 'home'), true); }
  }
  addEventListener('popstate', () => render(true));

  // ---------- shell ----------
  // the tab a nested page belongs to: walk up the parents
  function tabOf(id) { let k = id, n = 0; while (k && S[k] && !S[k].tab && n++ < 5) k = S[k].parent; return (S[k] && S[k].tab) || ''; }
  function sideNav(cur) {
    const tab = tabOf(cur), inSide = [...TABS, ...SIDE_MORE, ...SIDE_DATA].some((x) => x[0] === cur);
    const item = ([id, ic, label, n]) => `<button class="nav-i" data-go="${id}" ${id === cur || (!inSide && id === tab) ? 'aria-current="page"' : ''} title="${label}">${U.icon(ic)}<span class="t">${label}</span>${n ? `<span class="n">${n}</span>` : ''}</button>`;
    return `<aside class="side" aria-label="Разделы"><div class="brand"><span class="mark">En</span><span>English</span></div>${TABS.map(item).join('')}<span class="cap caps">Практика</span>${SIDE_MORE.map(item).join('')}<span class="grow"></span>${SIDE_DATA.map(item).join('')}</aside>`;
  }
  function bottomBar(cur) {
    return `<nav class="bar" aria-label="Разделы">${TABS.map(([id, ic, label]) => `<button data-go="${id}" data-rep-tab aria-label="${label}" title="${label}" ${id === cur ? 'aria-current="page"' : ''}>${U.icon(ic)}${id === 'home' ? '<span class="badge">14</span>' : ''}</button>`).join('')}</nav>`;
  }

  let lastKey = '';
  function render(animate) {
    const r = parse(), scr = S[r.id];
    const key = r.id + '?' + r.s;
    const app = $('#app');
    const scrollEl = APP.frame === 'auto' ? document.scrollingElement : app;
    const same = key === lastKey;
    const pos = scrollEl.scrollTop;
    scr._split = true;
    const upd = APP.update ? `<button class="upd" data-act="update"><i class="dot"></i>Новая версия 0.4.1<span class="go">Обновить</span></button>` : '';
    U.resetCharts();
    const body = scr.body(r.s);
    const toast = scr.toast && scr.toast(r.s);
    app.innerHTML = `<div class="shell">${sideNav(r.id)}<div class="main">${upd}${scr.top(r.s)}<main class="page ${scr.flow ? 'flow' : ''}" data-screen="${r.id}" data-state="${r.s}">${body}</main>${scr.flow ? '' : bottomBar(tabOf(r.id))}</div></div>`
      + (scr.layer ? scr.layer(r.s) : '')
      + (toast ? `<div class="toast" role="status"><span>${toast[0]}</span>${toast[1] ? `<button class="btn q" data-act="undo">${toast[1]}</button>` : ''}</div>` : '');
    if (!animate || same || root.dataset.shot) app.querySelectorAll('.enter').forEach((e) => e.classList.remove('enter'));
    if (!same) scrollEl.scrollTop = 0; else scrollEl.scrollTop = pos;
    lastKey = key;
    document.title = `${scr.name} · English`;
    placeBubbles();
    U.fillCharts(app);
    syncDevbar(r);
  }

  // segmented bubble under the picked segment (M1)
  function placeBubbles() {
    document.querySelectorAll('.seg').forEach((sg) => {
      const b = sg.querySelector('button[aria-pressed="true"]'), bub = sg.querySelector('.bub');
      if (!b || !bub) { if (bub) bub.style.opacity = 0; return; }
      bub.style.opacity = 1; bub.style.width = b.offsetWidth + 'px'; bub.style.transform = `translateX(${b.offsetLeft}px)`;
    });
  }
  new ResizeObserver(() => { placeBubbles(); U.fillCharts(document.getElementById('app')); }).observe(document.getElementById('app'));

  // ---------- toast ----------
  let tt;
  function toast(text) {
    const [msg, undo] = text.split(' · Отменить');
    $('.toast') && $('.toast').remove();
    $('#app').insertAdjacentHTML('beforeend', `<div class="toast" role="status"><span>${msg}</span>${undo !== undefined ? '<button class="btn q" data-act="undo">Отменить</button>' : ''}</div>`);
    clearTimeout(tt); tt = setTimeout(() => $('.toast') && $('.toast').remove(), 4000);
  }

  // ---------- events ----------
  document.addEventListener('click', (e) => {
    const t = e.target.closest('button, label, [data-go], [data-act]');
    if (!t || t.closest('#devbar')) return;
    if (t.disabled) return;
    if (t.dataset.go) { const r = parse(); const tabHop = t.hasAttribute('data-rep-tab') || (t.classList.contains('nav-i')); go(t.dataset.go, tabHop && S[r.id].tab ? true : false); return; }
    if (t.dataset.rep) { go(t.dataset.rep, true); return; }
    const act = t.dataset.act;
    if (act === 'back') return back();
    if (act === 'update') return toast('Обновление… страница перезагрузится');
    if (act === 'undo') return toast('Отменено');
    if (act && act.startsWith('toast:')) return toast(act.slice(6));
    if (act === 'play') { const sv = t.querySelector('svg'); if (sv && t.classList.contains('play')) sv.outerHTML = U.icon(sv.innerHTML.includes('M8 5v14') ? 'play' : 'pause'); return; }
    if (act === 'pick') { t.parentElement.querySelectorAll('.r').forEach((x) => x.removeAttribute('aria-current')); t.setAttribute('aria-current', 'true'); return; }
    if (t.hasAttribute('data-toggle') || t.hasAttribute('data-mb')) { t.setAttribute('aria-pressed', String(t.getAttribute('aria-pressed') !== 'true')); return; }
    if (t.hasAttribute('data-pick')) { t.parentElement.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === t))); const nb = $('.foot .btn.p[disabled]'); if (nb) { nb.disabled = false; nb.querySelector('span').textContent = 'Дальше'; nb.dataset.rep = 'train-c'; } return; }
    if (t.hasAttribute('data-swrow')) { t.querySelector('.sw') && t.querySelector('.sw').classList.toggle('on'); return; }
    if (t.classList.contains('tile') && t.closest('.tiles')) { t.classList.add('used'); $('.slot').insertAdjacentHTML('beforeend', `<button class="tile">${t.textContent}</button>`); return; }
    if (t.classList.contains('tile') && t.closest('.slot')) { const w = t.textContent; t.remove(); [...document.querySelectorAll('.tiles .tile.used')].find((x) => x.textContent === w)?.classList.remove('used'); return; }
    const sg = t.closest('.seg, .capsule');
    if (sg && t.dataset.v != null) {
      sg.querySelectorAll('button').forEach((x) => x.setAttribute('aria-pressed', String(x === t)));
      placeBubbles();
      const name = sg.dataset.seg || sg.dataset.capsule;
      if (name === 'theme') { APP.themePref = t.dataset.v; localStorage.setItem('et-theme', APP.themePref); applyTheme(); syncDevbar(parse()); }
      if (name === 'minutes') { S.home._m = t.dataset.v; go(t.dataset.v === '0' ? 'home?s=unlimited' : 'home?s=plan', true); }
      if (name === 'period') go('stats?s=' + (t.dataset.v === 'all' ? 'month' : t.dataset.v), true);
      if (name === 'ai') go('ai?s=' + t.dataset.v, true);
    }
  });
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && $('.card')) back(); });

  // ---------- mockup toolbar ----------
  function devbar() {
    const opts = Object.entries(S).map(([id, scr]) => `<optgroup label="${scr.name}">${scr.states.map(([sid, l]) => `<option value="${id}?s=${sid}">${scr.name} · ${l}</option>`).join('')}</optgroup>`).join('');
    const bar = document.createElement('div');
    bar.id = 'devbar';
    bar.innerHTML = `<b>Макет</b><label>Экран <select id="dv-scr">${opts}</select></label><label>Тема <select id="dv-th"><option value="light">Светлая</option><option value="dark">Тёмная</option><option value="auto">Авто</option></select></label><label>Размер <select id="dv-fr">${Object.entries(FRAME_NAMES).map(([k, v]) => `<option value="${k}">${v}</option>`).join('')}</select></label><label><input type="checkbox" id="dv-up"> Новая версия</label><button id="dv-back">‹ Назад</button>`;
    document.body.prepend(bar);
    $('#dv-scr').onchange = (e) => go(e.target.value);
    $('#dv-th').onchange = (e) => { APP.themePref = e.target.value; localStorage.setItem('et-theme', APP.themePref); applyTheme(); render(); };
    $('#dv-fr').onchange = (e) => { APP.frame = e.target.value; applyFrame(); render(); };
    $('#dv-up').onchange = (e) => { APP.update = e.target.checked; render(); };
    $('#dv-back').onclick = back;
  }
  function syncDevbar(r) {
    if (!$('#devbar')) return;
    $('#dv-scr').value = `${r.id}?s=${r.s}`; $('#dv-th').value = APP.themePref; $('#dv-fr').value = APP.frame; $('#dv-up').checked = APP.update;
  }

  devbar();
  applyFrame();
  if (!history.state) history.replaceState({ d: 0 }, '', location.href);
  render(true);
  document.fonts && document.fonts.ready.then(placeBubbles);
})();
