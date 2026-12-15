// Shared components, part 6: voice (Recorder, AudioPlayer, Waveform, PitchChart, MeasureGrid, NotMeasuredList, CodeBox, DropZone). Classes: design/mockup/app.css.
import { type ReactNode, useEffect, useRef, useState } from 'react';
import { Icon } from '../icons';
import { Button, StatusWord, cx } from './atoms';
import { Hint } from './atoms';
import { Rows, Row } from './layout';

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;

// ---- Recorder: record / pause / resume / stop; take = time + «Запись готова»; denied = warn hint + Повторить ----------------------------------
export interface RecorderProps {
  state: 'idle' | 'recording' | 'paused' | 'take' | 'denied';
  /** ms */
  time: number;
  levels?: number[];
  idleHint?: ReactNode;
  /** Shown under the controls while recording (e.g. the measured latency). */
  note?: ReactNode;
  /** Maximum length, shown as «из 2:00». */
  maxMs?: number;
  onRecord: () => void;
  onStop: () => void;
  onPause?: () => void;
  onResume?: () => void;
  onRetry?: () => void;
  deniedText?: string;
}
export function Recorder(p: RecorderProps) {
  if (p.state === 'denied') {
    return (
      <div className="recbox" data-testid="recorder" data-rec="denied">
        <Hint icon="warn">{p.deniedText ?? 'Нет доступа к микрофону. Разреши его в настройках сайта и нажми «Повторить».'}</Hint>
        <Button kind="p" icon="refresh" onClick={p.onRetry ?? p.onRecord}>Повторить</Button>
      </div>
    );
  }
  const time = <span className="rectime num" data-testid="rec-time">{mmss(p.time / 1000)}</span>;
  if (p.state === 'take') return <div className="recbox" data-testid="recorder" data-rec="take">{time}<StatusWord kind="pos">Запись готова</StatusWord></div>;
  const rec = p.state === 'recording', paused = p.state === 'paused';
  return (
    <div className="recbox" data-testid="recorder" data-rec={p.state}>
      {time}
      {(rec || paused) && (
        <span className="reclevel" aria-hidden="true" style={paused ? { opacity: 0.4 } : undefined}>
          {(p.levels ?? Array(28).fill(0.1)).map((v, i) => <i key={i} style={{ height: `${4 + Math.round(v * 22)}px` }} />)}
        </span>
      )}
      {rec ? <StatusWord kind="neg">Идёт запись</StatusWord> : paused ? <StatusWord kind="mut">Пауза</StatusWord> : <span className="sec">{p.idleHint ?? 'Нажми, чтобы начать запись'}</span>}
      <div className="recrow">
        <span className="side-b">
          {rec && p.onPause && <Button size="m" icon="pause" onClick={p.onPause} data-testid="rec-pause">Пауза</Button>}
          {paused && p.onResume && <Button size="m" icon="mic" onClick={p.onResume} data-testid="rec-resume">Дальше</Button>}
        </span>
        <button type="button" className={cx('recbtn', rec && 'on')} aria-label={rec || paused ? 'Остановить запись' : 'Начать запись'} data-testid="rec-btn" onClick={rec || paused ? p.onStop : p.onRecord}><i /></button>
        <span className="side-b">{(rec || paused) && <Button size="m" icon="stop" onClick={p.onStop} data-testid="rec-stop">Стоп</Button>}</span>
      </div>
      {p.note && <p className="meta" style={{ textAlign: 'center' }}>{p.note}</p>}
      {p.maxMs && (rec || paused) && <p className="meta">Лимит записи {mmss(p.maxMs / 1000)}</p>}
    </div>
  );
}

// ---- AudioPlayer: play, scrub track, times -------------------------------------------------------------------------------------------------------
export function AudioPlayer({ src, durationMs, primary, onPlay }: { src: string; durationMs?: number; primary?: boolean; onPlay?: () => void }) {
  const ref = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [at, setAt] = useState(0);
  const [dur, setDur] = useState(durationMs ? durationMs / 1000 : 0);
  useEffect(() => { setAt(0); setPlaying(false); }, [src]);
  const toggle = () => { const a = ref.current; if (!a) return; if (a.paused) { void a.play(); onPlay?.(); } else a.pause(); };
  return (
    <div className="player" data-testid="player">
      <audio ref={ref} src={src} preload="metadata" onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => { setPlaying(false); setAt(0); }}
        onTimeUpdate={(e) => setAt(e.currentTarget.currentTime)} onLoadedMetadata={(e) => { if (!durationMs && Number.isFinite(e.currentTarget.duration)) setDur(e.currentTarget.duration); }} />
      <button type="button" className={cx('play', primary && 'p')} aria-label={playing ? 'Пауза' : 'Слушать'} onClick={toggle}><Icon name={playing ? 'pause' : 'play'} /></button>
      <div className="scrub"><div className="tr"><i style={{ width: `${dur ? Math.min(100, (at / dur) * 100) : 0}%` }} /></div><div className="tm"><span>{mmss(at)}</span><span>{mmss(dur)}</span></div></div>
    </div>
  );
}

