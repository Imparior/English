// B · Перевод на английский: Russian sentence -> type English. Auto-check against the accepted variants; no match -> diff, variants, self grade.
import { useEffect, useState } from 'react';
import type { HintUse } from '../../../engine';
import { acceptedOf, evaluateTyped, fastFor, gradeOptions, type SelfGrade, type TypedEvaluation } from '../../../session';
import { Button, ConstructionCard, Field, Foot, Hint, HintPanel, ModeHead, Pattern, TaskCard, TaskLayout } from '../../components';
import { MODE_META, TypedReview, skillOf, stageName, stageNow, suggestedQuick, useTaskClock } from './shared';
import type { SaveInfo, TrainerProps } from './types';

export function TrainerB({ rt, learner, queue, save, next, setDirty, busy }: TrainerProps) {
  const { task, example, construction: c } = rt;
  const ex = example!;
  const accepted = acceptedOf(ex);
  const clock = useTaskClock();
  const [text, setText] = useState('');
  const [hint, setHint] = useState(false);
  const [ev, setEv] = useState<TypedEvaluation | null>(null);
  const [timing, setTiming] = useState({ latencyMs: 0, durationMs: 0 });
  const [info, setInfo] = useState<SaveInfo | null>(null);
  const [grade, setGrade] = useState<SelfGrade | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [tags, setTags] = useState<string[]>([]);
  const hintsUsed: HintUse[] = hint ? [{ kind: 'construction', text: `${c.pattern} — ${c.meaningRu}` }] : [];
  // typed but unchecked text, or a check waiting for the self grade, is worth a Back confirmation
  useEffect(() => { if (!ev) setDirty(text.trim().length > 0); }, [text, ev, setDirty]);
  const stage = stageNow(learner, c);
  const checked = !!ev;
  const input = (final: string) => ({ text: final, accepted, hintsUsed, ...timing, fastMs: fastFor(task), promptRu: ex.ru, promptEn: ex.en });

  /** `skip` = "Не знаю": whatever is in the box is kept verbatim, but the answer is not judged: result 0, graded by the learner. */
  async function check(skip: boolean) {
    const t = clock.take();
    setTiming(t);
    const e = evaluateTyped({ ...input(text), ...t, ...(skip ? { gaveUp: true } : {}) });
    setGaveUp(skip);
    setEv(e);
    setTags(suggestedQuick(e.check));
    setDirty(e.outcome === null);
    if (e.outcome) setInfo(await save(e.outcome));
  }
  async function finishSelf() {
    if (!ev || grade === null) return;
    const e = evaluateTyped({ ...input(text), selfGrade: grade, errorTags: tags });
    await save(e.outcome!);
    setDirty(false);
    await next();
  }

  const head = <ModeHead mode="B" name={MODE_META.B.name} help={`Ступень ${stage} · ${hint ? 'с подсказкой' : 'без подсказки'}`} />;
  const a = (
    <>
      <TaskCard>
        <p className="ru" style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.4 }} data-testid="prompt">{ex.ru}</p>
        {hint && !checked && <Hint className="narrow-only"><Pattern pattern={c.pattern} /> — {c.meaningRu}</Hint>}
        <Field value={text} onChange={setText} placeholder="По-английски" readOnly={checked} onFirstInput={clock.markInput} testId="answer" />
      </TaskCard>
    </>
  );
  const hintCard = <ConstructionCard head="Подсказка · отмечена в попытке" pattern={c.pattern} meaningRu={c.meaningRu} stage={stage} stageName={stageName(stage)} />;
  const b = ev
    ? (
      <TypedReview
        check={ev.check} gaveUp={gaveUp} text={text} accepted={accepted} explain={c.explainRu} grade={grade} onGrade={setGrade} tags={tags}
        onTag={(t) => setTags((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]))}
        gradeOptions={gradeOptions(skillOf(learner, task), task, hintsUsed.length, Date.now())}
        after={info ? { stage: info.stage, pattern: c.pattern, next: info.nextReview } : null}
      />
    )
    : <HintPanel shown={hint} onShow={() => setHint(true)}>{hintCard}</HintPanel>;
  let foot;
  if (!ev) {
    foot = (
      <Foot>
        <Button iconOnly icon="bulb" aria-label="Подсказка" title="Подсказка" onClick={() => setHint(true)} disabled={hint} />
        <Button disabled={busy} onClick={() => void check(true)}>Не знаю</Button>
        <Button kind="p" data-testid="check" disabled={!text.trim() || busy} title={text.trim() ? '' : 'Сначала напиши перевод'} onClick={() => void check(false)}>{text.trim() ? 'Проверить' : 'Напиши ответ'}</Button>
      </Foot>
    );
  } else if (ev.outcome) {
    foot = <Foot><Button kind="p" data-testid="next" disabled={busy} onClick={() => void next()}>Дальше</Button></Foot>;
  } else {
    foot = <Foot><Button kind="p" data-testid="next" disabled={grade === null || busy} title={grade === null ? 'Выбери одну из четырёх оценок' : ''} onClick={() => void finishSelf()}>{grade === null ? 'Оцени ответ' : 'Дальше'}</Button></Foot>;
  }
  return <TaskLayout head={head} a={a} b={b} c={queue} foot={foot} reviewSplitOnly={!ev} />;
}
