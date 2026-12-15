// Диагностика: intro, read, listen, produce, voice (3 voice samples, DiagVoice.tsx), result. Answers are saved after every probe (resume).
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Example } from '../../content';
import { type Attempt, type DiagnosticPlan, type Probe } from '../../engine';
import {
  DIAG_VOICE_SAMPLES, PART_RU, answerChoice, answerTyped, diagnosticAttempt, finishDiagnostic, makePlan, minutesLeft, nextProbe, plural, probeView, startRecord, unitStatus,
} from '../../session';
import { type DiagnosticAnswer, type DiagnosticRecord, type RecordingRow, listRecordings } from '../../storage';
import { useApp } from '../app-data';
import { BigPlay, Block, BlockBody, Board, Button, Field, FactTiles, Foot, ModeHead, Row, Rows, SessionBar, StatusWord, TaskCard, TaskLayout, TopBack } from '../components';
import { navigate, useNav } from '../router';
import { DiagVoice } from './DiagVoice';
import { AppScreen } from './frame';
import { useSpeech } from './task/shared';

type Stage = 'intro' | 'probe' | 'voice' | 'result';

export function Diagnostic() {
  const app = useApp();
  const { back } = useNav();
  const seed = useRef(app.diagnostic?.seed ?? Date.now() % 2_000_000_000).current;
  const plan = useMemo<DiagnosticPlan>(() => makePlan(app.content, seed), [app.content, seed]);
  const [answers, setAnswers] = useState<DiagnosticAnswer[]>(app.diagnostic?.partial ? app.diagnostic.answers : []);
  const started = answers.length > 0 || !!app.diagnostic?.partial;
  const finished = !!app.diagnostic && !app.diagnostic.partial && !app.diagnostic.skipped;
  const [stage, setStage] = useState<Stage>(finished ? 'result' : started ? (nextProbe(plan, answers) ? 'probe' : 'voice') : 'intro');
  const next = nextProbe(plan, answers);

  async function record(list: DiagnosticAnswer[], attempt?: Attempt, at = Date.now()) {
    setAnswers(list);
    await app.saveDiagnostic({ ...startRecord(seed, app.diagnostic?.at ?? at), answers: list }, undefined, attempt);
  }
  const answering = useRef(false);
  async function answer(a: DiagnosticAnswer, probe: Probe, example: Example) {
    if (answering.current || answers.some((x) => x.probeId === a.probeId)) return; // a double tap must not save the same probe twice
    answering.current = true;
    try {
      // a typed answer is also an attempt of the log (phase 'diagnostic'), so "review my answers" sees it
      const attempt = diagnosticAttempt(probe, a, { example, counter: answers.length, attemptNo: app.attempts.filter((x) => x.constructionId === probe.constructionId && x.mode === 'B').length + 1 });
      const list = [...answers, attempt ? { ...a, attemptId: attempt.id } : a];
      await record(list, attempt ?? undefined);
      setStage(nextProbe(plan, list) ? 'probe' : 'voice');
    } finally { answering.current = false; }
  }

  if (stage === 'intro') return <Intro plan={plan} onStart={() => setStage('probe')} onLater={back} />;
  if (stage === 'probe' && next) {
    return <ProbeScreen key={next.probe.id} plan={plan} next={next} left={minutesLeft(plan, answers)} onAnswer={answer} onExit={() => navigate('home', { replace: true })} />;
  }
  if (stage === 'voice') {
    return (
      <DiagVoice
        left={minutesLeft(plan, answers)} onExit={() => navigate('home', { replace: true })} onDone={() => setStage('result')}
        onSaved={async (id) => { await app.saveDiagnostic({ ...startRecord(seed, app.diagnostic?.at ?? Date.now()), answers, recordingIds: [...(app.diagnostic?.recordingIds ?? []), id] }); }}
      />
    );
  }
  return <Result plan={plan} answers={answers} />;
}