// ---- Waveform: bars from a 0..1 series; the played part in ink ---------------------------------------------------------------------------------------
export function Waveform({ values, played = 0 }: { values: number[]; played?: number }) {
  const n = values.length;
  if (!n) return null;
  return (
    <svg className="wave" viewBox="0 0 600 56" preserveAspectRatio="none" aria-hidden="true">
      {values.map((v, i) => {
        const h = Math.max(2, Math.round(52 * v));
        return <rect key={i} className={i / n < played ? 'on' : undefined} x={i * (600 / n) + 1} y={28 - h / 2} width={Math.max(1, 600 / n - 3)} height={h} rx="1.5" />;
      })}
    </svg>
  );
}

// ---- PitchChart: semitones re the median, reference dashed, you solid, gaps where unvoiced ---------------------------------------------------------
export interface PitchSeries { st: (number | null)[]; hopMs: number }
export function PitchChart({ you, other: refSeries, label = 'Мелодия речи, полутона' }: { you?: PitchSeries | null; other?: PitchSeries | null; label?: string }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setW(Math.round(el.clientWidth)));
    ro.observe(el);
    setW(Math.round(el.clientWidth));
    return () => ro.disconnect();
  }, []);
  const series = [refSeries, you].filter((s): s is PitchSeries => !!s);
  const dur = Math.max(1, ...series.map((s) => (s.st.length * s.hopMs) / 1000));
  const vals = series.flatMap((s) => s.st).filter((x): x is number => x !== null);
  const lo = Math.min(-8, Math.floor((Math.min(0, ...vals) - 1) / 2) * 2), hi = Math.max(13, Math.ceil((Math.max(0, ...vals) + 1) / 2) * 2);
  const H = 180, L = 30, B = 22, T = 8;
  const y = (st: number) => T + (H - T - B) * (1 - (st - lo) / (hi - lo));
  const x = (sec: number) => L + (w - L - 6) * (sec / dur);
  const path = (s: PitchSeries) => {
    let d = '', pen = false;
    s.st.forEach((v, i) => { if (v === null) { pen = false; return; } d += `${pen ? 'L' : 'M'}${x((i * s.hopMs) / 1000).toFixed(1)},${y(v).toFixed(1)}`; pen = true; });
    return d;
  };
  const ticks = [-6, 0, 6, 12].filter((t) => t >= lo && t <= hi);
  const step = dur > 20 ? 5 : dur > 8 ? 2 : 1;
  return (
    <div ref={box} className="chartbox" role="img" aria-label={label} data-testid="pitch-chart">
      {w > 0 && (
        <svg className="chart" width={w} height={H} viewBox={`0 0 ${w} ${H}`} aria-hidden="true">
          {ticks.map((t) => <g key={t}><line className="grid" x1={L} x2={w} y1={y(t)} y2={y(t)} /><text className="axis" x={L - 6} y={y(t) + 4} textAnchor="end">{t > 0 ? `+${t}` : String(t).replace('-', '−')}</text></g>)}
          {Array.from({ length: Math.floor(dur / step) + 1 }, (_, i) => i * step).map((s) => <text key={s} className="axis" x={x(s)} y={H - 6} textAnchor="middle">{s} с</text>)}
          {refSeries && <path className="ref" d={path(refSeries)} />}
          {you && <path className="ln" d={path(you)} />}
        </svg>
      )}
    </div>
  );
}
export const ChartLegend = ({ other: hasRef, otherLabel = 'Прошлая запись', you = true }: { other?: boolean; otherLabel?: string; you?: boolean }) => (
  <div className="legend">{hasRef && <span><i className="ref" />{otherLabel}</span>}{you && <span><i />Ты</span>}<span>полутоны от среднего тона записи</span></div>
);

// ---- MeasureGrid / NotMeasuredList -----------------------------------------------------------------------------------------------------------------
export function MeasureGrid({ items }: { items: { value: ReactNode; unit?: string; label: string; muted?: boolean }[] }) {
  return <div className="ms" data-testid="measures">{items.map((m, i) => <div key={i} className={m.muted ? 'nm' : undefined}><b>{m.value}{m.unit && <small>{m.unit}</small>}</b><span>{m.label}</span></div>)}</div>;
}
export const NotMeasuredList = ({ rows }: { rows: { title: string; why: string }[] }) => (
  <div data-testid="not-measured"><Rows>{rows.map((r) => <Row key={r.title} dense lead="info" title={r.title} sub={r.why} />)}</Rows></div>
);

// ---- CodeBox / DropZone -----------------------------------------------------------------------------------------------------------------------------
export const CodeBox = ({ children, testId }: { children: ReactNode; testId?: string }) => <div className="code" data-testid={testId} tabIndex={0}>{children}</div>;

export function DropZone({ label, accept, onText, testId }: { label: string; accept: string; onText: (text: string) => void; testId?: string }) {
  const [over, setOver] = useState(false);
  const read = async (f: File | undefined) => { if (f) onText(await f.text()); };
  return (
    <label className="drop" style={over ? { borderColor: 'var(--c3-acc)' } : undefined} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void read(e.dataTransfer.files[0]); }}>
      <Icon name="upload" /><span>{label}</span>
      <input type="file" accept={accept} hidden data-testid={testId} onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
    </label>
  );
}
