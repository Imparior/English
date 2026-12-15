// Статистика: 7 indicators from checks (counts, never percents), activity, ladder, weak spots, history. States: week, month, all, empty.
import { useMemo, useState } from 'react';
import { PERIOD_ITEMS, type Period, answersWord, statsModel } from '../../models';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, Capsule, Hint, IconButton, Row, Rows, TopRoot } from '../components';
import { BarChart, LadderBar, Sparkline } from '../components/charts';
import { useNav, useRoute } from '../router';
import { AppScreen } from './frame';

const isPeriod = (v: string | null): v is Period => v === 'week' || v === 'month' || v === 'all';

export function Stats() {
  const app = useApp();
  const { go } = useNav();
  const route = useRoute();
  const initial = route.params.get('p');
  const [period, setPeriod] = useState<Period>(isPeriod(initial) ? initial : 'week');
  const m = useMemo(
    () => statsModel({ content: app.content, learner: app.learner, attempts: app.attempts, sessions: app.sessions, period, now: Date.now() }),
    [app.content, app.learner, app.attempts, app.sessions, period],
  );
  const act = m.activity;
  const activity = (
    <Block head={`АКТИВНОСТЬ · ${act.totalLabel.toUpperCase()}`}>
      <BlockBody tight>
        <BarChart bars={act.bars.map((b) => ({ label: b.label, value: b.minutes, quiet: b.quiet }))} max={act.max} ticks={act.ticks} label="Минуты по дням" />
        <p className="meta">{act.note}</p>
      </BlockBody>
    </Block>
  );
  return (
    <AppScreen top={<TopRoot title="Статистика" right={<IconButton name="share" label="Экспорт для ИИ" onClick={() => go('ai?s=export')} />} />} state={m.empty ? 'empty' : period}>
      <div className="tools"><Capsule items={PERIOD_ITEMS} value={period} onChange={setPeriod} name="period" /></div>
      <Board>
        {m.empty ? (
          <>
            <Block head="ПОКАЗАТЕЛИ">
              <BlockBody tight>
                <p className="sec" data-testid="stats-empty">Пока мало данных. Уровень считается только по проверкам и отложенным проверкам: первые появятся через 3 дня занятий.</p>
              </BlockBody>
            </Block>
            {activity}
          </>
        ) : (
          <>
            <Block head="7 ПОКАЗАТЕЛЕЙ · ТОЛЬКО ПРОВЕРКИ">
              <div>
                {m.indicators.map((r) => (
                  <button key={r.key} type="button" className="ind r" style={{ display: 'grid' }} data-testid={`ind-${r.key}`} onClick={() => go('weak')}>
                    <span><span className="t">{r.title}</span><span className="s">{r.sub}</span></span>
                    <span className="v"><b>{r.value}</b>{r.delta && <span className={r.deltaKind}>{r.delta}</span>}</span>
                    <Sparkline values={r.spark} />
                  </button>
                ))}
              </div>
              {m.unverified && (
                <BlockBody tight>
                  <Hint icon="info"><span data-testid="unverified">{m.unverified.count} {answersWord(m.unverified.count)} ещё не проверено AI (из {m.unverified.of} за период): засчитано шаблоном или твоей оценкой.</span></Hint>
                </BlockBody>
              )}
            </Block>
            {activity}
            <Block head={`ЛЕСТНИЦА · ${m.ladder.introduced} ИЗ ${m.ladder.total}`} act={{ label: 'Библиотека', onClick: () => go('library') }}>
              <BlockBody tight><LadderBar counts={m.ladder.counts} names={m.ladder.names} /></BlockBody>
            </Block>
            {m.weak.total > 0 && (
              <Block head={`СЛАБЫЕ МЕСТА · ${m.weak.total}`} act={{ label: 'Все', onClick: () => go('weak') }}>
                <Rows>{m.weak.rows.map((w) => <Row key={w.constructionId} title={w.pattern} sub={w.why} onClick={() => go(`construction?id=${w.constructionId}`)} />)}</Rows>
              </Block>
            )}
          </>
        )}
        {m.history.total > 0 && (
          <Block head={`ИСТОРИЯ · ${m.history.total} СЕССИЙ`} act={{ label: 'Все', onClick: () => go('history') }}>
            <Rows>{m.history.rows.map((h) => <Row key={h.sessionId} title={h.title} sub={h.sub} value={h.value} valueSub="без подсказки" onClick={() => go(`summary?id=${h.sessionId}`)} />)}</Rows>
          </Block>
        )}
      </Board>
    </AppScreen>
  );
}
