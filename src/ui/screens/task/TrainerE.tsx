// E · Аудирование: listen (system voice, speed 0.6 .. 1.15), then open the text and tap the block you did not hear.
import { useState } from 'react';
import type { HintUse } from '../../../engine';
import { FAST_MS, evaluateBlocks } from '../../../session';
import { deviceEnglishVoice } from '../../../voice';
import { Block, BlockBody, BigPlay, Button, ConstructionCard, Foot, Hint, MeaningBlocks, ModeHead, SpeedPicker, TaskCard, TaskLayout, Verdict, AnswerLine } from '../../components';
import { MODE_META, stageName, useSpeech, useTaskClock } from './shared';
import type { SaveInfo, TrainerProps } from './types';

export function TrainerE({ rt, settings, queue, save, next, skip, busy }: TrainerProps) {
  const { example, construction: c } = rt;
  const ex = example!;
  const clock = useTaskClock();
  const speech = useSpeech();
  const [rate, setRate] = useState(settings.ttsRate);
  const [plays, setPlays] = useState(0);
  const [slow, setSlow] = useState(false);
  const [revealed, setRevealed] = useState(settings.showListeningText);
  // the English text was on screen while he listened (shown before the first play, or the "show the text at once" setting): that is a hint, not listening
  const [textShown, setTextShown] = useState(settings.showListeningText);
  const noVoice = !speech.available || deviceEnglishVoice() === 'no';
  const [marked, setMarked] = useState<Set<number>>(new Set());
  const [done, setDone] = useState<{ result: number; info: SaveInfo } | null>(null);

  async function play() {
    clock.markInput();
    if (speech.playing) { speech.stop(); return; }
    if (!speech.available) return;
    if (rate < 0.9) setSlow(true);
    setPlays((n) => n + 1);
    await speech.speak(ex.en, rate);
  }
  async function finish() {
    const t = clock.take();
    const hintsUsed: HintUse[] = [
      ...(slow ? [{ kind: 'slow-playback', text: `rate ${rate}` }] : []),
      ...(textShown ? [{ kind: 'text-shown', text: plays === 0 ? 'shown before the first play' : 'shown while listening' }] : []),
    ];
    const o = { ...evaluateBlocks(ex, [...marked], { hintsUsed, latencyMs: t.latencyMs, durationMs: t.durationMs, fastMs: FAST_MS.E }), plays, textShown };
    setDone({ result: o.result, info: await save(o) });
  }
  const toggle = (i: number) => setMarked((m) => { const n = new Set(m); if (n.has(i)) n.delete(i); else n.add(i); return n; });
  const review = !!done;

  const head = <ModeHead mode="E" name={MODE_META.E.name} help={review ? undefined : revealed ? 'Нажми на часть, которую не расслышал' : 'Послушай фразу'} />;
  const a = (
    <TaskCard>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 14, padding: '8px 0' }}>
        <BigPlay playing={speech.playing} onClick={() => void play()} />
        <span className="sec" data-testid="plays">{speech.available ? (plays ? `Прослушано ${plays} ${plays === 1 ? 'раз' : 'раза'}` : 'Нажми и слушай') : 'Озвучка в этом браузере недоступна'}</span>
      </div>
      <SpeedPicker rate={rate} onChange={setRate} />
      {!revealed
        ? <p className="meta" style={{ textAlign: 'center' }}>Текст скрыт. Сначала послушай.</p>
        : <MeaningBlocks blocks={ex.blocks} marked={marked} onToggle={review ? undefined : toggle} showRu={review ? 'all' : 'marked'} disabled={review} />}
      {noVoice && !revealed && <Hint icon="info">На устройстве нет английского голоса: послушать фразу не получится. Это задание можно пропустить, текст без слуха засчитывается как подсказка.</Hint>}
    </TaskCard>
  );
  let b;
  if (done) {
    const unclear = [...marked].sort((x, y) => x - y).map((i) => ex.blocks[i]!);
    const kind = done.result >= 2 ? 'ok' : done.result === 1 ? 'mid' : 'no';
    b = (
      <>
        <Block><BlockBody>
          <Verdict kind={kind} testId="verdict">{kind === 'ok' ? 'Расслышал всё' : unclear.length === 1 ? 'Не расслышал 1 часть' : `Не расслышал ${unclear.length} ${unclear.length < 5 ? 'части' : 'частей'}`}</Verdict>
          <AnswerLine label="Перевод">{ex.ru}</AnswerLine>
        </BlockBody></Block>
        <ConstructionCard pattern={c.pattern} meaningRu={c.meaningRu} stage={done.info.stage} stageName={stageName(done.info.stage)} example={{ en: ex.en, ru: ex.ru }} />
      </>
    );
  } else {
    b = <Block head="СКОРОСТЬ"><BlockBody tight><p className="sec">0,6–1,15 от обычной. Высота голоса не меняется. Замедление ниже 0,9 и текст, открытый до прослушивания, отмечаются как подсказка.</p></BlockBody></Block>;
  }
  const foot = done ? <Foot><Button kind="p" data-testid="next" disabled={busy} onClick={() => void next()}>Дальше</Button></Foot>
    : !revealed ? <Foot>{noVoice && skip && <Button data-testid="skip" disabled={busy} onClick={() => void skip()}>Пропустить</Button>}<Button kind="p" data-testid="reveal" onClick={() => { clock.markInput(); setRevealed(true); if (plays === 0) setTextShown(true); }}>Показать текст</Button></Foot>
      : marked.size === 0
        ? <Foot><Button kind="p" data-testid="done" disabled={busy} onClick={() => void finish()}>Всё расслышал</Button></Foot>
        : <Foot><Button kind="p" data-testid="done" disabled={busy} onClick={() => void finish()}>Готово</Button></Foot>;
  return <TaskLayout head={head} a={a} b={b} c={queue} foot={foot} reviewSplitOnly={!review} />;
}
