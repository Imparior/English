// Session runner screen: shows the current task of the saved session in its trainer, saves after every task, exits with a dialog.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { applyAttempt, mulberry32, stageOf } from '../../../engine';
import { type Outcome, singleFlight, currentIsRecorded, currentTask, finishNow, inDays, mmss, moveNext, recordTask, remainingSeconds, resolveTask, toAttempt } from '../../../session';
import type { StoredSession, TaskResult } from '../../../storage';
import { deviceEnglishVoice } from '../../../voice';
import { useApp } from '../../app-data';
import { Block, BlockBody, Button, Buttons, Dialog, Hint, SessionBar, TopBack } from '../../components';
import { navigate, useBackGuard, useNav, useRoute } from '../../router';
import { AppScreen } from '../frame';
import { SessionQueue, skillOf } from './shared';
import { TrainerA } from './TrainerA';
import { TrainerB } from './TrainerB';
import { TrainerC } from './TrainerC';
import { TrainerD } from './TrainerD';
import { TrainerE } from './TrainerE';
import { TrainerF } from './TrainerF';
import { TrainerG } from './TrainerG';
import { TrainerH } from './TrainerH';
import type { SaveInfo, TrainerProps } from './types';

const TRAINERS: Record<string, (p: TrainerProps) => React.ReactNode> = { A: TrainerA, B: TrainerB, C: TrainerC, D: TrainerD, E: TrainerE, F: TrainerF, G: TrainerG, H: TrainerH };

/** What the learner sees when a write fails (quota, a closed database, an aborted transaction). */
const errorText = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 160);

