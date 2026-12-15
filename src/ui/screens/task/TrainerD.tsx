// D · Трансформация: change a base sentence step by step. Each step is checked on its own; the attempt is as good as its weakest step.
import { useEffect, useState } from 'react';
import type { HintUse } from '../../../engine';
import { type SelfGrade, type StepRecord, evaluateSteps, evaluateTyped, fastFor, gradeOptions, type TypedEvaluation } from '../../../session';
import { Block, Button, ConstructionCard, Field, Foot, HintPanel, ModeHead, Row, Rows, StatusWord, TaskCard, TaskLayout } from '../../components';
import { MODE_META, TypedReview, skillOf, stageName, stageNow, suggestedQuick, useTaskClock } from './shared';
import type { SaveInfo, TrainerProps } from './types';

export function TrainerD({ rt, learner, queue, save, next, setDirty, busy }: TrainerProps) {
  const { task, transform: tr, construction: c } = rt;
  const set = tr!;
  const clock = useTaskClock();
  const stage = stageNow(learner, c);
  const [i, setI] = useState(0);
  const [text, setText] = useState('');
  const [done, setDone] = useState<StepRecord[]>([]);
  const [ev, setEv] = useState<TypedEvaluation | null>(null);
  const [grade, setGrade] = useState<SelfGrade | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const [hint, setHint] = useState(false);
  const [timing, setTiming] = useState({ latencyMs: 0, durationMs: 0 });
  const [info, setInfo] = useState<SaveInfo | null>(null);
  const [finished, setFinished] = useState(false);
  const step = set.steps[i]!;
  const last = i === set.steps.length - 1;
  const hintsUsed: HintUse[] = hint ? [{ kind: 'construction', text: `${c.pattern} — ${c.meaningRu}` }] : [];
  // the previous answer is the base of the next step (the learner's own, or the accepted one when he missed)
  useEffect(() => { setDirty(!finished && ((text.trim().length > 0 && !ev) || done.length > 0)); }, [text, ev, done.length, finished, setDirty]);

  const evalStep = (selfGrade?: SelfGrade) => evaluateTyped({
    text, accepted: step.answers, hintsUsed, ...timing, fastMs: fastFor(task), promptRu: step.instructionRu, promptEn: set.base,
    ...(selfGrade !== undefined ? { selfGrade, errorTags: tags } : {}),
  });
  const stepRecord = (e: TypedEvaluation, answer: string): StepRecord => {
    const o = e.outcome!;
    return {
      promptRu: step.instructionRu, answerText: answer, accepted: step.answers, result: o.result, graded: o.graded, errorTags: o.errorTags,
      autoVerdict: o.autoVerdict ?? 'no-match', ...(o.selfGrade !== undefined ? { selfGrade: o.selfGrade } : {}),
    };
  };
  /** The last step is done: save the whole attempt (all steps) once. */
  async function saveAll(e: TypedEvaluation, answer: string, t = clock.take()) {
    const all = [...done, stepRecord(e, answer)];
    const outcome = evaluateSteps(set.base, all, { hintsUsed, latencyMs: timing.latencyMs || t.latencyMs, durationMs: t.durationMs });
    setInfo(await save(outcome));
    setDone(all);
    setFinished(true);
  }
  async function check(skip: boolean) {
    const t = clock.take();
    setTiming(t);
    // "Не знаю": the text in the box (if any) is kept verbatim, the step is 0 and graded by the learner
    const answer = text;
    const e = evaluateTyped({ text: answer, accepted: step.answers, hintsUsed, ...t, fastMs: fastFor(task), promptRu: step.instructionRu, promptEn: set.base, ...(skip ? { gaveUp: true } : {}) });
    setGaveUp(skip);
    setEv(e);
    setTags(suggestedQuick(e.check));
    if (last && e.outcome) await saveAll(e, answer, t);
  }
  async function nextStep() {
    if (finished) { await next(); return; }
    if (!ev) return;
    const e = ev.outcome ? ev : evalStep(grade ?? 0);
    if (last) { await saveAll(e, text); await next(); return; }
    setDone([...done, stepRecord(e, text)]);
    setI(i + 1); setText(''); setEv(null); setGrade(null); setGaveUp(false); setTags([]);
  }

  const head = <ModeHead mode="D" name={MODE_META.D.name} help="Измени фразу по шагам" />;
  const a = (
    <>
      <TaskCard><span className="caps">Исходная фраза</span><p className="en" data-testid="prompt">{set.base}</p></TaskCard>
      <Block head={`ШАГИ · ${Math.min(i + 1, set.steps.length)} ИЗ ${set.steps.length}`}>
        <Rows>
          {set.steps.map((s, k) => k === i && !finished ? (
            <div key={k} className="r" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 8 }}>
              <span className="tx"><span className="t w">{k + 1}. {s.instructionRu}</span></span>
              <Field value={text} onChange={setText} readOnly={!!ev} rows={1} placeholder="По-английски" onFirstInput={clock.markInput} testId="answer" />
            </div>
          ) : (
            <Row key={k} wrap title={`${k + 1}. ${s.instructionRu}`} sub={done[k]?.answerText || ' '} dimmed={k > i}
              right={done[k] ? <StatusWord kind={done[k]!.result >= 2 ? 'pos' : 'neg'}>{done[k]!.result >= 2 ? 'Верно' : 'Ошибка'}</StatusWord> : undefined} />
          ))}
        </Rows>
      </Block>
    </>
  );
  const hintCard = <ConstructionCard head="Подсказка · отмечена в попытке" pattern={c.pattern} meaningRu={c.meaningRu} stage={stage} stageName={stageName(stage)} />;
  const b = ev
    ? (
      <TypedReview
        check={ev.check} gaveUp={gaveUp} text={text} accepted={step.answers} explain={step.explainRu} grade={grade} onGrade={setGrade} tags={tags}
        onTag={(t) => setTags((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]))}
        gradeOptions={gradeOptions(skillOf(learner, task), task, hintsUsed.length, Date.now())}
        after={finished && info ? { stage: info.stage, pattern: c.pattern, next: info.nextReview } : null}
      />
    )
    : <HintPanel shown={hint} onShow={() => setHint(true)}>{hintCard}</HintPanel>;
  let foot;
  if (!ev) {
    foot = (
      <Foot>
        <Button iconOnly icon="bulb" aria-label="Подсказка" title="Подсказка" onClick={() => setHint(true)} disabled={hint} />
        <Button disabled={busy} onClick={() => void check(true)}>Не знаю</Button>
        <Button kind="p" data-testid="check" disabled={!text.trim() || busy} onClick={() => void check(false)}>{text.trim() ? 'Проверить' : 'Напиши ответ'}</Button>
      </Foot>
    );
  } else {
    const needGrade = !ev.outcome && grade === null;
    foot = <Foot><Button kind="p" data-testid="next" disabled={needGrade || busy} title={needGrade ? 'Выбери одну из четырёх оценок' : ''} onClick={() => void nextStep()}>{needGrade ? 'Оцени ответ' : last || finished ? 'Дальше' : 'Следующий шаг'}</Button></Foot>;
  }
  return <TaskLayout head={head} a={a} b={b} c={queue} foot={foot} reviewSplitOnly={!ev} />;
}
