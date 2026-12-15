// История: finished sessions by month; a row opens the session summary (Summary, state past).
import { useMemo, useState } from 'react';
import { historyModel, historyMonths, minutesLabel } from '../../models';
import { plural } from '../../session';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, Button, Row, Rows, TopBack } from '../components';
import { useNav } from '../router';
import { AppScreen } from './frame';

const PAGE = 20;

export function History() {
  const app = useApp();
  const { go, back } = useNav();
  const [limit, setLimit] = useState(PAGE);
  const h = useMemo(() => historyModel({ sessions: app.sessions, attempts: app.attempts }), [app.sessions, app.attempts]);
  const { months, hidden } = useMemo(() => historyMonths(h.rows, limit), [h.rows, limit]);
  return (
    <AppScreen top={<TopBack title="История" sub={`${h.total} ${plural(h.total, 'сессия', 'сессии', 'сессий')}`} onBack={back} />} state="list">
      {h.total === 0 ? (
        <Block><BlockBody><p className="sec" data-testid="history-empty">Сессий пока нет. Закончи первую, и она появится здесь.</p></BlockBody></Block>
      ) : (
        <Board>
          {months.map((mo, i) => (
            <Block key={mo.key} head={`${mo.label} · ${mo.sessions} ${plural(mo.sessions, 'СЕССИЯ', 'СЕССИИ', 'СЕССИЙ')} · ${minutesLabel(mo.minutes).toUpperCase()}`}>
              <Rows>{mo.rows.map((r) => <Row key={r.sessionId} title={r.title} sub={r.sub} value={r.value} valueSub="без подсказки" testId="history-row" onClick={() => go(`summary?id=${r.sessionId}`)} />)}</Rows>
              {i === months.length - 1 && hidden > 0 && (
                <BlockBody><Button kind="q" size="m" onClick={() => setLimit(limit + PAGE)}>Показать ещё {Math.min(hidden, PAGE)}</Button></BlockBody>
              )}
            </Block>
          ))}
        </Board>
      )}
    </AppScreen>
  );
}
