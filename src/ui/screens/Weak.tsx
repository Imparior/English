// Слабые места: constructions with errors in the last 30 days, most errors first, with the error tags and counts.
import { useMemo } from 'react';
import { weakModel } from '../../models';
import { useApp } from '../app-data';
import { Block, BlockBody, Board, Button, Buttons, Chip, Chips, Row, Rows, TopBack, useToast } from '../components';
import { useNav } from '../router';
import { AppScreen } from './frame';

export function Weak() {
  const app = useApp();
  const { go, back } = useNav();
  const toast = useToast();
  const m = useMemo(() => weakModel({ content: app.content, learner: app.learner, attempts: app.attempts, now: Date.now() }), [app.content, app.learner, app.attempts]);
  async function train() {
    const s = await app.beginSession(10);
    const t = s.queue[0];
    if (!t) { toast('На сегодня заданий нет'); return; }
    go(`train-${t.mode.toLowerCase()}`);
  }
  return (
    <AppScreen top={<TopBack title="Слабые места" sub={m.total ? String(m.total) : undefined} onBack={back} />} state={m.total ? 'list' : 'empty'}>
      {m.total === 0 ? (
        <Block><BlockBody><p className="sec" data-testid="weak-empty">Слабых мест нет. Здесь появятся конструкции, в которых ошибаешься чаще всего.</p></BlockBody></Block>
      ) : (
        <>
          <Block>
            <BlockBody>
              <p className="sec">Конструкции с ошибками за 30 дней, сначала частые. План берёт слабые места после повторений, по 2–3 задания на каждое.</p>
              <Buttons><Button kind="p" data-testid="train-weak" onClick={() => void train()}>Потренировать · 10 мин</Button></Buttons>
            </BlockBody>
          </Block>
          <Board>
            {m.rows.map((r) => (
              <Block key={r.constructionId}>
                <Rows><Row title={r.pattern} sub={r.why} onClick={() => go(`construction?id=${r.constructionId}`)} /></Rows>
                {r.tags.length > 0 && <BlockBody tight><Chips>{r.tags.map((t) => <Chip key={t.tag} small readOnly count={t.n}>{t.ru}</Chip>)}</Chips></BlockBody>}
              </Block>
            ))}
          </Board>
        </>
      )}
    </AppScreen>
  );
}
