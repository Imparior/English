// F · Шэдоуинг: the system voice says the phrase, the learner repeats it. The take is analysed in the worker; the review shows the learner's pitch
// contour (and the contour of his own earlier take of the same phrase, when there is one), measured values with units, what was not measured, self grade.
// A system TTS voice has no audio to analyse, so there is NO reference contour: the screen says so and never invents one.
import { useEffect, useState } from 'react';
import type { HintUse } from '../../../engine';
import { type Outcome, type SelfGrade, selfResult } from '../../../session';
import { findRecordingByReference } from '../../../storage';
import { useApp } from '../../app-data';
import { BigPlay, Block, BlockBody, Button, ChartLegend, Foot, Hint, ModeHead, PitchChart, Recorder, SpeedPicker, TaskCard, TaskLayout } from '../../components';
import { useVoiceTake } from '../../voice/use-take';
import { MODE_META, useSpeech, useTaskClock } from './shared';
import type { TrainerProps } from './types';
import { GradeBlock, TakeBlock, attemptNoOf } from './voice-shared';

export function TrainerF({ rt, session, learner, settings, queue, save, next, skip, setDirty }: TrainerProps) {
  const { task, example, construction: c } = rt;
  const ex = example!;
  const app = useApp();
  const clock = useTaskClock();
  const speech = useSpeech();
  const [rate, setRate] = useState(settings.ttsRate);
  const [slow, setSlow] = useState(false);
  const [plays, setPlays] = useState(0);
  const [grade, setGrade] = useState<SelfGrade | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const vt = useVoiceTake({ maxMs: 30_000, findPrev: async () => { const r = await findRecordingByReference('F', ex.en); return r ? { id: r.id, blob: r.blob } : undefined; } });
  const { rec } = vt;
  const review = !!vt.take;
  useEffect(() => { setDirty(review); }, [review, setDirty]);

  const hintsUsed: HintUse[] = slow ? [{ kind: 'slow-playback', text: `rate ${rate}` }] : [];

  async function play() {
    if (speech.playing) { speech.stop(); return; }
    if (rate < 0.9) setSlow(true);
    setPlays((n) => n + 1);
    await speech.speak(ex.en, rate);
  }
  async function record() {
    speech.stop();
    clock.markInput();
    await rec.start();
  }
  async function finish() {
    if (grade === null || saving) return;
    setSaving(true);
    setSaveErr('');
    try {
      const t = clock.take();
      const recordingId = await vt.persist({
        mode: 'F', referenceText: ex.en, promptEn: ex.en, promptRu: ex.ru, constructionIds: [c.id], taskId: task.id, sessionId: session.id,
        attemptNo: attemptNoOf(app.attempts, task), hints: hintsUsed.length,
      });
      const o: Outcome = {
        result: selfResult(grade), graded: 'self', selfGrade: grade, errorTags: [], hintsUsed, promptEn: ex.en, promptRu: ex.ru, latencyMs: t.latencyMs, durationMs: t.durationMs,
        ...(recordingId ? { recordingId } : {}),
      };
      await save(o);
      setDirty(false);
      await next();
    } catch (e) {
      setSaveErr(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  }

  const recState = rec.state === 'recording' || rec.state === 'paused' ? rec.state : rec.state === 'denied' || rec.state === 'error' ? 'denied' : review ? 'take' : 'idle';
  const head = <ModeHead mode="F" name={MODE_META.F.name} help={review ? 'Сравни со своей мелодией' : 'Слушай и повторяй сразу за диктором'} />;
  const ref = (
    <TaskCard>
      <p className="en big" data-testid="prompt" style={{ fontSize: 22, fontWeight: 500, lineHeight: 1.35 }}>{ex.en}</p>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <BigPlay playing={speech.playing} onClick={() => void play()} label="Слушать эталон" />
        <span className="sec" data-testid="plays">{speech.available ? (plays ? `Прослушано ${plays} ${plays === 1 ? 'раз' : 'раза'} · системный голос` : 'Эталон — системный голос') : 'Озвучка в этом браузере недоступна'}</span>
      </div>
      <SpeedPicker rate={rate} onChange={setRate} />
    </TaskCard>
  );
  let a, b, foot;
  if (review) {
    a = (
      <>
        {ref}
        <Block head={vt.prev ? 'МЕЛОДИЯ · ТЫ И ТВОЯ ПРОШЛАЯ ЗАПИСЬ' : 'МЕЛОДИЯ · ТЫ'}>
          <BlockBody tight>
            {vt.you ? <PitchChart you={vt.you} other={vt.prev?.series ?? null} /> : <p className="sec">{vt.busy ? 'Считаю мелодию…' : 'Мелодия не построена.'}</p>}
            <ChartLegend other={!!vt.prev} />
            <Hint icon="info">{vt.prev ? 'Пунктир — твоя прошлая запись этой фразы. Эталон — системный голос, его аудио измерить нельзя, поэтому сравнения с ним нет.' : 'Эталон — системный голос, сравнения нет. Со второй записи этой фразы покажу пунктиром твою прошлую запись.'}</Hint>
          </BlockBody>
        </Block>
      </>
    );
    b = (
      <>
        {saveErr && <div role="alert" data-testid="save-error"><Hint icon="warn">Не удалось сохранить запись: {saveErr}. Нажми «Дальше», чтобы повторить.</Hint></div>}
        <TakeBlock vt={vt} mode="F" hasOwnReference={!!vt.prev} />
        <GradeBlock learner={learner} task={task} hints={hintsUsed.length} grade={grade} onGrade={setGrade} />
      </>
    );
    foot = (
      <Foot>
        <Button icon="redo" onClick={() => { vt.discard(); setGrade(null); }} data-testid="again">Ещё раз</Button>
        <Button kind="p" data-testid="next" disabled={grade === null || saving} title={grade === null ? 'Выбери одну из четырёх оценок' : ''} onClick={() => void finish()}>{grade === null ? 'Оцени запись' : 'Дальше'}</Button>
      </Foot>
    );
  } else {
    a = (
      <>
        {ref}
        <Block>
          <Recorder
            state={recState} time={rec.elapsed} levels={rec.levels} idleHint="Повтори сразу за диктором" maxMs={30_000}
            onRecord={() => void record()} onStop={() => void rec.stop()} onPause={rec.pause} onResume={rec.resume} onRetry={() => void record()}
          />
        </Block>
      </>
    );
    b = (
      <Block head="ТАК СЛУШАТЬ">
        <BlockBody tight>
          <p className="sec">Повторяй с той же мелодией и паузами. В наушниках эталон не попадёт в запись. Эталон — системный голос: его мелодию я не измеряю и не сравниваю с твоей.</p>
        </BlockBody>
      </Block>
    );
    foot = rec.state === 'recording' || rec.state === 'paused' ? undefined : <Foot><Button data-testid="skip" onClick={() => void skip?.()}>Пропустить</Button></Foot>;
  }
  return <TaskLayout head={head} a={a} b={b} c={queue} foot={foot} reviewSplitOnly={!review} />;
}
