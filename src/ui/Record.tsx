import { useEffect, useRef, useState } from 'react';
import { Recorder, type RecState, type Take } from '../voice';
import { deleteRecording, listRecordings, requestPersistence, saveRecording, type RecordingRow } from '../storage';

const fmt = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const ext = (mime: string) => (mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm');

export function Record({ onBack }: { onBack: () => void }) {
  const rec = useRef(new Recorder());
  const [state, setState] = useState<RecState>('idle');
  const [take, setTake] = useState<Take | null>(null);
  const [url, setUrl] = useState('');
  const [rows, setRows] = useState<RecordingRow[]>([]);
  const [err, setErr] = useState('');
  const [elapsed, setElapsed] = useState(0);

  const refresh = () => listRecordings().then(setRows);
  useEffect(() => { void refresh(); }, []);
  useEffect(() => {
    if (state !== 'recording') return;
    const t0 = Date.now() - elapsed;
    const i = setInterval(() => setElapsed(Date.now() - t0), 200);
    return () => clearInterval(i);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!take) { setUrl(''); return; }
    const u = URL.createObjectURL(take.blob); setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [take]);

  async function start() {
    setErr(''); setTake(null); setElapsed(0);
    try { await rec.current.start(); setState('recording'); }
    catch (e) { setErr(e instanceof Error && e.name === 'NotAllowedError' ? 'Нет доступа к микрофону. Разреши его в настройках сайта.' : `Не удалось начать запись: ${String(e)}`); }
  }
  const pause = () => { rec.current.pause(); setState('paused'); };
  const resume = () => { rec.current.resume(); setState('recording'); };
  async function stop() { const t = await rec.current.stop(); setState('idle'); setTake(t); setElapsed(t.durationMs); }
  async function save() {
    if (!take) return;
    void requestPersistence();
    await saveRecording({ id: crypto.randomUUID(), ts: Date.now(), durationMs: take.durationMs, mime: take.mime, size: take.blob.size, label: '', blob: take.blob });
    setTake(null); await refresh();
  }
  const fileOf = (b: Blob, mime: string, ts: number) => new File([b], `english-${new Date(ts).toISOString().slice(0, 19).replace(/[:T]/g, '-')}.${ext(mime)}`, { type: mime });
  function download(b: Blob, mime: string, ts: number) {
    const f = fileOf(b, mime, ts); const u = URL.createObjectURL(f);
    const a = document.createElement('a'); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 1000);
  }
  async function share(b: Blob, mime: string, ts: number) {
    const f = fileOf(b, mime, ts);
    if (navigator.canShare?.({ files: [f] })) await navigator.share({ files: [f] }).catch(() => undefined);
    else download(b, mime, ts);
  }

  return (
    <div className="lmain">
      <header><button className="back" onClick={onBack} aria-label="Назад">‹</button><h1>Запись голоса</h1></header>
      <div className="ltimer" data-testid="timer">{fmt(elapsed)}</div>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="row">
        {state === 'idle' && <button className="ltile primary" onClick={start}>{take ? 'Записать заново' : 'Запись'}</button>}
        {state === 'recording' && <><button className="ltile" onClick={pause}>Пауза</button><button className="ltile primary" onClick={stop}>Стоп</button></>}
        {state === 'paused' && <><button className="ltile" onClick={resume}>Продолжить</button><button className="ltile primary" onClick={stop}>Стоп</button></>}
      </div>
      {take && (
        <section data-testid="take">
          <audio controls src={url} />
          <p className="meta">{take.mime} · {(take.blob.size / 1024).toFixed(0)} КБ</p>
          <div className="row">
            <button className="ltile primary" onClick={save}>Сохранить</button>
            <button className="ltile" onClick={() => download(take.blob, take.mime, Date.now())}>Скачать</button>
            <button className="ltile" onClick={() => share(take.blob, take.mime, Date.now())}>Поделиться</button>
          </div>
        </section>
      )}
      <h2>Сохранённые</h2>
      {rows.length === 0 && <p className="meta">Пока пусто.</p>}
      {rows.map((r) => <Saved key={r.id} r={r} onDownload={download} onShare={share} onDelete={async () => { await deleteRecording(r.id); await refresh(); }} />)}
    </div>
  );
}

function Saved({ r, onDownload, onShare, onDelete }: { r: RecordingRow; onDownload: (b: Blob, m: string, t: number) => void; onShare: (b: Blob, m: string, t: number) => void; onDelete: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => { const u = URL.createObjectURL(r.blob); setUrl(u); return () => URL.revokeObjectURL(u); }, [r.blob]);
  return (
    <section className="saved" data-testid="saved">
      <p className="meta">{new Date(r.ts).toLocaleString('ru-RU')} · {fmt(r.durationMs)} · {(r.size / 1024).toFixed(0)} КБ</p>
      <audio controls src={url} />
      <div className="row">
        <button className="ltile" onClick={() => onDownload(r.blob, r.mime, r.ts)}>Скачать</button>
        <button className="ltile" onClick={() => onShare(r.blob, r.mime, r.ts)}>Поделиться</button>
        <button className="ltile" onClick={onDelete}>Удалить</button>
      </div>
    </section>
  );
}