function Intro({ plan, onStart, onLater }: { plan: DiagnosticPlan; onStart: () => void; onLater: () => void }) {
  const n = (t: string) => plan.probes.filter((p) => p.track === t).length;
  const parts: [string, string, string][] = [['eye', 'Чтение', `${n('read')} фраз · выбрать смысл`], ['ear', 'Слух', `${n('listen')} фраз · без текста`], ['swap', 'Перевод на английский', `${n('produce')} фраз · можно «Не знаю»`], ['mic', 'Голос', '3 записи · по 20 секунд']];
  return (
    <AppScreen flow top={<TopBack title="Диагностика" onBack={onLater} />} state="intro">
      <TaskLayout
        two
        a={(
          <>
            <Block><BlockBody><p className="title">15–20 минут, четыре части</p><p className="sec">Покажет, какие конструкции ты уже знаешь. Их обучение начнётся сразу с проверки, без лишних шагов. Ответы не оцениваются в процентах.</p></BlockBody></Block>
            <Block head="ЧАСТИ"><Rows>{parts.map(([ic, t, s]) => <Row key={t} dense lead={ic as never} title={t} sub={s} />)}</Rows></Block>
          </>
        )}
        b={<Block head="ЗАЧЕМ"><BlockBody><p className="sec">Результат можно пройти заново в Настройках. Прервать можно в любой момент: пройденное сохраняется.</p></BlockBody></Block>}
        reviewSplitOnly
        foot={<Foot><Button onClick={onLater}>Позже</Button><Button kind="p" data-testid="diag-start" onClick={onStart}>Начать</Button></Foot>}
      />
    </AppScreen>
  );
}

function ProbeScreen({ plan, next, left, onAnswer, onExit }: { plan: DiagnosticPlan; next: NonNullable<ReturnType<typeof nextProbe>>; left: number; onAnswer: (a: DiagnosticAnswer, probe: Probe, example: Example) => Promise<void>; onExit: () => void }) {
  const app = useApp();
  const { probe, part, index, total } = next;
  const view = useMemo(() => probeView(app.content, probe), [app.content, probe]);
  const speech = useSpeech();
  const [pick, setPick] = useState<number | null>(null);
  const [plays, setPlays] = useState(0);
  const [text, setText] = useState('');
  if (!view) return null;
  const ex = view.example;

  const submitChoice = (skipped: boolean) => {
    const opt = pick !== null ? view.options[pick] : undefined;
    void onAnswer(answerChoice(probe, { correct: !skipped && !!opt?.correct, at: Date.now(), promptEn: ex.en, ...(opt && !skipped ? { text: opt.text } : {}), skipped }), probe, ex);
  };
  const submitTyped = (skipped: boolean) => void onAnswer(answerTyped(probe, { text: skipped ? '' : text, accepted: view.accepted, promptRu: ex.ru, at: Date.now(), skipped }), probe, ex);

  const mode = part === 'read' ? 'A' : part === 'listen' ? 'E' : 'B';
  const q = part === 'read'
    ? <p className="en big" data-testid="prompt">{ex.en}</p>
    : part === 'listen'
      ? (
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          <BigPlay playing={speech.playing} onClick={() => { if (plays < 2) { setPlays(plays + 1); void speech.speak(ex.en, 1); } }} />
          <div className="sec">Можно прослушать 2 раза<br />{plays ? `Прослушано ${plays}` : 'Текст не показываем'}</div>
        </div>
      )
      : <p className="ru" style={{ fontSize: 20, fontWeight: 500 }} data-testid="prompt">{ex.ru}</p>;
  return (
    <AppScreen
      flow state={part}
      top={<SessionBar done={index - 1} total={total} left={`${left} мин`} closeLabel="Прервать диагностику" onClose={onExit} />}
    >
      <TaskLayout
        two reviewSplitOnly
        head={<ModeHead mode={mode} name={PART_RU[part]} help={`${PART_RU[part]} · ${index} из ${total}`} />}
        a={(
          <>
            <TaskCard>{q}{part === 'produce' && <Field value={text} onChange={setText} placeholder="По-английски" testId="answer" />}</TaskCard>
            {part !== 'produce' && (
              <Block head="ЧТО ЭТО ЗНАЧИТ">
                <Rows>{view.options.map((o, i) => <Row key={i} dense wrap title={o.text} current={pick === i} onClick={() => setPick(i)} chev={false} testId={`opt-${i}`} />)}</Rows>
              </Block>
            )}
          </>
        )}
        foot={part === 'produce'
          ? <Foot><Button onClick={() => submitTyped(true)}>Не знаю</Button><Button kind="p" data-testid="diag-next" disabled={!text.trim()} onClick={() => submitTyped(false)}>{text.trim() ? 'Дальше' : 'Напиши ответ'}</Button></Foot>
          : <Foot><Button onClick={() => submitChoice(true)}>Не знаю</Button><Button kind="p" data-testid="diag-next" disabled={pick === null} title={pick === null ? 'Выбери смысл' : ''} onClick={() => submitChoice(false)}>{pick === null ? 'Выбери смысл' : 'Дальше'}</Button></Foot>}
      />
    </AppScreen>
  );
}

