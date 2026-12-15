// Microphone capture for the trainers: state, elapsed time that does not count pauses, a level meter, an optional hard cap. Raw capture lives in src/voice/capture.ts.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Recorder, type Take } from '../../voice';

export type RecUi = 'idle' | 'recording' | 'paused' | 'denied' | 'error';
export const LEVEL_BARS = 28;

export function useRecorder(o: { maxMs?: number; onTake: (t: Take) => void }) {
  const rec = useRef<Recorder>(new Recorder());
  const [state, setState] = useState<RecUi>('idle');
  const [elapsed, setElapsed] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(LEVEL_BARS).fill(0));
  const [error, setError] = useState('');
  const clock = useRef({ acc: 0, since: 0 });
  const onTake = useRef(o.onTake);
  onTake.current = o.onTake;
  const meter = useRef<{ ctx: AudioContext; stop: () => void } | null>(null);
  // true from the moment the UI shows "recording" until it shows anything else: makes a second start() or stop() a no-op
  const live = useRef(false);

  const stopMeter = useCallback(() => { meter.current?.stop(); meter.current = null; setLevels(Array(LEVEL_BARS).fill(0)); }, []);
  const startMeter = useCallback((stream: MediaStream) => {
    try {
      const ctx = new AudioContext();
      const an = ctx.createAnalyser();
      an.fftSize = 512;
      ctx.createMediaStreamSource(stream).connect(an);
      const buf = new Float32Array(an.fftSize);
      const id = window.setInterval(() => {
        an.getFloatTimeDomainData(buf);
        let s = 0;
        for (const x of buf) s += x * x;
        const rms = Math.sqrt(s / buf.length);
        const v = Math.min(1, Math.max(0, (20 * Math.log10(rms + 1e-6) + 60) / 50));
        setLevels((xs) => [...xs.slice(1), v]);
      }, 70);
      meter.current = { ctx, stop: () => { window.clearInterval(id); void ctx.close(); } };
    } catch { /* no meter: the timer still shows that it records */ }
  }, []);

  const start = useCallback(async () => {
    setError('');
    try {
      await rec.current.start();
    } catch (e) {
      setState(e instanceof Error && (e.name === 'NotAllowedError' || e.name === 'SecurityError') ? 'denied' : 'error');
      setError(e instanceof Error ? e.message : String(e));
      return false;
    }
    // released (screen left) while the microphone request was pending: nothing is recording
    if (rec.current.state === 'idle') return false;
    if (live.current) return true; // a second start() that shared the first one's request
    live.current = true;
    clock.current = { acc: 0, since: performance.now() };
    setElapsed(0); setState('recording');
    if (rec.current.media) startMeter(rec.current.media);
    return true;
  }, [startMeter]);

  const stop = useCallback(async () => {
    if (!live.current) return;
    live.current = false;
    stopMeter();
    let t: Take;
    try { t = await rec.current.stop(); } catch (e) { setState('error'); setError(e instanceof Error ? e.message : String(e)); return; }
    setState('idle'); setElapsed(t.durationMs);
    onTake.current(t);
  }, [stopMeter]);

  // the recorder ended by itself (headset unplugged, permission revoked, a call): keep what was captured and say so
  useEffect(() => {
    const r = rec.current;
    r.onUnexpectedEnd = (t, reason) => {
      if (!live.current) return;
      live.current = false;
      stopMeter();
      setState('idle'); setElapsed(t.durationMs);
      setError(reason === 'track-ended' ? 'Микрофон отключился, запись остановлена. Сохранено то, что успело записаться.' : 'Запись прервалась. Сохранено то, что успело записаться.');
      onTake.current(t);
    };
    return () => { r.onUnexpectedEnd = undefined; };
  }, [stopMeter]);

  const pause = useCallback(() => {
    if (rec.current.state !== 'recording') return;
    rec.current.pause();
    clock.current.acc += performance.now() - clock.current.since;
    setState('paused');
  }, []);
  const resume = useCallback(() => {
    if (rec.current.state !== 'paused') return;
    rec.current.resume();
    clock.current.since = performance.now();
    setState('recording');
  }, []);

  // timer + cap
  useEffect(() => {
    if (state !== 'recording') return;
    const id = window.setInterval(() => {
      const ms = clock.current.acc + performance.now() - clock.current.since;
      setElapsed(ms);
      if (o.maxMs && ms >= o.maxMs) void stop();
    }, 200);
    return () => window.clearInterval(id);
  }, [state, o.maxMs, stop]);

  // leaving the screen releases the microphone, also when the request for it is still pending
  useEffect(() => { const r = rec.current; return () => { meter.current?.stop(); live.current = false; r.release(); }; }, []);

  return { state, elapsed, levels, error, start, stop, pause, resume, reset: () => { live.current = false; setState('idle'); setElapsed(0); setError(''); } };
}
