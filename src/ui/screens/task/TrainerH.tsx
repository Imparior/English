// H · Свободная речь: a Russian topic, 30-60 s of talking (pause / resume, hard cap 2:00), review with the analyzer's values, target switches, self grade.
// The saved recording is queued for an AI review (the Row leads to the ai screen, where the recordings pack is exported).
import { useEffect, useState } from 'react';
import { type Outcome, type SelfGrade, selfResult } from '../../../session';
import { useApp } from '../../app-data';
import { Block, BlockBody, Button, Foot, Hint, ModeHead, Recorder, Row, Rows, TaskCard, TaskLayout, Waveform } from '../../components';
import { useNav } from '../../router';
import { useVoiceTake } from '../../voice/use-take';
import { MODE_META, useTaskClock } from './shared';
import type { TrainerProps } from './types';
import { GradeBlock, TakeBlock, TargetsBlock, attemptNoOf, waveBars } from './voice-shared';

export const H_MAX_MS = 120_000;
export const H_GOAL = '30–60 секунд';

export function TrainerH({ rt, session, learner, queue, save, next, skip, setDirty }: TrainerProps) {
  const { task, topic, construction: c } = rt;
  const tp = topic!;
  const app = useApp();
  const { go } = useNav();
  const clock = useTaskClock();
  const [grade, setGrade] = useState<SelfGrade | null>(null);
  const [used, setUsed] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const vt = useVoiceTake({ maxMs: H_MAX_MS });
  const { rec } = vt;
  const review = !!vt.take;
  useEffect(() => { setDirty(review); }, [review, setDirty]);

  const targets = tp.targets.map((id) => ({ id, title: app.content.byId.get(id)?.pattern ?? id, sub: app.content.byId.get(id)?.meaningRu }));
  const toggle = (id: string) => setUsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function record() { clock.markInput(); await rec.start(); }
  async function finish() {
    if (grade === null || saving) return;
    setSaving(true);
    setSaveErr('');
    try {
      const t = clock.take();
      const recordingId = await vt.persist({
        mode: 'H', promptRu: tp.ru, constructionIds: [c.id], taskId: task.id, sessionId: session.id, attemptNo: attemptNoOf(app.attempts, task), hints: 0, used: [...used], queued: true,
      });
      const o: Outcome = {
        result: selfResult(grade), graded: 'self', selfGrade: grade, errorTags: [], hintsUsed: [], promptRu: tp.ru, latencyMs: vt.summary?.latencyMs ?? t.latencyMs, durationMs: t.durationMs,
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

  const recState = rec.state === 'recording' || rec.state === 'paused' ? rec.state : rec.state === 'denied' || rec.state === 'error' ? 'denied' : 'idle';
  const head = <ModeHead mode="H" name={MODE_META.H.name} help={review ? 'Разбор' : 'Говори как получится, не останавливайся'} />;
  const topicCard = (
    <TaskCard>
      <span className="caps">Тема</span>
      <p className="ru" data-testid="prompt" style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.4 }}>{tp.ru}</p>
      <p className="sec">{H_GOAL}. Говори по-английски, можно с паузами.</p>
    </TaskCard>
  );
  let a, b, foot;
  if (review) {
    const bars = vt.analysis ? waveBars(vt.analysis.contours.energyDbfs) : [];
    const short = vt.take!.durationMs < 30_000;
    a = (
      <>
        {topicCard}
        {bars.length > 0 && <Block head="ЗВУК"><BlockBody tight><Waveform values={bars} /></BlockBody></Block>}
        <TakeBlock vt={vt} mode="H" />
        {short && <Hint icon="info">Запись короче 30 секунд. Для разбора лучше 30–60: можно записать ещё раз.</Hint>}
      </>
    );
    b = (
      <>
        {saveErr && <div role="alert" data-testid="save-error"><Hint icon="warn">Не удалось сохранить запись: {saveErr}. Нажми «Дальше», чтобы повторить.</Hint></div>}
        <TargetsBlock head="ОТМЕТЬ, ЧТО ИСПОЛЬЗОВАЛ" items={targets} used={used} onToggle={toggle} />
        <Block head="РАЗБОР ОШИБОК">
          <Rows><Row lead="spark" title="Отправить в ChatGPT" sub="Запись в очереди · отчёт вернётся через импорт" onClick={() => go('ai?s=export')} testId="to-ai" /></Rows>
        </Block>
        <GradeBlock learner={learner} task={task} hints={0} grade={grade} onGrade={setGrade} />
      </>
    );
    foot = (
      <Foot>
        <Button icon="redo" data-testid="again" onClick={() => { vt.discard(); setGrade(null); setUsed(new Set()); }}>Ещё раз</Button>
        <Button kind="p" data-testid="next" disabled={grade === null || saving} title={grade === null ? 'Выбери одну из четырёх оценок' : ''} onClick={() => void finish()}>{grade === null ? 'Оцени запись' : 'Дальше'}</Button>
      </Foot>
    );
  } else {
    a = (
      <>
        {topicCard}
        <Block>
          <Recorder
            state={recState} time={rec.elapsed} levels={rec.levels} idleHint={`Нажми и говори ${H_GOAL}`} maxMs={H_MAX_MS}
            onRecord={() => void record()} onStop={() => void rec.stop()} onPause={rec.pause} onResume={rec.resume} onRetry={() => void record()}
          />
        </Block>
      </>
    );
    b = <TargetsBlock head="ПОПРОБУЙ ИСПОЛЬЗОВАТЬ" items={targets} used={used} onToggle={toggle} />;
    foot = rec.state === 'recording' || rec.state === 'paused' ? undefined : <Foot><Button data-testid="skip" onClick={() => void skip?.()}>Пропустить</Button></Foot>;
  }
  return <TaskLayout head={head} a={a} b={b} c={queue} foot={foot} reviewSplitOnly={false} />;
}