function Result({ plan, answers }: { plan: DiagnosticPlan; answers: DiagnosticAnswer[] }) {
  const app = useApp();
  const { go } = useNav();
  const [all, setAll] = useState(false);
  const stored = app.diagnostic && !app.diagnostic.partial && !app.diagnostic.skipped ? app.diagnostic : undefined;
  const saved = useRef(!!stored);
  const base: DiagnosticRecord = stored ?? { ...startRecord(app.diagnostic?.seed ?? 0, Date.now()), answers, recordingIds: app.diagnostic?.recordingIds ?? [] };
  const done = useMemo(() => finishDiagnostic(app.content, plan, base, app.learner, Date.now()), []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (saved.current) return;
    saved.current = true;
    void app.saveDiagnostic(done.record, done.learner);
  }, [app, done]);
  const rec = stored ?? done.record;
  const [voice, setVoice] = useState<RecordingRow[]>([]);
  useEffect(() => { void listRecordings().then((r) => setVoice(r.filter((x) => rec.recordingIds.includes(x.id)).sort((a, b) => a.ts - b.ts))); }, [rec.recordingIds]);
  const levels = rec.startLevels;
  const cs = app.content.constructions;
  const known = cs.filter((c) => (levels[c.id] ?? 0) >= 3).length;
  const partly = cs.filter((c) => (levels[c.id] ?? 0) >= 1 && (levels[c.id] ?? 0) < 3).length;
  const fresh = cs.length - known - partly;
  const firstOpen = rec.units.find((u) => unitStatus(u.level) !== 'known')?.unit;
  const units = all ? rec.units : rec.units.slice(0, 6);
  const word = (l: number) => { const s = unitStatus(l); return s === 'known' ? ['pos', 'Знаешь'] as const : s === 'partly' ? ['acc', 'Частично'] as const : ['mut', 'Новое'] as const; };
  return (
    <AppScreen flow top={<TopBack title="Диагностика" onBack={() => navigate('home', { replace: true })} />} state="result">
      <Board>
        <Block head="ИТОГ">
          <BlockBody tight>
            <FactTiles items={[{ value: known, label: 'уже знаешь' }, { value: partly, label: 'частично' }, { value: fresh, label: plural(fresh, 'новая', 'новые', 'новых'), acc: true }]} />
            <p className="sec" data-testid="diag-result">{firstOpen ? `Начнём с юнита ${firstOpen}. ` : ''}Знакомые конструкции пойдут сразу на проверку, без лишних шагов.</p>
          </BlockBody>
        </Block>
        <Block head="ЮНИТЫ · 12">
          <Rows>{units.map((u) => { const [k, w] = word(u.level); return <Row key={u.unit} title={`Юнит ${u.unit}`} sub={app.content.byId.get(u.constructionId)?.pattern} right={<StatusWord kind={k}>{w}</StatusWord>} onClick={() => go(`construction?id=${u.constructionId}`)} />; })}</Rows>
          {!all && rec.units.length > 6 && <BlockBody><Button kind="q" size="m" onClick={() => setAll(true)}>Ещё {rec.units.length - 6} {plural(rec.units.length - 6, 'юнит', 'юнита', 'юнитов')}</Button></BlockBody>}
        </Block>
        {voice.length > 0 && (
          <Block head={`ГОЛОС · ${voice.length} ${plural(voice.length, 'ЗАПИСЬ', 'ЗАПИСИ', 'ЗАПИСЕЙ')}`}>
            <Rows>{voice.map((v) => <Row key={v.id} dense lead="mic" title={DIAG_VOICE_SAMPLES.find((x) => `diag-voice-${x.id}` === v.taskId)?.title ?? 'Запись'} sub={`${Math.round(v.durationMs / 1000)} с · сохранено`} />)}</Rows>
          </Block>
        )}
      </Board>
      <Foot><Button kind="p" data-testid="diag-finish" onClick={() => navigate('home', { replace: true })}>Начать обучение</Button></Foot>
    </AppScreen>
  );
}
