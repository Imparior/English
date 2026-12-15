// Диагностика, часть «Голос»: three short voice samples (read aloud, answer a question, tell about yourself). Each is analysed and saved as a recording (mode D).
// Nothing is graded here: the samples are the baseline the learner and an AI can compare later. Every sample can be skipped.
import { useState } from 'react';
import { DIAG_VOICE_MAX_MS, DIAG_VOICE_SAMPLES } from '../../session';
import { AudioPlayer, Block, BlockBody, Button, Foot, Hint, MeasureGrid, ModeHead, Recorder, SessionBar, TaskCard, TaskLayout } from '../components';
import { useVoiceTake } from '../voice/use-take';
import { measurementsOf } from '../voice/format';
import { AppScreen } from './frame';

export function DiagVoice({ onSaved, onDone, onExit, left }: { onSaved: (recordingId: string) => Promise<void>; onDone: () => void; onExit: () => void; left: number }) {
  const [i, setI] = useState(0);
  return <Sample key={i} i={i} left={left} onExit={onExit} onNext={async (id) => { if (id) await onSaved(id); if (i + 1 >= DIAG_VOICE_SAMPLES.length) onDone(); else setI(i + 1); }} />;
}

function Sample({ i, left, onNext, onExit }: { i: number; left: number; onNext: (recordingId?: string) => Promise<void>; onExit: () => void }) {
  const s = DIAG_VOICE_SAMPLES[i]!;
  const vt = useVoiceTake({ maxMs: DIAG_VOICE_MAX_MS });
  const { rec } = vt;
  const [saving, setSaving] = useState(false);
  const review = !!vt.take;
  const recState = rec.state === 'recording' || rec.state === 'paused' ? rec.state : rec.state === 'denied' || rec.state === 'error' ? 'denied' : review ? 'take' : 'idle';

  async function next() {
    if (saving) return;
    setSaving(true);
    const id = await vt.persist({ mode: 'D', ...(s.en ? { referenceText: s.en, promptEn: s.en } : {}), ...(s.ru ? { promptRu: s.ru } : {}), taskId: `diag-voice-${s.id}` });
    await onNext(id);
  }
  const busy = rec.state === 'recording' || rec.state === 'paused';
  return (
    <AppScreen flow top={<SessionBar done={9 + i} total={9 + DIAG_VOICE_SAMPLES.length} left={`${left} мин`} onClose={onExit} closeLabel="Прервать диагностику" />} state="voice">
      <TaskLayout
        two reviewSplitOnly
        head={<ModeHead mode="F" name="Голос" help={`Голос · ${i + 1} из ${DIAG_VOICE_SAMPLES.length}`} />}
        a={(
          <>
            <TaskCard>
              <p className="sec">{s.help}</p>
              {s.en && <p className="en big" data-testid="prompt" style={{ fontSize: 20, fontWeight: 500, lineHeight: 1.4 }}>{s.en}</p>}
              {s.ru && <p className="ru" data-testid="prompt" style={{ fontSize: 18, fontWeight: 500, lineHeight: 1.4 }}>{s.ru}</p>}
            </TaskCard>
            <Block>
              <Recorder state={recState} time={rec.elapsed} levels={rec.levels} maxMs={DIAG_VOICE_MAX_MS} idleHint="Нажми и говори около 20 секунд"
                onRecord={() => void rec.start()} onStop={() => void rec.stop()} onPause={rec.pause} onResume={rec.resume} onRetry={() => void rec.start()} />
            </Block>
            {review && (
              <Block head="ТВОЯ ЗАПИСЬ">
                <BlockBody tight>
                  <AudioPlayer src={vt.url} durationMs={vt.take!.durationMs} />
                  {vt.busy && <p className="sec">Анализ записи…</p>}
                  {vt.summary && <MeasureGrid items={measurementsOf(vt.summary, 'H', vt.take!.durationMs).slice(0, 4)} />}
                  <Hint icon="info">Запись ничего не оценивает: она остаётся как точка отсчёта.</Hint>
                </BlockBody>
              </Block>
            )}
          </>
        )}
        foot={busy ? undefined : (
          <Foot>
            {review && <Button icon="redo" data-testid="diag-voice-again" onClick={() => vt.discard()}>Ещё раз</Button>}
            <Button kind="p" data-testid="diag-voice-next" disabled={saving} onClick={() => void next()}>{review ? (i + 1 >= DIAG_VOICE_SAMPLES.length ? 'Готово' : 'Дальше') : 'Пропустить'}</Button>
          </Foot>
        )}
      />
    </AppScreen>
  );
}
