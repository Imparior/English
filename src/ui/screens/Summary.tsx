// Итоги сессии. States: today (right after a session: streak, foot «Ещё 5 минут» / «Готово»), past (from history, no foot).
import { useEffect } from 'react';

import { clock, plural, streakDays, summarize, weekdayDate } from '../../session';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, Button, Chip, Chips, FactTiles, Foot, LadderDots, Row, Rows, TopBack, Verdict } from '../components';
import { navigate, useNav, useRoute } from '../router';
import { AppScreen } from './frame';
import { MODE_META, stageName } from './task/shared';

export function Summary() {
  const app = useApp();
  const route = useRoute();
  const { go, back } = useNav();
  const id = route.params.get('id');
  const today = route.params.get('s') === 'today';
  const session = app.sessions.find((s) => s.id === id) ?? app.sessions.find((s) => s.status === 'done');
  useEffect(() => { if (!session) navigate('home', { replace: true }); }, [session]);
  if (!session) return null;
  const now = Date.now();
  const sum = summarize(session, app.attempts, app.content, app.learner, now);
  const streak = streakDays(app.attempts, now);
  const planned = session.plannedMinutes === 'unlimited' ? 'без лимита' : `${session.plannedMinutes} мин`;

  const top = today
    ? <TopBack title="Итоги сессии" onBack={() => navigate('home', { replace: true })} />
    : <TopBack title={weekdayDate(session.startedAt)} sub={clock(session.startedAt)} onBack={back} />;
  return (
    <AppScreen flow top={top} state={today ? 'today' : 'past'}
      layers={undefined}
    >
      <Board>
        <Block head={today ? 'СЕССИЯ ЗАКОНЧЕНА' : `СЕССИЯ · ${planned.toUpperCase()}`}>
          <BlockBody tight>
            <FactTiles items={[{ value: sum.tasks, label: plural(sum.tasks, 'задание', 'задания', 'заданий') }, { value: sum.clean, label: 'без подсказки' }, { value: sum.minutes, label: plural(sum.minutes, 'минута', 'минуты', 'минут') }]} />
            {today && streak > 0 && <Verdict kind="ok" icon="flame">{streak} {plural(streak, 'день', 'дня', 'дней')} подряд</Verdict>}
          </BlockBody>
        </Block>
        {sum.moves.length > 0 && (
          <Block head={`ПРОДВИНУЛИСЬ ПО ЛЕСТНИЦЕ · ${sum.moves.length}`}>
            <Rows>{sum.moves.map((m) => (
              <Row key={m.constructionId} title={m.pattern} sub={`${m.from > 0 ? stageName(Math.min(8, m.from + 1)) : 'Новая'} → ${stageName(Math.min(8, m.to + 1))}`} right={<LadderDots stage={Math.min(8, m.to + 1)} now />} onClick={() => go(`construction?id=${m.constructionId}`)} />
            ))}</Rows>
          </Block>
        )}
        <Block head="ПО ВИДАМ ЗАДАНИЙ">
          <Rows>{sum.byMode.map((m) => <Row key={m.mode} dense lead={MODE_META[m.mode].icon} title={MODE_META[m.mode].name} value={`${m.clean} из ${m.n}`} valueSub="без подсказки" />)}</Rows>
        </Block>
        {sum.errorTags.length > 0 && (
          <Block head={`ОШИБКИ НА РАЗБОР · ${sum.errorTags.reduce((n, t) => n + t.n, 0)}`}>
            <BlockBody tight><Chips>{sum.errorTags.map((t) => <Chip key={t.tag} count={t.n}>{t.ru}</Chip>)}</Chips><p className="sec">Попадут в разбор ошибок на следующей сессии.</p></BlockBody>
          </Block>
        )}
        {sum.upcoming.length > 0 && (
          <Block head="ДАЛЬШЕ">
            <Rows>{sum.upcoming.map((u) => <Row key={u.label} dense title={u.label} value={u.count} valueSub={plural(u.count, 'карточка', 'карточки', 'карточек')} />)}</Rows>
          </Block>
        )}
      </Board>
      {today && (
        <Foot>
          <Button onClick={async () => { const s = await app.beginSession(5); const t = s.queue[0]; navigate(t ? `train-${t.mode.toLowerCase()}` : 'home', { replace: true }); }}>Ещё 5 минут</Button>
          <Button kind="p" data-testid="finish" onClick={() => navigate('home', { replace: true })}>Готово</Button>
        </Foot>
      )}
    </AppScreen>
  );
}
