/* English Trainer mockup: every screen and its states. A screen = { id, name, tab?, parent?, flow?, states, top(s), body(s), layer?(s), toast?(s) }.
   Routes: #/<id>?s=<state>. SCREENS.md lists the same ids, states, data and components. */
(function () {
  'use strict';
  const U = window.UI, D = window.DEMO;
  const { icon, btn, ib, seg, capsule, chip, st, block, bb, row, rows, spark, wave, pitch, bars, ladder, player, speedSeg, num } = U;
  const pat = (c) => `<span class="pattern"><span class="k">${c.pattern[0]}</span>${c.pattern[1] ? `<span class="v">${c.pattern[1]}</span>` : ''}</span>`;
  const patTxt = (c) => `${c.pattern[0]} ${c.pattern[1]}`.trim();
  const C = (id) => D.C.find((c) => c.id === id);

  // ---------- headers (TopBar) ----------
  const topRoot = (title, right = '', sub = '') => `<header class="top"><h1>${title}</h1>${sub ? `<span class="sub">${sub}</span>` : ''}<span class="sp"></span>${right}</header>`;
  const topBack = (title, right = '', sub = '') => `<header class="top has-back">${ib('back', 'Назад', { act: 'back', cls: 'ink' })}<h1>${title}</h1>${sub ? `<span class="sub">${sub}</span>` : ''}<span class="sp"></span>${right}</header>`;
  // SessionBar: close, progress segments, time left
  const topSession = (done, total, left = '12:40', closeLabel = 'Выйти из сессии') => `<header class="top has-back">${ib('close', closeLabel, { act: 'back', cls: 'ink' })}<div class="prog" role="progressbar" aria-valuenow="${done}" aria-valuemax="${total}" aria-label="Задание ${done + 1} из ${total}">${Array.from({ length: total }, (_, i) => `<i class="${i < done ? 'done' : i === done ? 'now' : ''}"></i>`).join('')}</div><span class="timer" title="Осталось">${left}</span></header>`;
  const gear = ib('gear', 'Настройки', { go: 'settings' });

  // ---------- shared pieces ----------
  const foot = (html) => `<div class="foot"><div class="btns">${html}</div></div>`;
  const hintBtn = (used) => `<button class="btn icon" data-go="${used}" aria-label="Подсказка" title="Подсказка">${icon('bulb')}</button>`;
  const modeHead = (m, help) => `<div class="modehead"><span class="caps">${D.modes[m].key} · ${D.modes[m].name}</span>${help ? `<span class="meta">${help}</span>` : ''}</div>`;
  const qBlock = (inner) => block(null, `<div class="task-q">${inner}</div>`);

  // ConstructionCard
  const conCard = (c, o = {}) => block(o.head || 'КОНСТРУКЦИЯ', bb(`${pat(c)}<p class="ru">${c.meaningRu}</p>${o.more ? `<p class="sec">${c.explainRu || ''}</p>` : ''}${o.ex ? `<div class="in"><p style="font-weight:500">${o.ex[0]}</p><p class="sec">${o.ex[1]}</p></div>` : ''}<div class="sec" style="display:flex;align-items:center;gap:8px">${ladder(c.stage, true)} Ступень ${c.stage} из 8 · ${D.stages[c.stage - 1].toLowerCase()}</div>`, 'tight'));
  // HintPanel (split/wide right pane before the check)
  const hintPanel = (mode, shown, c) => shown ? conCard(c, { head: 'ПОДСКАЗКА · ОТМЕЧЕНА В ПОПЫТКЕ' })
    : block('ПОДСКАЗКА', bb(`<p class="sec">Скрыта, чтобы проверка была честной. Если откроешь, попытка засчитается с подсказкой.</p><div class="btns" style="max-width:260px">${btn('Показать подсказку', { cls: 'm', icon: 'bulb', rep: `train-${mode}?s=hint` })}</div>`, 'tight'));
  // SessionQueue (wide right pane)
  const QCUR = { a: "I'd rather", b: 'used to', c: "it's worth", d: 'have + V3', e: 'end up', f: 'would you mind', g: 'used to', h: 'Работа' };
  const queue = (cur, mode) => {
    const q = [['e', 'had better', 'pos', 'Понял'], ['a', 'get + adj', 'pos', 'Понял'], ['b', 'be used to', 'acc', 'С подсказкой'], ['c', 'supposed to', 'pos', 'Верно'], ['d', 'there is', 'neg', 'Ошибка'], ['b', 'be used to', 'pos', 'Верно'], [mode, QCUR[mode]]].concat([['f', 'would you mind'], ['b', 'had better'], ['h', 'Работа'], ['a', 'supposed to'], ['g', 'used to']].filter((x) => x[0] !== mode).slice(0, 4));
    cur = 6;
    return block(`СЕССИЯ · ЗАДАНИЕ 7 ИЗ 18`, rows(q.map(([m, con, k, w], i) => row({ lead: D.modes[m].icon, leadCls: i === cur ? 'acc' : '', t: D.modes[m].name, s: con, right: i < cur ? st(k, w) : i === cur ? st('acc', 'Сейчас') : '', cls: 'det' }))));
  };
  // TaskLayout: the mode head runs over all panes so the panes share their top edge
  const taskPage = (o) => { const m = o.a.match(/^\s*(<div class="modehead">[\s\S]*?<\/div>)/); const head = m ? m[1] : ''; const a = m ? o.a.slice(m[0].length) : o.a; return `${head}<div class="panes"><div class="pane pane-a">${a}</div><div class="pane pane-b sticky ${o.bSplitOnly ? 'only-split' : ''}">${o.b || ''}</div><div class="pane pane-c">${queue(6, o.mode)}</div></div>${o.foot ? foot(o.foot) : ''}`; };

  // ReviewPanel: auto ok, or variants + diff + 4-button self grade + error tags
  const grade = (picked) => `<div class="grade" role="group" aria-label="Оценка">${[['0', 'Неверно', 'завтра'], ['1', 'С ошибкой', 'завтра'], ['2', 'Почти', 'через 3 дня'], ['3', 'Верно', 'через 7 дней']].map(([v, l, s]) => `<button data-pick aria-pressed="${v === picked}">${l}<small>${s}</small></button>`).join('')}</div>`;
  const tagsPick = (on = []) => `<div class="chips">${D.tags.map(([k, l]) => chip(l, on.includes(k))).join('')}</div>`;
  function review(kind, o) {
    if (kind === 'ok') return block(null, bb(`<div class="verdict ok"><span class="ic">${icon('check')}</span>Верно<span class="sp"></span></div>
      <div class="ans"><span class="lab">Твой ответ · засчитан автоматически</span><span class="txt">${o.yours}</span></div>
      ${o.variants ? `<div class="ans"><span class="lab">Так тоже верно</span><div class="variants">${o.variants.map((v) => `<div class="vr"><span>${v}</span></div>`).join('')}</div></div>` : ''}
      ${o.c ? `<div class="sec" style="display:flex;align-items:center;gap:8px">${ladder(o.c.stage + 1, true)} ${patTxt(o.c)} · ступень ${o.c.stage + 1} из 8 · проверка ${o.next || 'через 7 дней'}</div>` : ''}`, 'review'), { cls: 'rv' });
    return block(null, bb(`<div class="verdict mid"><span class="ic">${icon('tilde')}</span>Не совпало с вариантами</div>
      <div class="ans"><span class="lab">Твой ответ · отличия от ближайшего варианта</span><span class="txt diff">${o.diff}</span></div>
      <div class="ans"><span class="lab">Верные варианты</span><div class="variants">${o.variants.map((v, i) => `<div class="vr"><span class="meta">${i + 1}</span><span>${v}</span></div>`).join('')}</div></div>
      ${o.explain ? `<div class="hint">${icon('info')}<span>${o.explain}</span></div>` : ''}
      <div class="ans"><span class="lab">Оцени сам</span>${grade(o.picked)}</div>
      ${o.picked == null || +o.picked < 3 ? `<div class="ans"><span class="lab">Что не так · можно несколько</span>${tagsPick(o.tags || [])}</div>` : ''}`), { cls: 'rv' });
  }
  const B_DIFF = 'I used to <del>running</del> <ins>run</ins> every morning.';
  const B_VARS = ['I used to run every morning.', 'I used to go running every morning.', 'I used to jog every morning.'];

  // Recorder (the one voice capture control: record / pause / resume / stop; take: play, re-record, save, share)
  function recorder(state, o = {}) {
    const lv = (n, seed) => { const r = U.rnd(seed); return `<span class="reclevel" aria-hidden="true">${Array.from({ length: n }, () => `<i style="height:${4 + Math.round(r() * 22)}px"></i>`).join('')}</span>`; };
    if (state === 'denied') return `<div class="recbox"><div class="hint" style="width:100%">${icon('warn')}<span>Нет доступа к микрофону. Разреши его в настройках сайта и нажми «Повторить».</span></div>${btn('Повторить', { cls: 'p', icon: 'refresh', rep: 'record?s=idle' })}</div>`;
    if (state === 'take') return `<div class="recbox"><span class="rectime num">${o.time}</span>${st('pos', 'Запись готова')}</div>`;
    const rec = state === 'recording', paused = state === 'paused';
    const timeTxt = o.time || (rec ? '0:07' : paused ? '0:12' : '0:00');
    const stateTxt = rec ? st('neg', 'Идёт запись') : paused ? st('mut', 'Пауза') : `<span class="sec">${o.idleHint || 'Нажми, чтобы начать запись'}</span>`;
    const left = rec ? `<button class="btn m" data-rep="${o.base}=paused">${icon('pause')}<span>Пауза</span></button>` : paused ? `<button class="btn m" data-rep="${o.base}=recording">${icon('mic')}<span>Дальше</span></button>` : '';
    const right = rec || paused ? `<button class="btn m" data-rep="${o.base}=${o.stopTo || 'take'}">${icon('stop')}<span>Стоп</span></button>` : '';
    return `<div class="recbox"><span class="rectime num">${timeTxt}</span>${rec ? lv(28, 7) : paused ? lv(28, 7).replace(/reclevel/, 'reclevel" style="opacity:.4') : ''}${stateTxt}
      <div class="recrow"><span class="side-b">${left}</span><button class="recbtn ${rec ? 'on' : ''}" aria-label="${rec ? 'Остановить запись' : 'Начать запись'}" data-rep="${o.base}=${rec || paused ? (o.stopTo || 'take') : 'recording'}"><i></i></button><span class="side-b">${right}</span></div></div>`;
  }
  const takeActions = (base, o = {}) => `<div class="btns wrap">${btn('Сохранить', { cls: 'p', icon: 'check', rep: `${base}=saved` })}${btn('Записать заново', { icon: 'redo', rep: `${base}=idle` })}${btn('Скачать', { icon: 'download', act: 'toast:Файл english-2026-12-15-08-24.webm скачан' })}${btn('Поделиться', { icon: 'share', act: 'toast:Открыто меню «Поделиться»' })}</div>`;
  const measures = (list) => `<div class="ms">${list.map(([v, u, l, nm]) => `<div class="${nm ? 'nm' : ''}"><b>${v}${u ? `<small>${u}</small>` : ''}</b><span>${l}</span></div>`).join('')}</div>`;
  const notMeasured = (list) => rows(list.map(([t, why]) => row({ lead: 'info', t, s: why, cls: 'det' })));

  const S = {};

  // ======================= HOME =======================
  S.home = {
    name: 'Сегодня', tab: 'home',
    states: [['plan', 'План'], ['first', 'Первый запуск'], ['resume', 'Сессия не закончена'], ['done', 'План выполнен'], ['unlimited', 'Без лимита']],
    top: () => topRoot('Сегодня', `<span class="pill" title="Дней подряд">${icon('flame')}7</span>${gear}`, 'Пн, 15 дек'),
    body(s) {
      const mins = s === 'unlimited' ? 0 : +(this._m || 20);
      const scale = (x) => Math.max(1, Math.round(x * (mins || 30) / 30));
      const planRows = D.share.map(([n, ic, w, unit, cnt]) => `<div class="pl">${icon(ic)}<span>${n}${unit ? ` <span class="mut">· ${cnt} ${unit}</span>` : ''}</span><b>${s === 'unlimited' ? '' : scale(w) + ' мин'}</b></div>`).join('');
      const picker = seg([['5', '5'], ['10', '10'], ['20', '20'], ['30', '30'], ['60', '60'], ['0', '∞']], s === 'unlimited' ? '0' : String(mins || 20), { name: 'minutes', label: 'Время на сегодня' });
      let hero;
      if (s === 'first') hero = block('НАЧАЛО', bb(`<p class="title">Узнаем, с чего начать</p><p class="sec">Диагностика на 15–20 минут: чтение, слух, перевод и три короткие записи голоса. То, что ты уже знаешь, пропустим.</p><div class="btns">${btn('Пройти диагностику', { cls: 'p', go: 'diag' })}</div><div class="btns">${btn('Начать без неё', { cls: 'q', go: 'train-a' })}</div>`, 'tight'));
      else if (s === 'resume') hero = block('СЕССИЯ НЕ ЗАКОНЧЕНА', bb(`<div style="display:flex;align-items:baseline;gap:10px"><span class="kpi">7 из 18</span><span class="sec">осталось 12 мин</span></div><div class="prog" style="height:auto;padding:0">${Array.from({ length: 18 }, (_, i) => `<i class="${i < 7 ? 'done' : ''}"></i>`).join('')}</div><div class="btns">${btn('Начать заново', { go: 'train-a' })}${btn('Продолжить', { cls: 'p', go: 'train-g' })}</div>`, 'tight'));
      else if (s === 'done') hero = block('ПЛАН НА СЕГОДНЯ', bb(`<div class="verdict ok"><span class="ic">${icon('check')}</span>Выполнен · 21 мин · 18 заданий</div><p class="sec">Следующие повторения завтра: 9 карточек.</p><div class="btns">${btn('Итоги', { go: 'summary' })}${btn('Ещё 5 минут', { cls: 'p', go: 'train-b' })}</div>`, 'tight'));
      else hero = block(`ПЛАН НА СЕГОДНЯ · ${mins ? mins + ' мин' : 'без лимита'}`, bb(`${picker}<div class="plan">${planRows}</div>${s === 'unlimited' ? '<p class="meta">Задания идут по кругу, пока не остановишься. Прогресс сохраняется после каждого.</p>' : ''}<div class="btns">${btn(`Начать${mins ? ' · ' + mins + ' мин' : ''}`, { cls: 'p', go: 'train-a' })}</div>`, 'tight'), { id: 'plan' });
      const facts = block('СЕГОДНЯ', bb(`<div class="facts"><div class="fact"><b class="acc">14</b><span>к повторению</span></div><div class="fact"><b>7</b><span>дней подряд</span></div><div class="fact"><b>2</b><span>новые</span></div></div>
        <div class="week">${['Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс', 'Пн'].map((d, i) => `<span><i class="${i === 6 ? (s === 'done' ? 'on' : 'today') : 'on'}"></i>${d}</span>`).join('')}</div>`, 'tight'));
      const weak = block('СЛАБЫЕ МЕСТА · 3', rows([C('be-used-to'), C('supposed'), C('used-to')].map((c) => row({ t: patTxt(c), s: c.id === 'be-used-to' ? 'Путаешь с used to · 6 ошибок' : `${c.errors} ${U.plural(c.errors, 'ошибка', 'ошибки', 'ошибок')} · форма глагола`, go: `construction?id=${c.id}` }))), { act: ['Все', 'weak'] });
      const voice = block('ГОЛОС', rows([row({ lead: 'mic', t: 'Запись голоса', s: '4 записи · 2,8 МБ', go: 'record' }), row({ lead: 'lab', t: 'Голосовая лаборатория', s: 'Мелодия, темп, паузы', go: 'lab' }), row({ lead: 'spark', t: 'Практика с ChatGPT', s: 'Промпт и импорт отчёта', go: 'ai' })]));
      const last = block('ПОСЛЕДНЯЯ СЕССИЯ', rows([row({ t: 'Вс, 14 дек · 31 мин', s: '26 заданий · 19 без подсказки', go: 'summary?s=past' })]), { act: ['История', 'history'] });
      // desktop shows more: indicators and today's due list (wide only)
      const ind = block('ПОКАЗАТЕЛИ · 7 ДНЕЙ', `<div>${IND.slice(0, 4).map(([t, sub, v, k, d, sp]) => `<div class="ind"><span><span class="t">${t}</span><span class="s ${k}">${U.minus(d)}</span></span><span class="v"><b>${v}</b></span>${spark(sp)}</div>`).join('')}</div>`, { cls: 'wide-only', act: ['Статистика', 'stats'] });
      const due = block('К ПОВТОРЕНИЮ СЕГОДНЯ · 4', rows(D.C.filter((c) => c.due).map((c) => row({ t: patTxt(c), s: c.meaningRu, right: ladder(c.stage), go: `construction?id=${c.id}` }))), { cls: 'wide-only', act: ['Библиотека', 'library'] });
      return `<div class="board enter">${hero}${facts}${weak}${voice}${last}${ind}${due}</div>`;
    },
  };

  // ======================= DIAGNOSTIC =======================
  S.diag = {
    name: 'Диагностика', parent: 'home', flow: true,
    states: [['intro', 'Начало'], ['read', 'Чтение'], ['listen', 'Слух'], ['produce', 'Перевод'], ['voice', 'Голос'], ['result', 'Итог']],
    top(s) {
      if (s === 'intro' || s === 'result') return topBack('Диагностика');
      return topSession(s === 'voice' ? 1 : 3, s === 'voice' ? 3 : 12, { read: '17 мин', listen: '12 мин', produce: '7 мин', voice: '2 мин' }[s], 'Прервать диагностику');
    },
    body(s) {
      if (s === 'intro') return `<div class="panes two"><div class="pane pane-a">${block(null, bb(`<p class="title">15–20 минут, четыре части</p><p class="sec">Покажет, какие конструкции ты уже знаешь. Их обучение начнётся сразу с проверки, без лишних шагов. Ответы не оцениваются в процентах.</p>`))}${block('ЧАСТИ', rows([row({ lead: 'eye', t: 'Чтение', s: '12 фраз · выбрать смысл', cls: 'det' }), row({ lead: 'ear', t: 'Слух', s: '12 фраз · без текста', cls: 'det' }), row({ lead: 'swap', t: 'Перевод на английский', s: '12 фраз · можно «Не знаю»', cls: 'det' }), row({ lead: 'mic', t: 'Голос', s: '3 записи · по 20 секунд', cls: 'det' })]))}</div><div class="pane pane-b only-split">${block('ЗАЧЕМ', bb('<p class="sec">Результат можно пройти заново в Настройках. Прервать можно в любой момент: пройденное сохраняется.</p>'))}</div></div>${foot(btn('Позже', { act: 'back' }) + btn('Начать', { cls: 'p', rep: 'diag?s=read' }))}`;
      if (s === 'read' || s === 'listen') {
        const q = s === 'read' ? `<p class="en big">I'd rather stay home tonight.</p>` : `<div style="display:flex;align-items:center;gap:14px"><button class="play xl p" data-act="play" aria-label="Слушать">${icon('play')}</button><div class="sec">Можно прослушать 2 раза<br>Текст не показываем</div></div>`;
        const opts = s === 'read' ? ['Я бы лучше остался сегодня дома.', 'Я должен остаться сегодня дома.', 'Я раньше оставался дома по вечерам.'] : ['В итоге мы заказали пиццу.', 'Нам стоило заказать пиццу.', 'Мы привыкли заказывать пиццу.'];
        return `${modeHead(s === 'read' ? 'a' : 'e', s === 'read' ? 'Чтение · 4 из 12' : 'Слух · 4 из 12')}<div class="panes two"><div class="pane pane-a">${qBlock(q)}${block('ЧТО ЭТО ЗНАЧИТ', rows(opts.map((t) => row({ t, wrap: true, act: 'pick', cls: 'det' }))))}</div></div>${foot(btn('Не знаю', { rep: `diag?s=${s === 'read' ? 'listen' : 'produce'}` }))}`;
      }
      if (s === 'produce') return `${modeHead('b', 'Перевод · 4 из 12')}<div class="panes two"><div class="pane pane-a">${qBlock(`<p class="ru" style="font-size:20px;font-weight:500">Тебе лучше взять зонт.</p><textarea class="field" placeholder="По-английски" rows="2">You had better</textarea>`)}</div></div>${foot(btn('Не знаю', { rep: 'diag?s=voice' }) + btn('Дальше', { cls: 'p', rep: 'diag?s=voice' }))}`;
      if (s === 'voice') return `${modeHead('f', 'Голос · 2 из 3')}<div class="panes two"><div class="pane pane-a">${qBlock(`<p class="sec">Прочитай вслух в обычном темпе</p><p class="en">We ended up ordering pizza because the kitchen was closed.</p>`)}${block(null, recorder('recording', { base: 'diag?s', stopTo: 'result', time: '0:05' }))}</div></div>`;
      // result
      const u = [[1, 'Основа', 'pos', 'Знаешь'], [2, 'Опыт и результат', 'pos', 'Знаешь'], [3, 'Привычки в прошлом', 'acc', 'Частично'], [4, 'Выбор и совет', 'acc', 'Частично'], [5, 'Просьбы и оценка', 'mut', 'Новое'], [6, 'Ожидания', 'mut', 'Новое']];
      return `<div class="board enter">${block('ИТОГ', bb(`<div class="facts"><div class="fact"><b>9</b><span>уже знаешь</span></div><div class="fact"><b>7</b><span>частично</span></div><div class="fact"><b class="acc">8</b><span>новые</span></div></div><p class="sec">Начнём с юнита 3. Знакомые конструкции пойдут сразу на проверку через 3 дня.</p>`, 'tight'))}${block('ЮНИТЫ · 12', rows(u.map(([n, t, k, w]) => row({ t: `${n}. ${t}`, right: st(k, w), go: 'library' }))) + `<div class="bb"><button class="btn q m" data-go="library">Ещё 6 юнитов</button></div>`)}${block('ГОЛОС · 3 ЗАПИСИ', rows(['Чтение вслух', 'Ответ на вопрос', 'Рассказ о себе'].map((t, i) => row({ lead: 'mic', t, s: ['0:06', '0:18', '0:21'][i] + ' · сохранено', go: 'lab' }))))}</div>${foot(btn('Начать обучение', { cls: 'p', go: 'home' }))}`;
    },
  };

  // ======================= TRAININGS A-H =======================
  const A_BLOCKS = [["I'd rather", 'я бы лучше'], ['stay home', 'остался дома'], ['tonight', 'сегодня вечером'], ['than go', 'чем пойти'], ['to that party.', 'на ту вечеринку.']];
  S['train-a'] = {
    name: 'A · Понимание', parent: 'home', flow: true, mode: 'a',
    states: [['ask', 'Вопрос'], ['marked', 'Отмечены части'], ['review', 'Разбор']],
    top: () => topSession(6, 18),
    body(s) {
      const marked = s !== 'ask';
      const mbs = `<div class="mbs">${A_BLOCKS.map(([en, ru], i) => `<button class="mb" data-mb aria-pressed="${marked && (i === 0 || i === 3)}">${en}${marked && (i === 0 || i === 3) || s === 'review' ? `<span class="ru">${ru}</span>` : ''}</button>`).join('')}</div>`;
      const a = `${modeHead('a', s === 'ask' ? 'Нажми на часть, которую не понял' : 'Отмечено 2 части')}${qBlock(`${player({ t1: '0:03' })}${mbs}`)}`;
      const b = s === 'review' ? block(null, bb(`<div class="verdict mid"><span class="ic">${icon('tilde')}</span>Понял частично</div><div class="ans"><span class="lab">Перевод</span><span class="txt">Я бы лучше остался сегодня дома, чем пошёл на ту вечеринку.</span></div><div class="ans"><span class="lab">Не понял</span><span class="txt"><b>I'd rather</b> — я бы лучше · <b>than go</b> — чем пойти</span></div>`)) + conCard(C('rather'), { ex: ["I'd rather walk.", 'Я бы лучше пешком.'] })
        : block('КАК ЭТО РАБОТАЕТ', bb('<p class="sec">Отмеченные части попадут в повторение. Если понятно всё, жми «Всё понятно».</p>', 'tight'));
      const f = s === 'ask' ? btn('Перевод', { rep: 'train-a?s=review' }) + btn('Всё понятно', { cls: 'p', rep: 'train-b' }) : s === 'marked' ? btn('Готово', { cls: 'p', go: 'train-a?s=review' }) : btn('Дальше', { cls: 'p', rep: 'train-b' });
      return taskPage({ mode: this.mode, a, b, foot: f, bSplitOnly: s !== 'review' });
    },
  };

  S['train-b'] = {
    name: 'B · Перевод на английский', parent: 'home', flow: true, mode: 'b',
    states: [['ask', 'Вопрос'], ['typed', 'Ответ набран'], ['hint', 'С подсказкой'], ['ok', 'Разбор: верно'], ['self', 'Разбор: самооценка'], ['graded', 'Самооценка + ошибки'], ['discard', 'Back с набранным ответом']],
    top: () => topSession(6, 18),
    body(s) {
      const c = C('used-to');
      const val = s === 'ask' ? '' : s === 'ok' ? 'I used to run every morning.' : 'I used to running every morning.';
      const a = `${modeHead('b', 'Ступень 5 · без подсказки')}${qBlock(`<p class="ru" style="font-size:20px;font-weight:500;line-height:1.4">Раньше я бегал каждое утро, а теперь нет.</p>${s === 'hint' ? `<div class="hint narrow-only">${icon('bulb')}<span>${pat(c)} — ${c.meaningRu}</span></div>` : ''}<textarea class="field" rows="2" placeholder="По-английски" ${['ok', 'self', 'graded'].includes(s) ? 'readonly' : ''}>${val}</textarea>`)}`;
      let b = hintPanel('b', s === 'hint', c), f;
      if (s === 'ok') { b = review('ok', { yours: val, variants: B_VARS.slice(1), c }); f = btn('Дальше', { cls: 'p', rep: 'train-c' }); }
      else if (s === 'self') { b = review('self', { diff: B_DIFF, variants: B_VARS, explain: 'После <b>used to</b> — глагол без -ing: used to run.' }); f = btn('Оцени ответ', { cls: 'p', dis: true, title: 'Выбери одну из четырёх оценок' }); }
      else if (s === 'graded') { b = review('self', { diff: B_DIFF, variants: B_VARS, explain: 'После <b>used to</b> — глагол без -ing: used to run.', picked: '1', tags: ['form'] }); f = btn('Дальше', { cls: 'p', rep: 'train-c' }); }
      else f = hintBtn('train-b?s=hint') + btn('Не знаю', { go: 'train-b?s=self' }) + btn(s === 'ask' ? 'Напиши ответ' : 'Проверить', { cls: 'p', dis: s === 'ask', go: 'train-b?s=self', title: s === 'ask' ? 'Сначала напиши перевод' : '' });
      return taskPage({ mode: this.mode, a, b, foot: f, bSplitOnly: !['ok', 'self', 'graded'].includes(s) });
    },
    layer: (s) => s === 'discard' ? `<div class="dim" data-act="back"></div><div class="card dialog" role="dialog" aria-label="Выйти из сессии"><div class="ch"><h2>Выйти из сессии?</h2></div><div class="cb"><p class="sec">Набранный ответ не проверен и пропадёт. Всё остальное сохранено, продолжишь с этого задания.</p></div><div class="cf"><div class="btns">${btn('Остаться', { act: 'back' })}${btn('Выйти', { cls: 'p', go: 'home?s=resume' })}</div></div></div>` : '',
  };

  S['train-c'] = {
    name: 'C · Конструкция', parent: 'home', flow: true, mode: 'c',
    states: [['ask', 'Собрать фразу'], ['built', 'Собрано'], ['ok', 'Разбор: верно']],
    top: () => topSession(6, 18),
    body(s) {
      const c = C('worth');
      const words = ['is', 'This', 'watching', 'movie', 'worth', 'to watch'];
      const order = ['This', 'movie', 'is', 'worth', 'watching'];
      const placed = s === 'ask' ? ['This', 'movie'] : order;
      const a = `${modeHead('c', 'Собери фразу с конструкцией')}${conCard(c, { head: 'КОНСТРУКЦИЯ · С ПОДСКАЗКОЙ' }).replace('class="blk', 'class="blk narrow-only')}${qBlock(`<p class="ru" style="font-size:20px;font-weight:500">Этот фильм стоит посмотреть.</p><div class="slot" aria-label="Твоя фраза">${placed.map((w) => `<button class="tile">${w}</button>`).join('')}</div><div class="tiles">${words.map((w) => `<button class="tile ${placed.includes(w) ? 'used' : ''}">${w}</button>`).join('')}</div>`)}`;
      const b = s === 'ok' ? review('ok', { yours: 'This movie is worth watching.', c, next: 'через 3 дня' }) : conCard(c, { head: 'КОНСТРУКЦИЯ · С ПОДСКАЗКОЙ', ex: ["It's worth trying.", 'Стоит попробовать.'] });
      const f = s === 'ok' ? btn('Дальше', { cls: 'p', rep: 'train-d' }) : btn('Сбросить', { rep: 'train-c?s=ask' }) + btn(s === 'ask' ? 'Собери фразу' : 'Проверить', { cls: 'p', dis: s === 'ask', go: 'train-c?s=ok', title: s === 'ask' ? 'Собери фразу из слов' : '' });
      return taskPage({ mode: this.mode, a, b, foot: f, bSplitOnly: s !== 'ok' });
    },
  };

  S['train-d'] = {
    name: 'D · Трансформация', parent: 'home', flow: true, mode: 'd',
    states: [['ask', 'Шаг 2 из 4'], ['self', 'Разбор шага']],
    top: () => topSession(6, 18),
    body(s) {
      const steps = [['Сделай вопрос', 'Has she lived in Boston for five years?', 'done'], ['Спроси, как долго', s === 'self' ? 'How long she has lived in Boston?' : 'How long ', 'now'], ['Сделай отрицание', '', ''], ['Замени на since 2021', '', '']];
      const a = `${modeHead('d', 'Измени фразу по шагам')}${qBlock(`<span class="caps">Исходная фраза</span><p class="en">She has lived in Boston for five years.</p>`)}${block('ШАГИ · 2 ИЗ 4', rows(steps.map(([ins, ans, k], i) => k === 'now' ? `<div class="r" style="flex-direction:column;align-items:stretch;gap:8px"><span class="tx"><span class="t">${i + 1}. ${ins}</span></span><textarea class="field" rows="1" ${s === 'self' ? 'readonly' : ''}>${ans}</textarea></div>` : row({ t: `${i + 1}. ${ins}`, s: ans || ' ', right: k === 'done' ? st('pos', 'Верно') : '', cls: k ? '' : 'dimmed' }))))}`;
      const b = s === 'self' ? review('self', { diff: 'How long <ins>has</ins> she <del>has</del> lived in Boston?', variants: ['How long has she lived in Boston?', 'How long has she been living in Boston?'], explain: 'В вопросе has встаёт перед she.' , tags: ['order'], picked: '1' }) : hintPanel('d', false, C('pp-exp'));
      const f = s === 'self' ? btn('Следующий шаг', { cls: 'p', rep: 'train-e' }) : hintBtn('train-d?s=ask') + btn('Не знаю', { go: 'train-d?s=self' }) + btn('Проверить', { cls: 'p', go: 'train-d?s=self' });
      return taskPage({ mode: this.mode, a, b, foot: f, bSplitOnly: s !== 'self' });
    },
  };

  const E_BLOCKS = [['We ended up', 'в итоге мы'], ['ordering pizza', 'заказали пиццу'], ['because', 'потому что'], ['the kitchen', 'кухня'], ['was closed.', 'была закрыта.']];
  S['train-e'] = {
    name: 'E · Аудирование', parent: 'home', flow: true, mode: 'e',
    states: [['ask', 'Слушать'], ['reveal', 'Текст открыт'], ['review', 'Разбор']],
    top: () => topSession(6, 18),
    body(s) {
      const listen = `<div style="display:flex;flex-direction:column;align-items:center;gap:14px;padding:8px 0"><button class="play xl p" data-act="play" aria-label="Слушать">${icon('play')}</button><span class="sec">Прослушано 2 раза · 0:04</span></div>${speedSeg('0.9')}`;
      const text = s === 'ask' ? '<p class="meta" style="text-align:center">Текст скрыт. Сначала послушай.</p>' : `<div class="mbs">${E_BLOCKS.map(([en, ru], i) => `<button class="mb" data-mb aria-pressed="${s === 'review' && i === 0}">${en}${s === 'review' ? `<span class="ru">${ru}</span>` : ''}</button>`).join('')}</div>`;
      const a = `${modeHead('e', s === 'reveal' ? 'Нажми на часть, которую не расслышал' : 'Послушай фразу')}${qBlock(listen + text)}`;
      const b = s === 'review' ? block(null, bb(`<div class="verdict mid"><span class="ic">${icon('tilde')}</span>Не расслышал 1 часть</div><div class="ans"><span class="lab">Перевод</span><span class="txt">В итоге мы заказали пиццу, потому что кухня была закрыта.</span></div>`)) + conCard(C('end-up'), { ex: ['I ended up staying late.', 'В итоге я задержался.'] }) : block('СКОРОСТЬ', bb('<p class="sec">0,6–1,15 от обычной. Высота голоса не меняется.</p>', 'tight'));
      const f = s === 'ask' ? btn('Показать текст', { cls: 'p', go: 'train-e?s=reveal' }) : s === 'reveal' ? btn('Всё расслышал', { rep: 'train-f' }) + btn('Готово', { cls: 'p', go: 'train-e?s=review' }) : btn('Дальше', { cls: 'p', rep: 'train-f' });
      return taskPage({ mode: this.mode, a, b, foot: f, bSplitOnly: s !== 'review' });
    },
  };

  const fMeasures = [['3,1', 'сл/с', 'темп · эталон 3,4'], ['2', '', 'паузы · эталон 1'], ['9,5', 'пт', 'диапазон · эталон 14'], ['ровно', '', 'конец фразы · эталон подъём']];
  S['train-f'] = {
    name: 'F · Шэдоуинг', parent: 'home', flow: true, mode: 'f',
    states: [['ask', 'Эталон'], ['recording', 'Запись'], ['review', 'Сравнение']],
    top: () => topSession(6, 18),
    body(s) {
      const ref = qBlock(`<p class="en">Would you mind closing the window? It's getting cold.</p>${player({ primary: true, t1: '0:03', after: '' })}${speedSeg('1')}`);
      const contour = block(s === 'review' ? 'МЕЛОДИЯ · ЭТАЛОН И ТЫ' : 'МЕЛОДИЯ ЭТАЛОНА', bb(`${pitch(D.refF0, s === 'review' ? D.youF0 : s === 'recording' ? D.youF0.slice(0, 22).concat(Array(18).fill(null)) : null)}<div class="legend"><span><i class="ref"></i>Эталон</span>${s !== 'ask' ? '<span><i></i>Ты</span>' : ''}<span>полутона от твоего среднего тона</span></div>`, 'tight'));
      const recB = block(null, recorder(s === 'recording' ? 'recording' : 'idle', { base: 'train-f?s', stopTo: 'review', time: s === 'recording' ? '0:02' : '0:00', idleHint: 'Повтори сразу за диктором' }));
      let a, b, f;
      if (s === 'review') {
        a = `${modeHead('f', 'Сравни с эталоном')}${ref}${contour}`;
        b = block('ТВОЯ ЗАПИСЬ · 0:04', bb(`${player({ t1: '0:04' })}${measures(fMeasures)}`, 'tight')) + block('НЕ ИЗМЕРЕНО', notMeasured([['Звуки', 'Появится на этапе 3 после проверки модели'], ['Ударения', 'Нужно больше записей этой фразы']])) + block('ОЦЕНИ САМ', bb(grade(null), 'tight'));
        f = btn('Ещё раз', { icon: 'redo', rep: 'train-f?s=recording' }) + btn('Дальше', { cls: 'p', rep: 'train-g' });
      } else {
        a = `${modeHead('f', 'Слушай и повторяй сразу за диктором')}${ref}${recB}${contour}`;
        b = block('ТАК СЛУШАТЬ', bb('<p class="sec">Повторяй с той же мелодией и паузами. В наушниках эталон не попадёт в запись.</p>', 'tight'));
        f = s === 'recording' ? '' : btn('Пропустить', { rep: 'train-g' });
      }
      return taskPage({ mode: this.mode, a, b, foot: f, bSplitOnly: s !== 'review' });
    },
  };

  S['train-g'] = {
    name: 'G · Быстрый ответ', parent: 'home', flow: true, mode: 'g',
    states: [['ask', 'Вопрос'], ['recording', 'Ответ'], ['review', 'Разбор']],
    top: () => topSession(6, 18),
    body(s) {
      const q = qBlock(`<div style="display:flex;align-items:center;gap:12px"><button class="play p" data-act="play" aria-label="Слушать вопрос">${icon('play')}</button><span class="sec">Вопрос звучит один раз</span></div><p class="en">What did you use to do on weekends when you were a kid?</p>`);
      let a, b, f;
      if (s === 'review') {
        a = `${modeHead('g', 'Разбор ответа')}${q}${block('ТВОЙ ОТВЕТ · 0:09', bb(`${player({ t1: '0:09' })}${measures([['1,8', 'с', 'до первого слова'], ['0:09', '', 'длина ответа'], ['2', '', 'паузы длиннее 0,5 с'], ['3,0', 'сл/с', 'темп']])}`, 'tight'))}`;
        b = block('КАК МОЖНО ОТВЕТИТЬ', bb(`<div class="variants">${['I used to play soccer with my friends.', 'We used to go fishing with my dad.', 'I used to watch cartoons all morning.'].map((v, i) => `<div class="vr"><span class="meta">${i + 1}</span><span>${v}</span></div>`).join('')}</div>`, 'tight'))
          + block('ЦЕЛЬ ЗАДАНИЯ', rows([row({ t: 'Использовал used to', s: 'Отметь сам', toggle: true, sw: true })])) + block('ОЦЕНИ САМ', bb(grade('2'), 'tight'));
        f = btn('Ещё раз', { icon: 'redo', rep: 'train-g?s=recording' }) + btn('Дальше', { cls: 'p', rep: 'train-h' });
      } else {
        const rec = s === 'recording';
        a = `${modeHead('g', 'Отвечай сразу, без подготовки')}${q}${block(null, recorder(rec ? 'recording' : 'idle', { base: 'train-g?s', stopTo: 'review', time: rec ? '0:04' : '0:00', idleHint: 'Запись начнётся сама после вопроса' }) + (rec ? '<p class="meta" style="text-align:center;padding:0 16px 16px">Начал говорить через 1,8 с</p>' : ''))}`;
        b = block('ЦЕЛЬ', bb(`${pat(C('used-to'))}<p class="sec">Ответь 2–3 фразами. Скорость ответа тоже считается.</p>`, 'tight'));
        f = rec ? '' : btn('Пропустить', { rep: 'train-h' });
      }
      return taskPage({ mode: this.mode, a, b, foot: f });
    },
  };

  S['train-h'] = {
    name: 'H · Свободная речь', parent: 'home', flow: true, mode: 'h',
    states: [['ask', 'Тема'], ['recording', 'Запись'], ['review', 'Разбор']],
    top: () => topSession(6, 18),
    body(s) {
      const tg = [['used-to', true], ['pp-exp', s === 'review'], ['end-up', false]];
      const topic = qBlock(`<span class="caps">Тема</span><p class="ru" style="font-size:20px;font-weight:500;line-height:1.4">Расскажи, как изменилась твоя работа за последние пять лет.</p><p class="sec">1–2 минуты. Говори как получится, не останавливайся.</p>`);
      const targets = block('ПОПРОБУЙ ИСПОЛЬЗОВАТЬ', rows(tg.map(([id, on]) => row({ t: patTxt(C(id)), s: C(id).meaningRu, toggle: s !== 'ask', sw: s === 'ask' ? null : on }))));
      let a, b, f;
      if (s === 'review') {
        a = `${modeHead('h', 'Разбор')}${topic}${block('ТВОЯ ЗАПИСЬ · 1:52', bb(`${wave(11, 72, 0.2)}${player({ t1: '1:52', at: 0.2 })}${measures([['1:52', '', 'длина'], ['2,9', 'сл/с', 'темп'], ['9', '', 'паузы длиннее 0,5 с'], ['0,7', 'с', 'до первого слова']])}`, 'tight'))}`;
        b = block('ОТМЕТЬ, ЧТО ИСПОЛЬЗОВАЛ', rows(tg.map(([id, on]) => row({ t: patTxt(C(id)), toggle: true, sw: on })))) + block('РАЗБОР ОШИБОК', rows([row({ lead: 'spark', t: 'Отправить в ChatGPT', s: 'Запись и промпт · отчёт вернётся через импорт', go: 'ai?s=export' })])) + block('ОЦЕНИ САМ', bb(grade(null), 'tight'));
        f = btn('Ещё раз', { icon: 'redo', rep: 'train-h?s=recording' }) + btn('Закончить', { cls: 'p', rep: 'summary' });
      } else {
        const rec = s === 'recording';
        a = `${modeHead('h', 'Свободная речь')}${topic}${block(null, recorder(rec ? 'recording' : 'idle', { base: 'train-h?s', stopTo: 'review', time: rec ? '0:47' : '0:00' }))}`;
        b = targets;
        f = rec ? '' : btn('Пропустить', { rep: 'summary' });
      }
      return taskPage({ mode: this.mode, a, b, foot: f });
    },
  };

  // ======================= SUMMARY =======================
  S.summary = {
    name: 'Итоги сессии', parent: 'home', flow: true,
    states: [['today', 'После сессии'], ['past', 'Из истории']],
    top: (s) => s === 'past' ? topBack('Вс, 14 дек', '', '10:40') : topBack('Итоги сессии'),
    body(s) {
      const hero = block(s === 'past' ? 'СЕССИЯ · 31 МИН' : 'СЕССИЯ ЗАКОНЧЕНА', bb(`<div class="facts"><div class="fact"><b>${s === 'past' ? 26 : 18}</b><span>заданий</span></div><div class="fact"><b>${s === 'past' ? 19 : 13}</b><span>без подсказки</span></div><div class="fact"><b>${s === 'past' ? 31 : 21}</b><span>минута</span></div></div>${s === 'past' ? '' : `<div class="verdict ok"><span class="ic">${icon('flame')}</span>8 дней подряд</div>`}`, 'tight'));
      const byMode = block('ПО ВИДАМ ЗАДАНИЙ', rows([['a', 3, 3], ['b', 4, 2], ['c', 2, 2], ['d', 2, 1], ['e', 2, 1], ['f', 2, 2], ['g', 2, 1], ['h', 1, 1]].map(([m, n, k]) => row({ lead: D.modes[m].icon, t: D.modes[m].name, v: `${k} из ${n}`, vs: 'без подсказки', cls: 'det' }))));
      const moved = block('ПРОДВИНУЛИСЬ ПО ЛЕСТНИЦЕ · 4', rows([['used-to', 5, 6], ['worth', 4, 5], ['rather', 3, 4], ['if-were', 0, 1]].map(([id, a, b2]) => row({ t: patTxt(C(id)), s: `${a ? D.stages[a - 1] : 'Новая'} → ${D.stages[b2 - 1]}`, right: ladder(b2, true), go: `construction?id=${id}` }))));
      const errs = block('ОШИБКИ НА РАЗБОР · 5', bb(`<div class="chips">${[['Форма глагола', 2], ['Порядок слов', 1], ['Предлог', 1], ['Артикль', 1]].map(([l, n]) => chip(l, false, n)).join('')}</div><p class="sec">Попадут в разбор ошибок завтра.</p>`, 'tight'));
      const next = block('ДАЛЬШЕ', rows([row({ t: 'Завтра', v: '9', vs: 'карточек', cls: 'det' }), row({ t: 'Чт, 18 дек', v: '6', vs: 'карточек', cls: 'det' }), row({ t: 'Отложенная проверка', s: 'used to, have + V3', v: 'Пт', cls: 'det' })]));
      return `<div class="board enter">${hero}${moved}${byMode}${errs}${next}</div>${s === 'past' ? '' : foot(btn('Ещё 5 минут', { go: 'train-b' }) + btn('Готово', { cls: 'p', go: 'home?s=done' }))}`;
    },
  };

  // ======================= STATS =======================
  const IND = [
    ['Понимание', 'чтение и слух · проверки', '41 из 48', 'pos', '+3 за неделю', [30, 32, 33, 35, 36, 38, 41]],
    ['Письменно', 'перевод, конструкции, трансформации', '29 из 40', 'pos', '+2', [20, 22, 21, 24, 26, 27, 29]],
    ['Речь', 'шэдоуинг, ответы, свободная речь', '12 из 22', 'mut', 'без изменений', [11, 12, 11, 12, 12, 12, 12]],
    ['Грамматика', 'попытки без грамматических ошибок', '74 из 96', 'pos', '+5', [60, 63, 65, 66, 70, 72, 74]],
    ['Скорость', 'медиана до первого слова', '1,9 с', 'pos', 'было 2,4 с', [2.6, 2.5, 2.4, 2.3, 2.1, 2.0, 1.9].map((v) => -v)],
    ['Без подсказок', 'попытки без подсказки', '118 из 150', 'pos', '+6', [90, 95, 99, 104, 108, 113, 118]],
    ['Удержание', 'отложенные проверки через 3+ дня', '15 из 19', 'neg', '−1', [14, 15, 16, 16, 15, 16, 15]],
  ];
  S.stats = {
    name: 'Статистика', tab: 'stats',
    states: [['week', '7 дней'], ['month', '30 дней'], ['empty', 'Мало данных']],
    top: () => topRoot('Статистика', ib('share', 'Экспорт для ИИ', { go: 'ai?s=export' })),
    body(s) {
      const per = capsule([['week', '7 дней'], ['month', '30 дней'], ['all', 'Всё время']], s === 'empty' ? 'week' : s, 'period');
      if (s === 'empty') return `<div class="tools">${per}</div><div class="board enter">${block('ПОКАЗАТЕЛИ', bb('<p class="sec">Пока мало данных. Уровень считается только по проверкам и отложенным проверкам: первые появятся через 3 дня занятий.</p>', 'tight'))}${block('АКТИВНОСТЬ', bb(bars([0, 0, 0, 0, 0, 12, 20], ['Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс', 'Пн'], { label: 'Минуты по дням' }), 'tight'))}</div>`;
      const ind = block('7 ПОКАЗАТЕЛЕЙ · ТОЛЬКО ПРОВЕРКИ', `<div>${IND.map(([t, sub, v, k, d, sp]) => `<button class="ind r" data-go="weak" style="display:grid"><span><span class="t">${t}</span><br><span class="s">${sub}</span></span><span class="v"><b>${v}</b><span class="${k}">${U.minus(d)}</span></span>${spark(sp)}</button>`).join('')}</div>`);
      const dist = [8, 5, 6, 9, 7, 4, 3, 6];
      const cols = ['var(--c3-line2)', 'color-mix(in srgb,var(--c3-mut) 35%,transparent)', 'color-mix(in srgb,var(--c3-mut) 55%,transparent)', 'color-mix(in srgb,var(--c3-mut) 80%,transparent)', 'var(--c3-chart)', 'color-mix(in srgb,var(--c3-pos) 55%,transparent)', 'color-mix(in srgb,var(--c3-pos) 80%,transparent)', 'var(--c3-pos)'];
      const lad = block('ЛЕСТНИЦА · 48 КОНСТРУКЦИЙ', bb(`<div class="ladbar">${dist.map((n, i) => `<i style="flex:${n};background:${cols[i]}"></i>`).join('')}</div><div class="ladleg">${dist.map((n, i) => `<span><i style="background:${cols[i]}"></i>${D.stages[i]}<b>${n}</b></span>`).join('')}</div>`, 'tight'), { act: ['Библиотека', 'library'] });
      const mins = s === 'month' ? [20, 0, 31, 10, 20, 20, 5, 60, 20, 0, 20, 31, 10, 20, 20, 5, 0, 20, 31, 20, 10, 20, 20, 5, 60, 20, 31, 10, 31, 20] : [60, 5, 20, 20, 10, 31, 20];
      const lab = s === 'month' ? mins.map((_, i) => (i % 7 === 0 ? `${16 + i > 30 ? i - 14 : 16 + i}` : '')) : ['Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс', 'Пн'];
      const act = block(`АКТИВНОСТЬ · ${s === 'month' ? '9 ч 54 мин' : '2 ч 46 мин'}`, bb(`${bars(mins, lab, { max: 60, ticks: [0, 30, 60], goal: 10, label: 'Минуты по дням' })}<p class="meta">Минуты по дням. Серым — меньше 10 минут.</p>`, 'tight'));
      const weak = block('СЛАБЫЕ МЕСТА · 5', rows([C('be-used-to'), C('supposed'), C('used-to')].map((c) => row({ t: patTxt(c), s: `${c.errors} ${U.plural(c.errors, 'ошибка', 'ошибки', 'ошибок')} · ${c.id === 'be-used-to' ? 'путаешь с used to' : 'форма глагола'}`, go: `construction?id=${c.id}` }))), { act: ['Все', 'weak'] });
      const hist = block('ИСТОРИЯ · 7 СЕССИЙ', rows(D.sessions.slice(0, 4).map((x) => row({ t: x.day, s: `${x.min} мин · ${x.tasks} заданий`, v: `${x.clean} из ${x.tasks}`, vs: 'без подсказки', go: 'summary?s=past' }))), { act: ['Все', 'history'] });
      return `<div class="tools">${per}</div><div class="board enter">${ind}${act}${lad}${weak}${hist}</div>`;
    },
  };

  S.weak = {
    name: 'Слабые места', parent: 'home',
    states: [['list', 'Список'], ['empty', 'Пусто']],
    top: () => topBack('Слабые места', '', '5'),
    body(s) {
      if (s === 'empty') return block(null, bb('<p class="sec">Слабых мест нет. Здесь появятся конструкции, в которых ошибаешься чаще всего.</p>'));
      const list = [['be-used-to', 'Путаешь с used to', ['Форма глагола', 4], ['Слово', 2]], ['supposed', 'Пропускаешь be', ['Форма глагола', 3], ['Время', 2]], ['used-to', 'Ставишь -ing после used to', ['Форма глагола', 4]], ['worth', 'Ставишь to + V', ['Форма глагола', 3]], ['had-better', 'Путаешь с should', ['Слово', 2]]];
      return `${block(null, bb(`<p class="sec">Конструкции с ошибками за 30 дней, сначала частые. Тренировка возьмёт по 2–3 задания на каждую.</p><div class="btns">${btn('Потренировать · 10 мин', { cls: 'p', go: 'train-b' })}</div>`))}<div class="board enter">${list.map(([id, why, ...tg]) => block(null, rows([row({ t: patTxt(C(id)), s: why, go: `construction?id=${id}` })]) + bb(`<div class="chips">${tg.map(([l, n]) => `<span class="chip sm" style="box-shadow:none">${l}<small>${n}</small></span>`).join('')}</div>`, 'tight'))).join('')}</div>`;
    },
  };

  S.history = {
    name: 'История', parent: 'stats',
    states: [['list', 'Список']],
    top: () => topBack('История', '', '54 сессии'),
    body() {
      return `<div class="board enter">${block('ДЕКАБРЬ · 14 СЕССИЙ · 4 Ч 10 МИН', rows(D.sessions.map((x) => row({ t: `${x.day} · ${x.time}`, s: `${x.min} мин · ${x.tasks} заданий`, v: `${x.clean} из ${x.tasks}`, vs: 'без подсказки', go: 'summary?s=past' }))))}${block('НОЯБРЬ · 26 СЕССИЙ · 8 Ч 35 МИН', rows([row({ t: 'Вс, 30 ноя · 09:20', s: '20 мин · 18 заданий', v: '12 из 18', vs: 'без подсказки', go: 'summary?s=past' }), row({ t: 'Сб, 29 ноя · 11:02', s: '30 мин · 25 заданий', v: '18 из 25', vs: 'без подсказки', go: 'summary?s=past' })]) + `<div class="bb"><button class="btn q m">Показать ещё 24</button></div>`)}</div>`;
    },
  };

  // ======================= LIBRARY =======================
  function conDetail(c) {
    const tracks = [['Чтение', 'A', 6, 'через 14 дней'], ['Слух', 'E', 5, 'через 7 дней'], ['Письменно', 'B, C, D', c.stage, c.next], ['Речь', 'F, G, H', Math.max(1, c.stage - 2), 'сегодня']];
    return block(`ЮНИТ ${c.unit} · ${D.units[c.unit] || ''}`.toUpperCase(), bb(`${pat(c)}<p class="ru">${c.meaningRu}</p><div class="sec" style="display:flex;align-items:center;gap:8px">${ladder(c.stage, true)} ${D.stages[c.stage - 1]} · ступень ${c.stage} из 8</div><div class="btns">${btn('Потренировать', { cls: 'p', go: 'train-c' })}</div>`, 'tight'))
      + block('КАК РАБОТАЕТ', bb(`<p>${c.explainRu || 'Объяснение из контента (explainRu).'}</p>${c.ruPitfall ? `<div class="hint">${icon('warn')}<span>${c.ruPitfall}</span></div>` : ''}`, 'tight'))
      + block('ПРИМЕРЫ · 6', rows([['I used to live in Moscow.', 'Раньше я жил в Москве.'], ['She used to smoke, but she quit.', 'Раньше она курила, но бросила.'], ["Did you use to play chess?", 'Ты раньше играл в шахматы?']].map(([en, ru]) => row({ lead: 'speak', t: en, s: ru, act: 'play', cls: 'en-row' }))), { act: ['Все', 'construction?id=' + c.id] })
      + block('НАВЫКИ', rows(tracks.map(([t, m, sg, n]) => row({ t, s: `${m} · ${D.stages[sg - 1]}`, right: ladder(sg), v: n, cls: 'det' }))))
      + block('ПУТАЮ С', rows((c.confusedWith || []).map((id) => row({ t: patTxt(C(id)), s: C(id).meaningRu, go: `construction?id=${id}` }))))
      + block('ПОСЛЕДНИЕ ПОПЫТКИ', rows([['Сегодня 08:15', 'B · Перевод', 'acc', 'С ошибкой'], ['Вс, 14 дек', 'G · Быстрый ответ', 'pos', 'Верно'], ['Пт, 12 дек', 'C · Конструкция', 'pos', 'Верно']].map(([t, s2, k, w]) => row({ t, s: s2, right: st(k, w), cls: 'det' }))));
  }
  S.library = {
    name: 'Библиотека', tab: 'library',
    states: [['list', 'Все'], ['search', 'Поиск'], ['empty', 'Ничего не найдено']],
    top: () => topRoot('Библиотека', '', '48'),
    body(s) {
      const tools = `<div class="tools"><label class="search">${icon('search')}<span>${s === 'list' ? 'Поиск: конструкция или перевод' : s === 'search' ? '<span style="color:var(--c3-ink)">used</span>' : '<span style="color:var(--c3-ink)">subjunctive</span>'}</span></label></div><div class="tools">${capsule([['all', 'Все'], ['due', 'К повторению 4'], ['weak', 'Слабые'], ['new', 'Новые'], ['done', 'Освоены']], 'all', 'lib')}</div>`;
      if (s === 'empty') return `${tools}${block(null, bb('<p class="sec">Ничего не найдено по «subjunctive». Ищи по шаблону (used to) или по переводу (привык).</p>'))}`;
      const list = s === 'search' ? D.C.filter((c) => /used/.test(c.pattern[0])) : D.C;
      const byUnit = {};
      list.forEach((c) => (byUnit[c.unit] = byUnit[c.unit] || []).push(c));
      const listHtml = Object.keys(byUnit).sort((a, b) => a - b).map((u) => block(`ЮНИТ ${u} · ${D.units[u]} · ${byUnit[u].length}`.toUpperCase(), rows(byUnit[u].map((c) => row({ t: patTxt(c), s: c.meaningRu, right: `<span class="v">${ladder(c.stage, false)}<span class="${c.due ? 'acc' : ''}">${c.next}</span></span>`, go: `construction?id=${c.id}`, cur: c.id === 'used-to' && this._split }))))).join('');
      return `${tools}<div class="panes two"><div class="pane">${listHtml}</div><div class="pane pane-b only-split sticky">${conDetail(C('used-to'))}</div></div>`;
    },
  };
  S.construction = {
    name: 'Конструкция', parent: 'library',
    states: [['detail', 'Карточка']],
    top: () => topBack('used to', ib('more', 'Ещё', { act: 'toast:Меню: скрыть из тренировок, сбросить прогресс' })),
    body: () => `<div class="board enter">${conDetail(C('used-to'))}</div>`,
  };

  // ======================= VOICE =======================
  S.record = {
    name: 'Запись голоса', tab: 'record',
    states: [['idle', 'Готов'], ['recording', 'Запись'], ['paused', 'Пауза'], ['take', 'Запись готова'], ['saved', 'Сохранено'], ['deleted', 'Удалено + Отменить'], ['denied', 'Нет микрофона']],
    top: () => topRoot('Голос', ib('lab', 'Голосовая лаборатория', { go: 'lab' })),
    body(s) {
      const recState = ['recording', 'paused', 'denied', 'take'].includes(s) ? s : 'idle';
      const rec = block('ЗАПИСЬ', recorder(recState, { base: 'record?s', time: s === 'take' ? '0:31' : undefined }) + (s === 'take' ? bb(`${wave(5, 64, 0)}${player({ t1: '0:31' })}<p class="meta">webm/opus · 480 КБ · без шумоподавления</p>${takeActions('record?s')}`) : ''));
      const list = D.recordings.filter((r) => !(s === 'deleted' && r.id === 'r4'));
      const saved = block(`СОХРАНЁННЫЕ · ${list.length + (s === 'saved' ? 1 : 0)}`, rows((s === 'saved' ? [{ id: 'r0', when: 'Сегодня 08:40', task: 'Запись без задания', dur: '0:31', size: '480 КБ' }] : []).concat(list).map((r) => row({ lead: 'mic', t: r.task, s: `${r.when} · ${r.dur} · ${r.size}`, go: 'lab' }))), { act: ['Хранилище', 'storage'] });
      return `<div class="panes two"><div class="pane">${rec}</div><div class="pane">${saved}</div></div>`;
    },
    toast: (s) => s === 'saved' ? ['Запись сохранена', ''] : s === 'deleted' ? ['Запись удалена', 'Отменить'] : null,
  };

  S.lab = {
    name: 'Голосовая лаборатория', parent: 'record',
    states: [['result', 'Измерено'], ['analysing', 'Идёт анализ'], ['quality', 'Плохое качество'], ['noref', 'Без эталона']],
    top: () => topBack('Лаборатория', ib('share', 'Отправить в ChatGPT', { go: 'ai?s=export' })),
    body(s) {
      const pick = block(null, rows([row({ lead: 'mic', t: s === 'noref' ? 'Свободная речь · работа' : 'Шэдоуинг · would you mind', s: s === 'noref' ? 'Сегодня 08:27 · 1:52' : 'Сегодня 08:24 · 0:04 · эталон есть', go: 'record', chev: true })]));
      const wv = block('ВОЛНА', bb(`${wave(s === 'noref' ? 11 : 3, 72, 0.4)}${player({ at: 0.4, t0: '0:01', t1: s === 'noref' ? '1:52' : '0:04' })}`, 'tight'));
      if (s === 'analysing') return `<div class="board enter">${pick}${wv}${block('ИЗМЕРЕНИЯ', bb(`<div class="verdict mid"><span class="ic">${icon('refresh')}</span>Анализ… 0,8 с</div><p class="sec">Считается на телефоне. Ничего не отправляется.</p>`, 'tight'))}</div>`;
      if (s === 'quality') return `<div class="board enter">${pick}${wv}${block('КАЧЕСТВО ЗАПИСИ', bb(`<div class="hint">${icon('warn')}<span>Запись слишком тихая: пик −38 dBFS при норме выше −20. Мелодию и темп по ней не считаем.</span></div><div class="btns">${btn('Записать заново', { cls: 'p', icon: 'mic', go: 'record' })}</div>`, 'tight'))}${block('НЕ ИЗМЕРЕНО', notMeasured([['Мелодия', 'Слишком тихо'], ['Темп', 'Слишком тихо'], ['Паузы', 'Слишком тихо']]))}</div>`;
      const ms = s === 'noref'
        ? [['2,9', 'сл/с', 'темп'], ['9', '', 'пауз длиннее 0,5 с'], ['14,2', 'с', 'паузы всего'], ['0,7', 'с', 'до первого слова'], ['11', 'пт', 'диапазон тона'], ['−4,2', 'пт', 'конец фраз в среднем'], ['−17', 'dBFS', 'пик громкости'], ['−52', 'dB', 'шум']]
        : [['3,1', 'сл/с', 'темп · эталон 3,4'], ['2', '', 'паузы · эталон 1'], ['0,4', 'с', 'паузы всего · эталон 0,2'], ['0,3', 'с', 'до первого слова'], ['9,5', 'пт', 'диапазон тона · эталон 14'], ['+0,5', 'пт', 'конец фразы · эталон +6'], ['−9', 'dBFS', 'пик громкости'], ['нет', '', 'клиппинг']];
      const contour = block(s === 'noref' ? 'МЕЛОДИЯ' : 'МЕЛОДИЯ · ЭТАЛОН И ТЫ', bb(`${pitch(s === 'noref' ? null : D.refF0, D.youF0, { secs: s === 'noref' ? 4 : 3.2 })}<div class="legend">${s === 'noref' ? '' : '<span><i class="ref"></i>Эталон</span>'}<span><i></i>Ты</span><span>полутона от твоего среднего тона</span></div>`, 'tight'));
      const meas = block('ИЗМЕРЕНИЯ', bb(`${measures(ms.map(([v, u, l]) => [U.minus(v), u, l]))}<p class="meta">Только измерения с единицами. Без оценок в баллах.</p>`, 'tight'));
      const nm = block('НЕ ИЗМЕРЕНО', notMeasured(s === 'noref' ? [['Сравнение с эталоном', 'У этой записи нет эталона'], ['Звуки', 'Появится на этапе 3 после проверки модели']] : [['Звуки', 'Появится на этапе 3 после проверки модели'], ['Ударения', 'Нужно 5 записей этой фразы, есть 2']]));
      return `<div class="board enter">${pick}${contour}${meas}${wv}${nm}</div>`;
    },
  };

  // ======================= AI =======================
  const PROMPT = `You are my American English speaking partner. Talk to me by voice.
Level: I understand well, I speak slowly. Native language: Russian.
Practice these constructions, one at a time, in natural conversation:
- be used to + V-ing (I confuse it with "used to")
- be supposed to + V
- it's worth + V-ing
Rules: ask short questions about daily life, work in the US, hobbies.
Do not correct me during the talk. At the end, return ONLY JSON:
{"version":1,"date":"YYYY-MM-DD","errors":[{"said":"...","correct":"...","construction":"...","tag":"article|tense|order|prep|form|word"}],"used":["..."],"notes":"..."}`;
  S.ai = {
    name: 'Практика с ChatGPT', parent: 'home',
    states: [['export', 'Промпт'], ['import', 'Импорт отчёта'], ['preview', 'Отчёт проверен'], ['error', 'Ошибка в отчёте']],
    top: () => topBack('Практика с ChatGPT'),
    body(s) {
      const tabs = `<div class="tools">${capsule([['export', 'Промпт'], ['import', 'Импорт отчёта']], s === 'export' ? 'export' : 'import', 'ai')}</div>`;
      if (s === 'export') return `${tabs}<div class="board enter">${block('ГОЛОСОВАЯ ПРАКТИКА', bb(`<p class="sec">Скопируй промпт в голосовой режим ChatGPT. В конце он вернёт отчёт: импортируй его здесь.</p>${seg([['weak', 'Слабые места'], ['due', 'Повторение'], ['free', 'Свободно']], 'weak', { name: 'aitopic', label: 'Тема' })}<div class="code">${U.esc(PROMPT)}</div><div class="btns">${btn('Поделиться', { icon: 'share', act: 'toast:Открыто меню «Поделиться»' })}${btn('Копировать', { cls: 'p', icon: 'copy', act: 'toast:Промпт скопирован' })}</div>`, 'tight'))}${block('РАЗБОР ЗАПИСЕЙ', rows(D.recordings.slice(0, 3).map((r, i) => row({ t: r.task, s: `${r.when} · ${r.dur}`, toggle: true, sw: i < 2 }))) + bb(`<div class="btns">${btn('Скачать архив · 1,8 МБ', { icon: 'download', act: 'toast:Архив english-2026-12-15.zip скачан' })}</div><p class="meta">Аудио + текст задания + промпт для разбора. Ничего не отправляется само.</p>`))}${block('СТАТИСТИКА ДЛЯ ИИ', rows([row({ lead: 'file', t: 'Экспорт статистики', s: 'JSON с описанием полей · 42 КБ', act: 'toast:Файл english-stats.json скачан' })]))}</div>`;
      if (s === 'import') return `${tabs}<div class="board enter">${block('ИМПОРТ ОТЧЁТА', bb(`<label class="drop">${icon('upload')}<span>Выбери файл .json или вставь текст ответа</span></label><textarea class="field" rows="4" placeholder="Вставь JSON из ответа ChatGPT"></textarea><div class="btns">${btn('Проверить отчёт', { cls: 'p', dis: true, title: 'Вставь текст или выбери файл' })}</div>`, 'tight'))}${block('ПРОШЛЫЕ ОТЧЁТЫ', rows([row({ t: 'Сб, 13 дек', s: '6 ошибок · 3 конструкции', go: 'ai?s=preview' }), row({ t: 'Ср, 10 дек', s: '4 ошибки · 2 конструкции', go: 'ai?s=preview' })]))}</div>`;
      if (s === 'error') return `${tabs}<div class="board enter">${block('ИМПОРТ ОТЧЁТА', bb(`<div class="hint">${icon('warn')}<span><b>Не импортировано:</b> errors[2].construction «be use to» нет в библиотеке. Остальное в порядке.</span></div><div class="code">{"version":1,"date":"2026-12-15","errors":[ … ]}</div><div class="btns col">${btn('Импортировать без неё', { cls: 'p', go: 'ai?s=preview' })}${btn('Скопировать просьбу исправить', { icon: 'copy', act: 'toast:Просьба для ChatGPT скопирована' })}</div>`, 'tight'))}</div>`;
      return `${tabs}<div class="board enter">${block('ОТЧЁТ ОТ 15 ДЕК · ПРОВЕРЕН', bb(`<div class="facts"><div class="fact"><b>6</b><span>ошибок</span></div><div class="fact"><b>3</b><span>конструкции</span></div><div class="fact"><b>2</b><span>новые попытки</span></div></div>`, 'tight') + rows([['I am used to wake up early', 'I am used to waking up early', 'be used to', 'Форма глагола'], ['I was supposed go', 'I was supposed to go', 'be supposed to', 'Предлог'], ['It worth to try', "It's worth trying", "it's worth", 'Форма глагола']].map(([a, b2, c, t]) => `<div class="r"><span class="tx"><span class="t w diff"><del>${a}</del> → <ins>${b2}</ins></span><span class="s">${c} · ${t}</span></span></div>`)))}${block('ЧТО ИЗМЕНИТСЯ', rows([row({ t: 'be used to', s: '2 ошибки → в слабые места, повтор завтра', cls: 'det' }), row({ t: "it's worth", s: 'использовал верно 1 раз → ступень 7', cls: 'det' })]) + bb(`<p class="meta">Оценка ИИ хранится отдельно (graded: ai) и не меняет твои проверки.</p><div class="btns">${btn('Отмена', { act: 'back' })}${btn('Импортировать', { cls: 'p', act: 'toast:Отчёт импортирован: 6 ошибок · Отменить' })}</div>`))}</div>`;
    },
  };

  // ======================= DATA =======================
  S.backup = {
    name: 'Резервная копия', parent: 'settings',
    states: [['idle', 'Экспорт и импорт'], ['preview', 'Файл проверен'], ['done', 'Импортировано']],
    top: () => topBack('Резервная копия'),
    body(s) {
      const exp = block('ЭКСПОРТ', bb(`<p class="sec">Последняя копия: 2 дек. Копия хранится только в твоих файлах.</p><p class="meta">Без записей голоса 1,2 МБ · всё 48,2 МБ</p><div class="btns">${btn('Без записей', { icon: 'download', act: 'toast:Файл english-backup-2026-12-15.json скачан' })}${btn('Всё', { cls: 'p', icon: 'download', act: 'toast:Файл english-backup-2026-12-15.zip скачан' })}</div>`, 'tight'));
      const imp = s === 'idle' ? block('ИМПОРТ', bb(`<label class="drop">${icon('upload')}<span>Выбери файл копии (.json или .zip)</span></label>`, 'tight'))
        : block(s === 'done' ? 'ИМПОРТ · ГОТОВО' : 'ИМПОРТ · english-backup-2026-12-02.zip', rows([row({ t: 'Попытки', v: '2 341', vs: s === 'done' ? 'добавлено 120' : 'новых 120', cls: 'det' }), row({ t: 'Сессии', v: '54', vs: 'новых 3', cls: 'det' }), row({ t: 'Записи голоса', v: '86', vs: 'новых 4 · 6,2 МБ', cls: 'det' }), row({ t: 'Прогресс конструкций', v: '48', vs: 'объединится по дате', cls: 'det' })]) + bb(s === 'done' ? `<div class="verdict ok"><span class="ic">${icon('check')}</span>Импортировано · 127 новых записей</div>` : `${seg([['merge', 'Объединить'], ['replace', 'Заменить всё']], 'merge', { name: 'mergemode', label: 'Как импортировать' })}<p class="meta">Объединить: добавит только новое, ничего не удалит. Заменить: сотрёт текущие данные.</p><div class="btns">${btn('Отмена', { act: 'back' })}${btn('Объединить', { cls: 'p', rep: 'backup?s=done' })}</div>`));
      return `<div class="board enter">${exp}${imp}</div>`;
    },
  };

  S.storage = {
    name: 'Хранилище', parent: 'settings',
    states: [['normal', 'Обычно'], ['unprotected', 'Без защиты'], ['clean', 'Очистка']],
    top: () => topBack('Хранилище'),
    body(s) {
      const parts = [['Записи голоса', 41.3, 'var(--c3-chart)'], ['Озвучка фраз', 6.1, 'color-mix(in srgb,var(--c3-mut) 60%,transparent)'], ['Прогресс и история', 0.8, 'var(--c3-acc-fill)']];
      const use = block('ЗАНЯТО · 48,2 МБ ИЗ 2,1 ГБ', bb(`<div class="usage">${parts.map(([, v, c]) => `<i style="width:${Math.max(1.5, v / 48.2 * 100 * 0.6)}%;background:${c}"></i>`).join('')}</div>`, 'tight') + rows(parts.map(([t, v, c]) => row({ lead: `<i class="dot" style="background:${c};width:10px;height:10px"></i>`, t, v: `${num(v, 1)} МБ`, cls: 'det' }))));
      const prot = block('ЗАЩИТА ОТ ОЧИСТКИ', rows([row({ t: 'Не удалять данные браузером', s: s === 'unprotected' ? 'Выключено: браузер может стереть всё при нехватке места' : 'Включено', toggle: true, sw: s !== 'unprotected' })]));
      const clean = block('ОЧИСТКА', rows([row({ t: 'Записи старше 90 дней', s: '23 записи · 12,4 МБ', right: btn('Удалить', { cls: 's d', act: 'toast:23 записи удалены · Отменить' }) }), row({ t: 'Кэш озвучки', s: 'Скачается снова при надобности · 6,1 МБ', right: btn('Очистить', { cls: 's', act: 'toast:Кэш очищен' }) })]));
      const bk = block(null, rows([row({ lead: 'archive', t: 'Резервная копия', s: 'Последняя: 2 дек', go: 'backup' })]));
      return `<div class="board enter">${use}${prot}${clean}${bk}</div>`;
    },
  };

  S.settings = {
    name: 'Настройки', parent: 'home',
    states: [['main', 'Настройки']],
    top: () => topBack('Настройки'),
    body() {
      const th = (window.APP && window.APP.themePref) || 'auto';
      return `<div class="board enter">${block('ВИД', bb(`${seg([['light', 'Светлая'], ['dark', 'Тёмная'], ['auto', 'Авто']], th, { name: 'theme', label: 'Тема' })}<p class="meta">Авто — как в системе телефона.</p>`, 'tight') + rows([row({ t: 'Меньше анимации', s: 'Без движения и размытия', toggle: true, sw: false })]))}
        ${block('ОЗВУЧКА', bb(`<span class="sec">Голос</span>${seg([['neural', 'Нейронный'], ['system', 'Системный']], 'neural', { name: 'voice', label: 'Голос' })}<span class="sec">Скорость фраз</span>${speedSeg('1')}${btn('Послушать пример', { cls: 'm', icon: 'play', act: 'play' })}`, 'tight'))}
        ${block('ТРЕНИРОВКИ', bb(`<span class="sec">Время по умолчанию, мин</span>${seg([['5', '5'], ['10', '10'], ['20', '20'], ['30', '30'], ['60', '60'], ['0', '∞']], '20', { name: 'defmin', label: 'Время по умолчанию' })}`, 'tight') + rows([row({ t: 'Показывать текст при аудировании', s: 'Сразу, без прослушивания', toggle: true, sw: false }), row({ t: 'Пройти диагностику заново', s: 'Последняя: 1 дек', go: 'diag' })]))}
        ${block('ДАННЫЕ', rows([row({ lead: 'disk', t: 'Хранилище', s: '48,2 МБ', go: 'storage' }), row({ lead: 'archive', t: 'Резервная копия', s: 'Последняя: 2 дек', go: 'backup' }), row({ lead: 'spark', t: 'Практика с ChatGPT', s: 'Промпт, отчёты, экспорт статистики', go: 'ai' })]))}
        ${block('О ПРИЛОЖЕНИИ', rows([row({ t: 'Версия', v: '0.4.0', cls: 'det' }), row({ t: 'Проверить обновления', act: 'toast:Установлена последняя версия', chev: true })]))}</div>`;
    },
  };

  window.SCREENS = S;
})();
