// ConstructionDetail: Block head (pattern, meaning, ladder) + explanation + pitfall + examples + skills + confusables + recent attempts with the learner's exact answers.
// Used by the `construction` route and, from 600 px, as the right pane of the library.
import { useMemo, useState } from 'react';
import { constructionModel, attemptWord } from '../../models';
import { useApp } from '../app-data';
import { Block, BlockBody, Hint, LadderDots, Pattern, Row, Rows, StatusWord } from '../components';
import { useNav } from '../router';
import { MODE_META, useSpeech } from './task/shared';

const SHOWN = 6;

export function ConstructionDetail({ id, onPick }: { id: string; onPick?: (id: string) => void }) {
  const app = useApp();
  const { go } = useNav();
  const speech = useSpeech();
  const [all, setAll] = useState(false);
  const [playing, setPlaying] = useState<string | null>(null);
  const m = useMemo(
    () => constructionModel({ content: app.content, learner: app.learner, attempts: app.attempts, id, now: Date.now() }),
    [app.content, app.learner, app.attempts, id],
  );
  if (!m) return <Block><BlockBody><p className="sec">Такой конструкции нет.</p></BlockBody></Block>;
  const c = m.construction;
  const open = (to: string) => (onPick ? onPick(to) : go(`construction?id=${to}`));
  const shown = all ? m.examples : m.examples.slice(0, SHOWN);
  const play = async (exId: string, text: string) => {
    setPlaying(exId);
    await speech.speak(text, app.settings.ttsRate);
    setPlaying(null);
  };
  return (
    <>
      <Block head={`ЮНИТ ${c.unit}`}>
        <BlockBody tight>
          <Pattern pattern={c.pattern} />
          <p className="ru" data-testid="meaning">{c.meaningRu}</p>
          <div className="sec" style={{ display: 'flex', alignItems: 'center', gap: 8 }} data-testid="stage">
            <LadderDots stage={m.row.stage} now /> {m.row.introduced ? `${m.stageName} · ступень ${m.row.stage} из 8` : 'Ещё не начата'}
          </div>
        </BlockBody>
      </Block>
      <Block head="КАК РАБОТАЕТ">
        <BlockBody tight>
          <p data-testid="explain">{c.explainRu}</p>
          {c.ruPitfall && <Hint icon="warn"><span data-testid="pitfall">{c.ruPitfall}</span></Hint>}
        </BlockBody>
      </Block>
      {m.examples.length > 0 && (
        <Block head={`ПРИМЕРЫ · ${m.examples.length}`} act={m.examples.length > SHOWN ? { label: all ? 'Меньше' : 'Все', onClick: () => setAll(!all) } : undefined}>
          <Rows>
            {shown.map((e) => (
              <Row key={e.id} lead={playing === e.id ? 'pause' : 'speak'} title={e.en} sub={e.ru} className="en-row" testId="example" onClick={() => void play(e.id, e.en)} chev={false} />
            ))}
          </Rows>
          {!speech.available && <BlockBody tight><p className="meta">Озвучка не поддерживается в этом браузере.</p></BlockBody>}
        </Block>
      )}
      <Block head="НАВЫКИ">
        <Rows>
          {m.skills.map((s) => (
            <Row key={s.track} dense title={s.name} sub={`${s.modes}${s.intervalDays ? ` · интервал ${s.intervalDays} дн` : ''}`} value={s.due} testId="skill" />
          ))}
        </Rows>
      </Block>
      {m.confused.length > 0 && (
        <Block head="ПУТАЮ С">
          <Rows>{m.confused.map((x) => <Row key={x.id} title={x.pattern} sub={x.meaningRu} onClick={() => open(x.id)} />)}</Rows>
        </Block>
      )}
      <Block head={`ПОСЛЕДНИЕ ПОПЫТКИ${m.attemptsTotal ? ` · ${m.attemptsTotal}` : ''}`}>
        {m.recent.length === 0 ? <BlockBody tight><p className="sec">Попыток пока нет.</p></BlockBody> : (
          <Rows>
            {m.recent.map((a) => {
              const w = attemptWord(a);
              return (
                <Row key={a.id} dense wrap testId="recent-attempt" title={a.when}
                  sub={<><span style={{ display: 'block' }}>{a.mode} · {MODE_META[a.mode].name}{a.aiVerdict ? ` · ${a.aiVerdict}` : ''}</span>
                    {a.answer !== null && <span style={{ display: 'block', whiteSpace: 'normal', color: 'var(--c3-ink)' }} data-testid="recent-answer">{a.answer}</span>}</>}
                  right={<StatusWord kind={w.kind}>{w.word}</StatusWord>} />
              );
            })}
          </Rows>
        )}
      </Block>
    </>
  );
}
