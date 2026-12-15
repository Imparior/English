// G · Быстрый ответ: the question is spoken once, then the microphone starts by itself; the answer is a recording (or typed text). The analyzer measures
// the time to the first word. Review: the take, measured values, sample answers, which target constructions were used (the learner's own mark), self grade, error tags.
import { useEffect, useRef, useState } from 'react';
import type { HintUse } from '../../../engine';
import { type Outcome, type SelfGrade, keepsTags, selfResult } from '../../../session';
import { useApp } from '../../app-data';
import { AnswerLine, BigPlay, Block, BlockBody, Button, Field, Foot, Hint, ModeHead, Pattern, Recorder, TaskCard, TaskLayout, Variants, Verdict } from '../../components';
import { useVoiceTake } from '../../voice/use-take';
import { MODE_META, useSpeech, useTaskClock } from './shared';
import type { TrainerProps } from './types';
import { GradeBlock, TakeBlock, TargetsBlock, attemptNoOf } from './voice-shared';

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

export function TrainerG({ rt, session, learner, settings, queue, save, next, skip, setDirty }: TrainerProps) {
  const { task, question, construction: c } = rt;
  const q = question!;
  const app = useApp();
  const clock = useTaskClock();
  const speech = useSpeech();
  const [asked, setAsked] = useState(false);
  const [typing, setTyping] = useState(false);
  const [typed, setTyped] = useState<string | null>(null);
  const [text, setText] = useState('');
  const [grade, setGrade] = useState<SelfGrade | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const [used, setUsed] = useState<Set<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const alive = useRef(true);
  useEffect(() => () => { alive.current = false; }, []);
  const vt = useVoiceTake({ maxMs: 60_000 });
  const { rec } = vt;
  const reviewTyped = typed !== null;
  const review = !!vt.take || reviewTyped;
  useEffect(() => { setDirty(review || (typing && text.trim().length > 0)); }, [review, typing, text, setDirty]);

  /** Speak the question once, then start the microphone by itself (the learner may also press the red button at any time). */
  async function ask() {
    if (asked || rec.state !== 'idle') return;
    setAsked(true);
    clock.markInput();
    if (speech.available) await Promise.race([speech.speak(q.en, settings.ttsRate), sleep(Math.max(3000, q.en.length * 110 / settings.ttsRate + 1500))]);
    if (alive.current) await rec.start();
  }
  async function record() { speech.stop(); setAsked(true); await rec.start(); }

  const targets = q.targets.map((id) => ({ id, title: app.content.byId.get(id)?.pattern ?? id, sub: app.content.byId.get(id)?.meaningRu }));
  const toggle = (id: string) => setUsed((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const hintsUsed: HintUse[] = [];

  async function finish() {
    if (grade === null || saving) return;
    setSaving(true);
    setSaveErr('');
    try {
      const t = clock.take();
      const errorTags = keepsTags(grade) ? tags : [];
      let o: Outcome;
      if (reviewTyped) {
        o = {
          result: selfResult(grade), graded: 'self', selfGrade: grade, errorTags, hintsUsed, answerText: (typed as string).slice(0, 1000), acceptedSnapshot: q.sampleAnswers.slice(0, 20).map((v) => v.slice(0, 300)),
          promptEn: q.en, latencyMs: t.latencyMs, durationMs: t.durationMs,
        };
      } else {
        const recordingId = await vt.persist({
          mode: 'G', referenceText: q.en, promptEn: q.en, constructionIds: [c.id], taskId: task.id, sessionId: session.id, attemptNo: attemptNoOf(app.attempts, task), hints: 0, used: [...used],
        });
        o = {
          result: selfResult(grade), graded: 'self', selfGrade: grade, errorTags, hintsUsed, promptEn: q.en, acceptedSnapshot: q.sampleAnswers.slice(0, 20).map((v) => v.slice(0, 300)),
          // measured by the analyzer: time from the start of the recording (right after the question) to the first speech
          latencyMs: vt.summary?.latencyMs ?? t.durationMs, durationMs: t.durationMs, ...(recordingId ? { recordingId } : {}),
        };
      }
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
  const head = <ModeHead mode="G" name={MODE_META.G.name} help={review ? 'Разбор ответа' : 'Отвечай сразу, без подготовки'} />;
  const qCard = (
    <TaskCard>
      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
        <BigPlay primary playing={speech.playing} onClick={() => void ask()} label="Слушать вопрос" />
        <span className="sec">{asked ? 'Вопрос прозвучал' : 'Вопрос звучит один раз, потом сама начнётся запись'}</span>
      </div>
      <p className="en big" data-testid="prompt" style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.4 }}>{q.en}</p>
    </TaskCard>
  );
  let a, b, foot;
  if (review) {
    a = (
      <>
        {qCard}
        {reviewTyped
          ? <Block head="ТВОЙ ОТВЕТ"><BlockBody tight><Verdict kind="mid" icon="pen">Ответ записан текстом</Verdict><AnswerLine label="Твой ответ, как набран">{typed}</AnswerLine></BlockBody></Block>
          : <TakeBlock vt={vt} mode="G" />}
      </>
    );
    b = (
      <>
        {saveErr && <div role="alert" data-testid="save-error"><Hint icon="warn">Не удалось сохранить запись: {saveErr}. Нажми «Дальше», чтобы повторить.</Hint></div>}
        <Block head="КАК МОЖНО ОТВЕТИТЬ"><BlockBody tight><Variants label="Примеры, не единственно верные" items={q.sampleAnswers.slice(0, 4)} numbered /></BlockBody></Block>
        {targets.length > 0 && <TargetsBlock head="ЦЕЛЬ ЗАДАНИЯ" items={targets.map((t) => ({ ...t, title: `Использовал ${t.title}` }))} used={used} onToggle={toggle} />}
        <GradeBlock learner={learner} task={task} hints={0} grade={grade} onGrade={setGrade} tags={tags} onTag={(t) => setTags((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]))} withTags />
      </>
    );
    foot = (
      <Foot>
        <Button icon="redo" data-testid="again" onClick={() => { vt.discard(); setTyped(null); setTyping(false); setText(''); setAsked(false); setGrade(null); setTags([]); setUsed(new Set()); }}>Ещё раз</Button>
        <Button kind="p" data-testid="next" disabled={grade === null || saving} title={grade === null ? 'Выбери одну из четырёх оценок' : ''} onClick={() => void finish()}>{grade === null ? 'Оцени ответ' : 'Дальше'}</Button>
      </Foot>
    );
  } else if (typing) {
    a = (
      <>
        {qCard}
        <Block><BlockBody><Field value={text} onChange={setText} placeholder="Ответь по-английски, 2–3 фразы" rows={3} onFirstInput={clock.markInput} testId="answer" /></BlockBody></Block>
      </>
    );
    b = <Block head="ЦЕЛЬ"><BlockBody tight>{targets.map((t) => <p key={t.id} className="sec"><Pattern pattern={t.title} /></p>)}<p className="sec">Ответь 2–3 фразами. Скорость ответа тоже считается.</p></BlockBody></Block>;
    foot = (
      <Foot>
        <Button onClick={() => setTyping(false)}>Лучше голосом</Button>
        <Button kind="p" data-testid="check" disabled={!text.trim()} title={text.trim() ? '' : 'Сначала напиши ответ'} onClick={() => setTyped(text)}>{text.trim() ? 'Проверить' : 'Напиши ответ'}</Button>
      </Foot>
    );
  } else {
    a = (
      <>
        {qCard}
        <Block>
          <Recorder
            state={recState} time={rec.elapsed} levels={rec.levels} idleHint={asked ? 'Начинай говорить' : 'Запись начнётся сама после вопроса'} maxMs={60_000}
            onRecord={() => void record()} onStop={() => void rec.stop()} onPause={rec.pause} onResume={rec.resume} onRetry={() => void record()}
            deniedText="Нет доступа к микрофону. Разреши его в настройках сайта и нажми «Повторить» или ответь текстом."
          />
        </Block>
        {recState === 'denied' && <Hint icon="info">Без микрофона можно ответить текстом: он сохранится как ответ и попадёт в очередь проверки ИИ.</Hint>}
      </>
    );
    b = <Block head="ЦЕЛЬ"><BlockBody tight>{targets.map((t) => <p key={t.id}><Pattern pattern={t.title} /></p>)}<p className="sec">Ответь 2–3 фразами. Скорость ответа тоже считается: замеряю время до первого слова.</p></BlockBody></Block>;
    foot = rec.state === 'recording' || rec.state === 'paused' ? undefined : (
      <Foot>
        <Button data-testid="skip" onClick={() => void skip?.()}>Пропустить</Button>
        <Button icon="pen" data-testid="type-answer" onClick={() => { clock.markInput(); speech.stop(); setTyping(true); }}>Ответить текстом</Button>
      </Foot>
    );
  }
  return <TaskLayout head={head} a={a} b={b} c={queue} foot={foot} reviewSplitOnly={!review} />;
}