export function TaskScreen({ mode }: { mode: string }) {
  const app = useApp();
  const route = useRoute();
  const { back, layer } = useNav();
  const session = app.active;
  const [dirty, setDirty] = useState(false);
  const leaving = useRef(false);
  const savedTask = useRef<string | null>(null);
  // the freshest values after a save (React state lags behind the awaits)
  const latest = useRef<{ session: StoredSession; learner: typeof app.learner; attempts: typeof app.attempts } | null>(null);
  // M1: the save in flight (a second tap gets the same promise), the outcome waiting for a successful save, the move to the next task in flight
  const saveFlight = useRef(singleFlight<SaveInfo>());
  const pending = useRef<Outcome | null>(null);
  const advanceFlight = useRef(singleFlight<void>());
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const task = session ? currentTask(session) : null;
  const rt = useMemo(() => (task ? resolveTask(app.content, task) : null), [app.content, task]);

  // reset per task
  useEffect(() => { setDirty(false); savedTask.current = null; latest.current = null; saveFlight.current.reset(); advanceFlight.current.reset(); pending.current = null; setBusy(false); setSaveError(null); }, [task?.id]);

  const goNext = useCallback(async (s: StoredSession, learner: typeof app.learner, attempts: typeof app.attempts) => {
    const moved = moveNext({ session: s, now: Date.now(), content: app.content, learner, attempts, rnd: mulberry32(Date.now()), caps: { listening: deviceEnglishVoice() !== 'no' } });
    leaving.current = moved.status !== 'active';
    await app.saveSession(moved);
    const t = currentTask(moved);
    if (moved.status !== 'active' || !t) navigate(`summary?id=${moved.id}&s=today`, { replace: true });
    else navigate(`train-${t.mode.toLowerCase()}`, { replace: true });
  }, [app]);

  // the app was closed on a review: that task already has its result, move on
  useEffect(() => {
    if (session && task && currentIsRecorded(session) && savedTask.current !== task.id) void goNext(session, app.learner, app.attempts);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [session?.id, task?.id]);
  // no session: back to Home. Wrong route for the task: replace
  useEffect(() => {
    if (leaving.current) return;
    if (!session) { navigate('home', { replace: true }); return; }
    if (task && task.mode.toLowerCase() !== mode) navigate(`train-${task.mode.toLowerCase()}`, { replace: true });
  }, [session, task, mode]);
  // a task whose content is gone cannot be played: skip it
  useEffect(() => {
    if (session && task && !rt && !currentIsRecorded(session)) {
      const s = recordTask(session, { taskId: task.id, skipped: true, at: Date.now() });
      void goNext(s, app.learner, app.attempts);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [task?.id, rt]);

  const patterns = useMemo(() => new Map(app.content.constructions.map((c) => [c.id, c.pattern])), [app.content]);
  const onBlock = useCallback(() => layer('exit'), [layer]);
  useBackGuard(dirty && route.layer !== 'exit', onBlock);

  if (!session || !task || !rt) return <AppScreen flow top={<TopBack title="Сессия" onBack={back} />}><div className="empty-pane">Загрузка…</div></AppScreen>;

  /** Write the attempt, learner and session in ONE transaction. */
  const commit = async (o: Outcome): Promise<SaveInfo> => {
    const base = latest.current ?? { session, learner: app.learner, attempts: app.attempts };
    savedTask.current = task.id;
    const ts = Date.now();
    const attemptNo = base.attempts.filter((a) => a.constructionId === task.constructionId && a.mode === task.mode).length + 1;
    const attempt = toAttempt(rt, o, { sessionId: session.id, counter: session.attemptCounter, ts, attemptNo });
    const { state } = applyAttempt(base.learner, attempt);
    const res: TaskResult = {
      taskId: task.id, ...(attempt.id ? { attemptId: attempt.id } : {}), result: attempt.result, hints: attempt.hints,
      levelFrom: base.learner.progress[task.constructionId]?.level ?? 0, levelTo: state.progress[task.constructionId]?.level ?? 0, at: ts,
    };
    const nextSession = recordTask(session, res);
    try {
      await app.commitTask({ attempt, learner: state, session: nextSession });
    } catch (e) {
      savedTask.current = null;
      throw e;
    }
    latest.current = { session: nextSession, learner: state, attempts: [...base.attempts, attempt] };
    return infoOf(state);
  };
  /** Save once per task. A second call while the first is running (double tap) gets the same promise and writes nothing; after a failure the next call tries again.
   * Never rejects: a failure shows the error with a retry button and returns the stage as it was, `next()` refuses to leave until the attempt is saved. */
  const save = (o: Outcome): Promise<SaveInfo> => {
    pending.current = o;
    setBusy(true);
    return saveFlight.current.run(() => commit(o)).then(
      (info) => { setSaveError(null); pending.current = null; return info; },
      (e: unknown) => { setSaveError(errorText(e)); return infoOf(app.learner); },
    ).finally(() => setBusy(false));
  };
  const infoOf = (learner: typeof app.learner): SaveInfo => {
    const p = learner.progress[task.constructionId];
    const sk = skillOf(learner, task);
    return { stage: p ? stageOf(p) : 1, nextReview: sk ? inDays(sk.due, Date.now()) : '' };
  };
  /** The banner button: try the same save again. */
  const retry = async () => { if (pending.current) await save(pending.current); };
  const next = (): Promise<void> => {
    if (advanceFlight.current.done) return Promise.resolve();
    return advanceFlight.current.run(async () => {
      if (pending.current && !saveFlight.current.done) {
        await save(pending.current);
        if (!saveFlight.current.done) throw new Error('not saved'); // still not saved: stay on the task, the error is on the screen
      }
      const l = latest.current ?? { session, learner: app.learner, attempts: app.attempts };
      setBusy(true);
      try { await goNext(l.session, l.learner, l.attempts); } catch (e) { setSaveError(errorText(e)); setBusy(false); throw e; }
    }).catch(() => undefined);
  };

  const skip = async () => {
    const s = recordTask(session, { taskId: task.id, skipped: true, at: Date.now() });
    await advanceFlight.current.run(() => goNext(s, app.learner, app.attempts)).catch((e: unknown) => { setSaveError(errorText(e)); });
  };

  const left = remainingSeconds(session);
  const Trainer = TRAINERS[task.mode];
  const top = (
    <SessionBar done={session.cursor} total={session.queue.length} left={left === null ? '∞' : mmss(left)} onClose={() => (dirty ? layer('exit') : back())} />
  );
  const queue = <SessionQueue session={session} patterns={patterns} />;
  const hasResults = session.results.some((r) => !r.skipped);
  const exit = route.layer === 'exit' && (
    <Dialog
      title="Выйти из сессии?" onClose={back}
      foot={(
        <>
          <Buttons><Button onClick={back}>Остаться</Button><Button kind="p" data-testid="exit-confirm" onClick={() => { leaving.current = true; navigate('home', { replace: true }); }}>Выйти</Button></Buttons>
          {hasResults && <Buttons style={{ marginTop: 8 }}><Button kind="q" onClick={() => { leaving.current = true; const f = finishNow(session, Date.now()); void app.saveSession(f).then(() => navigate(`summary?id=${f.id}&s=today`, { replace: true })); }}>Завершить и посмотреть итоги</Button></Buttons>}
        </>
      )}
    >
      <p className="sec">{dirty ? 'Набранный ответ не проверен и пропадёт. Всё остальное сохранено, продолжишь с этого задания.' : 'Всё сохранено, продолжишь с этого задания.'}</p>
    </Dialog>
  );
  return (
    <AppScreen flow top={top} layers={exit || undefined} state={task.mode} taskId={task.id}>
      {saveError && (
        <div role="alert" data-testid="save-error" className="save-err">
          <Hint icon="warn">Не удалось сохранить ответ: {saveError}. Ответ не потерян, он на экране.</Hint>
          <Buttons><Button kind="p" data-testid="save-retry" onClick={() => void retry()} disabled={busy}>Повторить</Button></Buttons>
        </div>
      )}
      {Trainer ? <Trainer key={task.id} rt={rt} session={session} learner={app.learner} settings={app.settings} queue={queue} save={save} next={next} skip={skip} setDirty={setDirty} busy={busy} /> : <Block><BlockBody>Нет такого задания</BlockBody></Block>}
    </AppScreen>
  );
}

