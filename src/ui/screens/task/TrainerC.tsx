// C · Конструкция: build the sentence from word tiles. Stages 1-4 show the construction (a hint, recorded); later stages hide it behind "Показать подсказку".
import { useEffect, useMemo, useState } from 'react';
import { STAGE_CARD_HINT, type HintUse } from '../../../engine';
import { acceptedOf, buildTiles, evaluateTyped, fastFor, gradeOptions, type SelfGrade, tilesText, type TypedEvaluation } from '../../../session';
import { Button, ConstructionCard, Foot, HintPanel, ModeHead, TaskCard, TaskLayout, WordTiles } from '../../components';
import { MODE_META, TypedReview, skillOf, stageName, stageNow, suggestedQuick, useTaskClock } from './shared';
import type { SaveInfo, TrainerProps } from './types';

export function TrainerC({ rt, learner, queue, save, next, setDirty, busy }: TrainerProps) {
  const { task, example, construction: c } = rt;
  const ex = example!;
  const accepted = acceptedOf(ex);
  const tiles = useMemo(() => buildTiles(ex, task.id), [ex, task.id]);
  const clock = useTaskClock();
  const stage = stageNow(learner, c);
  const showsCard = stage <= 4; // "produce WITH hint"
  const [openHint, setOpenHint] = useState(false);
  const [placed, setPlaced] = useState<number[]>([]);
  const [ev, setEv] = useState<TypedEvaluation | null>(null);
  const [timing, setTiming] = useState({ latencyMs: 0, durationMs: 0 });
  const [info, setInfo] = useState<SaveInfo | null>(null);
  const [grade, setGrade] = useState<SelfGrade | null>(null);
  const [tags, setTags] = useState<string[]>([]);
  const hintsUsed: HintUse[] = showsCard || openHint ? [{ kind: showsCard ? STAGE_CARD_HINT : 'construction-card', text: `${c.pattern} — ${c.meaningRu}` }] : [];
  const text = tilesText(tiles, placed);
  const input = { text, accepted, hintsUsed, ...timing, fastMs: fastFor(task), promptRu: ex.ru, promptEn: ex.en };
  useEffect(() => { setDirty(placed.length > 0 && !ev); }, [placed, ev, setDirty]);
  const place = (id: number) => { clock.markInput(); setPlaced((p) => [...p, id]); };
  const unplace = (id: number) => setPlaced((p) => p.filter((x) => x !== id));

  async function check() {
    const t = clock.take();
    setTiming(t);
    const e = evaluateTyped({ ...input, ...t });
    setEv(e);
    setTags(suggestedQuick(e.check));
    if (e.outcome) setInfo(await save(e.outcome));
  }
  async function finishSelf() {
    if (grade === null) return;
    const e = evaluateTyped({ ...input, selfGrade: grade, errorTags: tags });
    await save(e.outcome!);
    await next();
  }

  const card = <ConstructionCard head={`Конструкция · ${showsCard ? 'с подсказкой' : 'подсказка отмечена'}`} pattern={c.pattern} meaningRu={c.meaningRu} stage={stage} stageName={stageName(stage)} />;
  const head = <ModeHead mode="C" name={MODE_META.C.name} help="Собери фразу с конструкцией" />;
  const a = (
    <>
      {(showsCard || openHint) && <div className="narrow-only">{card}</div>}
      <TaskCard>
        <p className="ru" style={{ fontSize: 20, fontWeight: 500 }} data-testid="prompt">{ex.ru}</p>
        <WordTiles pool={tiles} placed={placed} onPlace={place} onReturn={unplace} disabled={!!ev} />
      </TaskCard>
    </>
  );
  const b = ev
    ? (
      <TypedReview
        check={ev.check} text={text} accepted={accepted} explain={c.explainRu} grade={grade} onGrade={setGrade} tags={tags}
        onTag={(t) => setTags((xs) => (xs.includes(t) ? xs.filter((x) => x !== t) : [...xs, t]))}
        gradeOptions={gradeOptions(skillOf(learner, task), task, hintsUsed.length, Date.now())}
        after={info ? { stage: info.stage, pattern: c.pattern, next: info.nextReview } : null}
      />
    )
    : showsCard ? card : <HintPanel shown={openHint} onShow={() => setOpenHint(true)}>{card}</HintPanel>;
  let foot;
  if (!ev) {
    foot = (
      <Foot>
        <Button onClick={() => setPlaced([])}>Сбросить</Button>
        <Button kind="p" data-testid="check" disabled={placed.length === 0 || busy} title={placed.length ? '' : 'Собери фразу из слов'} onClick={() => void check()}>{placed.length ? 'Проверить' : 'Собери фразу'}</Button>
      </Foot>
    );
  } else if (ev.outcome) foot = <Foot><Button kind="p" data-testid="next" disabled={busy} onClick={() => void next()}>Дальше</Button></Foot>;
  else foot = <Foot><Button kind="p" data-testid="next" disabled={grade === null || busy} title={grade === null ? 'Выбери одну из четырёх оценок' : ''} onClick={() => void finishSelf()}>{grade === null ? 'Оцени ответ' : 'Дальше'}</Button></Foot>;
  return <TaskLayout head={head} a={a} b={b} c={queue} foot={foot} reviewSplitOnly={!ev} />;
}
