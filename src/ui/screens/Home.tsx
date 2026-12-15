// Сегодня: plan with the time picker, due count, streak, weak spots, last session. States: plan, first, resume, done, unlimited.
import { useEffect, useMemo, useState } from 'react';
import { dueStates, type SessionMinutes } from '../../engine';
import { homeModel, plural, skippedRecord, weekdayDate } from '../../session';
import { listRecordings } from '../../storage';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, Button, Buttons, FactTiles, Icon, IconButton, LadderDots, MINUTE_ITEMS, PlanList, Row, Rows, Segmented, TopRoot, WeekStrip, useToast } from '../components';
import { useNav } from '../router';
import { AppScreen } from './frame';
import { stageNumberOf } from './util';

const MB = (n: number) => `${(n / 1048576).toFixed(1).replace('.', ',')} МБ`;

export function Home() {
  const app = useApp();
  const { go } = useNav();
  const toast = useToast();
  const now = Date.now();
  const [minutes, setMinutes] = useState<SessionMinutes>(app.settings.defaultMinutes);
  const [rec, setRec] = useState({ n: 0, size: 0 });
  useEffect(() => { void listRecordings().then((rs) => setRec({ n: rs.length, size: rs.reduce((s, r) => s + r.size, 0) })); }, []);
  const m = useMemo(
    () => homeModel({ content: app.content, learner: app.learner, attempts: app.attempts, sessions: app.sessions, diagnostic: app.diagnostic, minutes, defaultMinutes: app.settings.defaultMinutes, now }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [app.content, app.learner, app.attempts, app.sessions, app.diagnostic, minutes, app.settings.defaultMinutes],
  );

  const pick = (v: string) => { const next: SessionMinutes = v === 'unlimited' ? 'unlimited' : (Number(v) as SessionMinutes); setMinutes(next); void app.patchSettings({ defaultMinutes: next }); };
  async function begin(mins: SessionMinutes) {
    const s = await app.beginSession(mins);
    const t = s.queue[0];
    if (!t) { toast('На сегодня заданий нет'); return; }
    go(`train-${t.mode.toLowerCase()}`);
  }
  const resumeTask = app.active?.queue[app.active.cursor];

  const picker = <Segmented items={MINUTE_ITEMS} value={String(minutes)} onChange={pick} large={false} label="Время на сегодня" name="minutes" />;
  const label = minutes === 'unlimited' ? 'без лимита' : `${minutes} мин`;
  let hero;
  if (m.state === 'first') {
    hero = (
      <Block head="НАЧАЛО">
        <BlockBody tight>
          <p className="title">Узнаем, с чего начать</p>
          <p className="sec">Диагностика на 15–20 минут: чтение, слух, перевод и три короткие записи голоса. То, что ты уже знаешь, пропустим.</p>
          <Buttons><Button kind="p" onClick={() => go('diag')}>Пройти диагностику</Button></Buttons>
          <Buttons><Button kind="q" onClick={() => void app.saveDiagnostic(skippedRecord(now, now))}>Начать без неё</Button></Buttons>
        </BlockBody>
      </Block>
    );
  } else if (m.state === 'resume' && m.resume) {
    hero = (
      <Block head="СЕССИЯ НЕ ЗАКОНЧЕНА">
        <BlockBody tight>
          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}><span className="kpi">{m.resume.done} из {m.resume.total}</span><span className="sec">осталось {m.resume.leftMin} мин</span></div>
          <div className="prog" style={{ height: 'auto', padding: 0 }}>{Array.from({ length: Math.min(m.resume.total, 40) }, (_, i) => <i key={i} className={i < m.resume!.done ? 'done' : ''} />)}</div>
          <Buttons>
            <Button onClick={() => void begin(minutes)}>Начать заново</Button>
            <Button kind="p" onClick={() => resumeTask && go(`train-${resumeTask.mode.toLowerCase()}`)}>Продолжить</Button>
          </Buttons>
        </BlockBody>
      </Block>
    );
  } else if (m.state === 'done' && m.today) {
    hero = (
      <Block head="ПЛАН НА СЕГОДНЯ">
        <BlockBody tight>
          <div className="verdict ok"><span className="ic"><Icon name="check" /></span>Выполнен · {m.today.minutes} мин · {m.today.tasks} {plural(m.today.tasks, 'задание', 'задания', 'заданий')}</div>
          <p className="sec">{m.dueCount > 0 ? `К повторению сейчас: ${m.dueCount}.` : 'Ближайшие повторения появятся позже.'}</p>
          <Buttons>
            <Button onClick={() => { const last = app.sessions.find((s) => s.status === 'done'); go(last ? `summary?id=${last.id}` : 'home'); }}>Итоги</Button>
            <Button kind="p" onClick={() => void begin(5)}>Ещё 5 минут</Button>
          </Buttons>
        </BlockBody>
      </Block>
    );
  } else {
    hero = (
      <Block head={`ПЛАН НА СЕГОДНЯ · ${label.toUpperCase()}`} id="plan">
        <BlockBody tight>
          {picker}
          <PlanList rows={m.plan.map((r) => ({ icon: r.icon as never, name: r.name, minutes: r.minutes, ...(r.count ? { count: r.count } : {}) }))} />
          {minutes === 'unlimited' && <p className="meta">Задания идут по кругу, пока не остановишься. Прогресс сохраняется после каждого.</p>}
          <Buttons><Button kind="p" data-testid="start" onClick={() => void begin(minutes)}>Начать{minutes === 'unlimited' ? '' : ` · ${minutes} мин`}</Button></Buttons>
        </BlockBody>
      </Block>
    );
  }

  const dueSkills = dueStates(app.learner.skills, now);
  const dueIds = [...new Set(dueSkills.map((s) => s.constructionId))].slice(0, 6);
  return (
    <AppScreen
      state={m.state}
      top={<TopRoot title="Сегодня" sub={weekdayDate(now)} right={<><span className="pill" title="Дней подряд"><Icon name="flame" />{m.streak}</span><IconButton name="gear" label="Настройки" onClick={() => go('settings')} /></>} />}
    >
      <Board>
        {hero}
        <Block head="СЕГОДНЯ">
          <BlockBody tight>
            <FactTiles items={[{ value: m.dueCount, label: 'к повторению', acc: true }, { value: m.streak, label: plural(m.streak, 'день подряд', 'дня подряд', 'дней подряд') }, { value: m.newCount, label: plural(m.newCount, 'новая', 'новые', 'новых') }]} />
            <WeekStrip days={m.week} />
          </BlockBody>
        </Block>
        {m.weak.length > 0 && (
          <Block head={`СЛАБЫЕ МЕСТА · ${m.weakTotal}`} act={{ label: 'Все', onClick: () => go('weak') }}>
            <Rows>{m.weak.map((w) => <Row key={w.constructionId} title={w.pattern} sub={w.why} onClick={() => go(`construction?id=${w.constructionId}`)} />)}</Rows>
          </Block>
        )}
        <Block head="ГОЛОС">
          <Rows>
            <Row lead="mic" title="Запись голоса" sub={rec.n ? `${rec.n} ${plural(rec.n, 'запись', 'записи', 'записей')} · ${MB(rec.size)}` : 'Записей пока нет'} onClick={() => go('record')} />
            <Row lead="lab" title="Голосовая лаборатория" sub="Мелодия, темп, паузы" onClick={() => go('lab')} />
            <Row lead="spark" title="Практика с ChatGPT" sub="Промпт и импорт отчёта" onClick={() => go('ai')} />
          </Rows>
        </Block>
        {m.last && (
          <Block head="ПОСЛЕДНЯЯ СЕССИЯ" act={{ label: 'История', onClick: () => go('history') }}>
            <Rows><Row title={m.last.title} sub={m.last.sub} onClick={() => go(`summary?id=${m.last!.sessionId}`)} testId="last-session" /></Rows>
          </Block>
        )}
        {dueIds.length > 0 && (
          <Block head={`К ПОВТОРЕНИЮ СЕГОДНЯ · ${dueIds.length}`} className="wide-only" act={{ label: 'Библиотека', onClick: () => go('library') }}>
            <Rows>{dueIds.map((id) => {
              const c = app.content.byId.get(id);
              return c ? <Row key={id} title={c.pattern} sub={c.meaningRu} right={<LadderDots stage={stageNumberOf(app.learner, id)} />} onClick={() => go(`construction?id=${id}`)} /> : null;
            })}</Rows>
          </Block>
        )}
      </Board>
    </AppScreen>
  );
}
