// A · Понимание: read the sentence in meaning blocks, tap what you did not understand. Stage 1 ("learn") shows the construction first.
import { useState } from 'react';
import { type HintUse } from '../../../engine';
import { FAST_MS, evaluateBlocks } from '../../../session';
import { Block, BlockBody, Button, ConstructionCard, Hint, Icon, MeaningBlocks, ModeHead, TaskCard, TaskLayout, Verdict, AnswerLine, Foot } from '../../components';
import { MODE_META, stageName, useSpeech, useTaskClock } from './shared';
import type { SaveInfo, TrainerProps } from './types';

export function TrainerA({ rt, queue, save, next, busy }: TrainerProps) {
  const { task, example, construction: c } = rt;
  const ex = example!;
  const learn = task.phase === 'learn';
  const clock = useTaskClock();
  const speech = useSpeech();
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [translation, setTranslation] = useState(false);
  const [done, setDone] = useState<{ result: number; info: SaveInfo; unclear: number[] } | null>(null);
  const hints: HintUse[] = translation ? [{ kind: 'translation', text: ex.ru }] : [];

  const toggle = (i: number) => { clock.markInput(); setMarked((m) => { const n = new Set(m); if (n.has(i)) n.delete(i); else n.add(i); return n; }); };
  async function finish(withTranslation = translation) {
    const t = clock.take();
    const o = evaluateBlocks(ex, [...marked], { hintsUsed: withTranslation ? [{ kind: 'translation', text: ex.ru }] : hints, latencyMs: t.latencyMs, durationMs: t.durationMs, fastMs: FAST_MS.A, learn });
    const info = await save(o);
    setDone({ result: o.result, info, unclear: [...marked] });
  }

  const player = (
    <div className="player">
      <button type="button" className="play p" aria-label="Слушать" onClick={() => void speech.speak(ex.en, 1)} disabled={!speech.available}><Icon name={speech.playing ? 'pause' : 'play'} /></button>
      <span className="sec">{speech.available ? 'Послушать фразу' : 'Озвучка недоступна'}</span>
    </div>
  );
  const review = !!done;
  const a = (
    <>
      <TaskCard>
        {player}
        <MeaningBlocks blocks={ex.blocks} marked={marked} onToggle={review ? undefined : toggle} showRu={review ? 'all' : 'marked'} disabled={review} />
        {translation && !review && <Hint icon="info">{ex.ru}</Hint>}
      </TaskCard>
      {learn && !review && <ConstructionCard head="Новая конструкция" pattern={c.pattern} meaningRu={c.meaningRu} explainRu={c.explainRu} />}
    </>
  );
  let b;
  if (done) {
    const unclear = done.unclear.map((i) => ex.blocks[i]!);
    const kind = done.result >= 2 ? 'ok' : done.result === 1 ? 'mid' : 'no';
    b = (
      <>
        <Block><BlockBody>
          <Verdict kind={kind} testId="verdict">{kind === 'ok' ? 'Понял' : kind === 'mid' ? 'Понял частично' : 'Не понял'}</Verdict>
          <AnswerLine label="Перевод">{ex.ru}</AnswerLine>
          {unclear.length > 0 && <AnswerLine label="Не понял">{unclear.map((u, i) => <span key={i}>{i > 0 && ' · '}<b>{u.en}</b> — {u.ru}</span>)}</AnswerLine>}
        </BlockBody></Block>
        <ConstructionCard pattern={c.pattern} meaningRu={c.meaningRu} stage={done.info.stage} stageName={stageName(done.info.stage)} example={{ en: ex.en, ru: ex.ru }} />
      </>
    );
  } else {
    b = <Block head="КАК ЭТО РАБОТАЕТ"><BlockBody tight><p className="sec">Отмеченные части попадут в повторение. Если понятно всё, жми «{learn ? 'Понятно' : 'Всё понятно'}».</p></BlockBody></Block>;
  }
  const foot = done
    ? <Foot><Button kind="p" disabled={busy} onClick={() => void next()}>Дальше</Button></Foot>
    : marked.size === 0
      ? <Foot>{!learn && <Button disabled={busy} onClick={() => { setTranslation(true); void finish(true); }}>Перевод</Button>}<Button kind="p" data-testid="understood" disabled={busy} onClick={() => void finish()}>{learn ? 'Понятно' : 'Всё понятно'}</Button></Foot>
      : <Foot><Button kind="p" data-testid="done" disabled={busy} onClick={() => void finish()}>Готово</Button></Foot>;
  return (
    <TaskLayout
      head={<ModeHead mode="A" name={learn ? 'Новая конструкция' : MODE_META.A.name} help={review ? (marked.size ? `Отмечено ${marked.size}` : undefined) : 'Нажми на часть, которую не понял'} />}
      a={a} b={b} c={queue} foot={foot} reviewSplitOnly={!review}
    />
  );
}
