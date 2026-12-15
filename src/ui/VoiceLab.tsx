import { useEffect, useRef, useState, type ReactNode } from 'react';
import { analyzeBlob, Recorder, type AnalysisResult, type Measure, type NotMeasuredCode, type QualityFlag, type RecState, type Take, type Unit } from '../voice';
import { listRecordings, requestPersistence, saveRecording, type RecordingRow } from '../storage';

const UNIT_RU: Record<Unit, string> = {
  ms: 'мс', dBFS: 'дБFS', dB: 'дБ', '%': '%', Hz: 'Гц', st: 'полутонов', 'st/s': 'полутонов/с', 'syll/s': 'слогов/с', count: '', ratio: '×', r: '',
};
const REASON_RU: Record<NotMeasuredCode, string> = {
  empty: 'запись пустая',
  'too-short': 'запись слишком короткая',
  'no-speech': 'речь не найдена',
  'stationary-signal': 'ровный гул без речи (сеть, вентилятор)',
  'continuous-voicing': 'звук без пауз на всей записи, это не речь',
  'no-syllables': 'слоги не найдены',
  'no-silence': 'нет тишины, чтобы измерить шум',
  'too-few-voiced': 'слишком мало звонкой речи',
  'too-few-syllables': 'меньше трёх слогов',
  'no-pauses': 'пауз нет',
  'no-reference': 'эталон не выбран',
  'reference-unusable': 'в эталоне не найдена речь',
  'digital-silence': 'фон — полная цифровая тишина, отношение не ограничено',
  'flat-contour': 'кривая почти ровная, сравнивать форму нечего',
};
const FLAG_RU: Record<QualityFlag, string> = {
  clipping: 'Перегруз: часть сигнала обрезана. Отодвинь микрофон или говори тише.',
  'too-quiet': 'Очень тихо: поднеси микрофон ближе.',
  noisy: 'Много шума: сигнал меньше чем на 15 дБ громче фона.',
  'no-speech': 'Речь не найдена.',
  'too-short': 'Запись короче полсекунды.',
  'non-finite-samples': 'В записи были битые отсчёты, они заменены нулями.',
};
const FIELD_RU: Record<string, string> = {
  'quality.rms': 'Громкость (RMS)', 'quality.peak': 'Пик', 'quality.clipping': 'Клиппинг', 'quality.noiseFloor': 'Уровень шума',
  'quality.speechLevel': 'Уровень речи', 'quality.snr': 'Сигнал/шум',
  'speech.latency': 'Задержка до начала речи', 'speech.span': 'Длительность высказывания', 'speech.phonation': 'Время звучания без пауз',
  'speech.pauseCount': 'Пауз (от 200 мс)', 'speech.longestPause': 'Самая длинная пауза', 'speech.meanPause': 'Средняя пауза', 'speech.totalPause': 'Паузы всего',
  'rate.syllableCount': 'Слогов', 'rate.speechRate': 'Темп речи (с паузами)', 'rate.articulationRate': 'Темп артикуляции (без пауз)',
  'pitch.voiced': 'Звонкая речь', 'pitch.median': 'Высота голоса (медиана)', 'pitch.p5': 'Нижняя граница (5%)', 'pitch.p95': 'Верхняя граница (95%)',
  'pitch.range': 'Диапазон высоты (5–95%)', 'pitch.final': 'Движение тона в конце', 'syllables.prominence': 'Выделенные слоги', comparison: 'Сравнение с эталоном',
  'comparison.pitchDistance': 'Расхождение мелодии', 'comparison.pitchCorrelation': 'Сходство мелодии', 'comparison.energyCorrelation': 'Сходство громкости',
};
const DIR_RU = { rise: 'подъём', fall: 'понижение', level: 'ровно' } as const;

const fmtNum = (v: number) => v.toLocaleString('ru-RU', { maximumFractionDigits: 2 });
const fmtM = (m: Measure | null | undefined) => (m ? `${fmtNum(m.value)}${UNIT_RU[m.unit] ? ` ${UNIT_RU[m.unit]}` : ''}` : '—');

export function VoiceLab({ onBack }: { onBack: () => void }) {
  const rec = useRef(new Recorder());
  const [recState, setRecState] = useState<RecState>('idle');
  const [take, setTake] = useState<Take | null>(null);
  const [rows, setRows] = useState<RecordingRow[]>([]);
  const [pick, setPick] = useState('');
  const [refPick, setRefPick] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [result, setResult] = useState<AnalysisResult | null>(null);

  const refresh = () => listRecordings().then(setRows);
  useEffect(() => { void refresh(); }, []);
  // Leaving the screen mid-recording releases the microphone.
  useEffect(() => () => { if (rec.current.state !== 'idle') void rec.current.stop().catch(() => undefined); }, []);

  const blobOf = (id: string): Blob | undefined => (id === 'take' ? take?.blob : rows.find((r) => r.id === id)?.blob);

  async function run(id: string, refId: string, t: Take | null = take) {
    const blob = id === 'take' ? t?.blob : blobOf(id);
    if (!blob) return;
    setBusy(true); setErr(''); setResult(null);
    try {
      const refBlob = refId ? (refId === 'take' ? t?.blob : blobOf(refId)) : undefined;
      const reference = refBlob ? await analyzeBlob(refBlob) : undefined;
      setResult(await analyzeBlob(blob, reference));
    } catch (e) {
      setErr(`Не удалось проанализировать запись: ${e instanceof Error ? e.message : String(e)}`);
    } finally { setBusy(false); }
  }

  async function start() {
    setErr(''); setTake(null); setResult(null);
    try { await rec.current.start(); setRecState('recording'); }
    catch (e) { setErr(e instanceof Error && e.name === 'NotAllowedError' ? 'Нет доступа к микрофону. Разреши его в настройках сайта.' : `Не удалось начать запись: ${String(e)}`); }
  }
  async function stop() {
    const t = await rec.current.stop();
    setRecState('idle'); setTake(t); setPick('take');
    await run('take', refPick, t);
  }
  async function save() {
    if (!take) return;
    void requestPersistence();
    const id = crypto.randomUUID();
    await saveRecording({ id, ts: Date.now(), durationMs: take.durationMs, mime: take.mime, size: take.blob.size, label: '', blob: take.blob });
    setTake(null); setPick(id); await refresh();
  }

  const options = [
    ...(take ? [{ id: 'take', label: 'Новая запись (не сохранена)' }] : []),
    ...rows.map((r) => ({ id: r.id, label: `${new Date(r.ts).toLocaleString('ru-RU')} · ${(r.durationMs / 1000).toFixed(1)} с` })),
  ];

  return (
    <div className="lmain">
      <header><button className="back" onClick={onBack} aria-label="Назад">‹</button><h1>Лаборатория голоса</h1></header>
      <p className="meta">Измерения записи: громкость, паузы, темп, высота голоса. Только числа с единицами, без оценок.</p>
      {err && <p className="err" role="alert">{err}</p>}
      <div className="row">
        {recState === 'idle'
          ? <button className="ltile primary" onClick={start} disabled={busy}>{take ? 'Записать заново' : 'Записать'}</button>
          : <button className="ltile primary" onClick={stop}>Стоп</button>}
        {take && recState === 'idle' && <button className="ltile" onClick={save}>Сохранить запись</button>}
      </div>
      {recState === 'recording' && <p className="meta">Идёт запись…</p>}
      <label className="lfield">Запись
        <select value={pick} onChange={(e) => setPick(e.target.value)} data-testid="pick">
          <option value="">— выбери —</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <label className="lfield">Эталон для сравнения (необязательно)
        <select value={refPick} onChange={(e) => setRefPick(e.target.value)} data-testid="ref-pick">
          <option value="">нет</option>
          {options.filter((o) => o.id !== pick).map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
        </select>
      </label>
      <button className="ltile primary" disabled={!pick || busy || recState !== 'idle'} onClick={() => run(pick, refPick)}>Анализировать</button>
      {busy && <p className="meta" data-testid="busy">Анализ…</p>}
      {result && <Results r={result} />}
    </div>
  );
}

function Row({ field, m, children }: { field: string; m?: Measure | null; children?: ReactNode }) {
  return (
    <div className="kv" data-testid={`m-${field}`}>
      <span>{FIELD_RU[field] ?? field}</span><b>{children ?? fmtM(m)}</b>
    </div>
  );
}

function Results({ r }: { r: AnalysisResult }) {
  const q = r.quality, s = r.speech, p = r.pitch, c = r.comparison;
  const prominent = r.syllables.filter((x) => x.prominent).length;
  return (
    <section className="lab" data-testid="results">
      {q.flags.length > 0 && <ul className="flags">{q.flags.map((f) => <li key={f}>{FLAG_RU[f]}</li>)}</ul>}
      <Plot r={r} />
      <h2>Качество записи</h2>
      <Row field="quality.rms" m={q.rms} /><Row field="quality.peak" m={q.peak} /><Row field="quality.clipping" m={q.clipping} />
      <Row field="quality.noiseFloor" m={q.noiseFloor} /><Row field="quality.speechLevel" m={q.speechLevel} /><Row field="quality.snr" m={q.snr} />
      <h2>Речь и паузы</h2>
      <Row field="speech.latency" m={s.latency} /><Row field="speech.span" m={s.span} /><Row field="speech.phonation" m={s.phonation} />
      <Row field="speech.pauseCount" m={s.pauseCount} /><Row field="speech.longestPause" m={s.longestPause} /><Row field="speech.meanPause" m={s.meanPause} />
      <Row field="speech.totalPause" m={s.totalPause} />
      {s.pauses.length > 0 && <p className="meta">Паузы: {s.pauses.map((x) => `${fmtNum(x.startMs / 1000)} с (${x.durationMs} мс)`).join(', ')}</p>}
      <h2>Темп</h2>
      <Row field="rate.syllableCount" m={r.rate.syllableCount} /><Row field="rate.speechRate" m={r.rate.speechRate} />
      <Row field="rate.articulationRate" m={r.rate.articulationRate} />
      <h2>Высота голоса</h2>
      <Row field="pitch.voiced" m={p.voiced} /><Row field="pitch.median" m={p.median} /><Row field="pitch.p5" m={p.p5} /><Row field="pitch.p95" m={p.p95} />
      <Row field="pitch.range" m={p.range} />
      <Row field="pitch.final">{p.final ? `${DIR_RU[p.final.direction]}, ${fmtM(p.final.change)}` : '—'}</Row>
      <Row field="syllables.prominence">{r.syllables.length >= 3 ? `${prominent} из ${r.syllables.length}` : '—'}</Row>
      {c && <>
        <h2>Сравнение с эталоном</h2>
        <div className="kv" data-testid="m-comparison.durationRatio"><span>Длительность относительно эталона</span><b>{fmtM(c.durationRatio)}</b></div>
        <div className="kv"><span>Расхождение мелодии (в среднем)</span><b>{fmtM(c.pitchDistance)}</b></div>
        <div className="kv"><span>Сходство мелодии (корреляция r)</span><b>{fmtM(c.pitchCorrelation)}</b></div>
        <div className="kv"><span>Расхождение громкости (в среднем)</span><b>{fmtM(c.energyDistance)}</b></div>
        <div className="kv"><span>Сходство громкости (корреляция r)</span><b>{fmtM(c.energyCorrelation)}</b></div>
        <div className="kv"><span>Отклонение ритма</span><b>{fmtM(c.timingDeviation)}</b></div>
        <div className="kv"><span>Конец фразы: у тебя / в эталоне</span>
          <b>{c.finalMovement.user ? DIR_RU[c.finalMovement.user] : '—'} / {c.finalMovement.reference ? DIR_RU[c.finalMovement.reference] : '—'}</b></div>
      </>}
      {r.notMeasured.length > 0 && <>
        <h2>Не измерено</h2>
        <ul className="nm" data-testid="not-measured">
          {r.notMeasured.map((n) => <li key={n.field}>{FIELD_RU[n.field] ?? n.field}: {REASON_RU[n.code] ?? n.reason}</li>)}
        </ul>
      </>}
      <p className="meta">Длина {fmtNum(r.input.duration.value / 1000)} с · {r.input.sampleRate} Гц</p>
    </section>
  );
}

/** Pitch contour (log Hz, dots) over energy (filled area), speech segments shaded, syllable nuclei as ticks. */
function Plot({ r }: { r: AnalysisResult }) {
  const { hopMs, f0Hz, energyDbfs, speech } = r.contours;
  const n = energyDbfs.length;
  if (n < 2) return null;
  const W = 600, H = 200, padL = 36, padB = 18, plotW = W - padL, plotH = H - padB;
  const durMs = (n - 1) * hopMs;
  const x = (ms: number) => padL + (ms / durMs) * plotW;
  // Energy: -80..0 dBFS into the lower 45 %.
  const ey = (db: number) => plotH - (Math.max(0, Math.min(80, db + 80)) / 80) * plotH * 0.45;
  const area = `M${x(0)},${plotH} ` + energyDbfs.map((e, i) => `L${x(i * hopMs).toFixed(1)},${ey(e).toFixed(1)}`).join(' ') + ` L${x(durMs)},${plotH} Z`;
  const voiced = f0Hz.filter((v): v is number => v !== null);
  const lo = voiced.length ? Math.min(...voiced) * 0.9 : 80, hi = voiced.length ? Math.max(...voiced) * 1.1 : 400;
  const fy = (hz: number) => 6 + (1 - Math.log(hz / lo) / Math.log(hi / lo)) * (plotH - 12);
  const segs: [number, number][] = [];
  speech.forEach((v, i) => { if (v && (i === 0 || !speech[i - 1])) segs.push([i, i]); if (v) segs[segs.length - 1]![1] = i; });
  const secs = Array.from({ length: Math.floor(durMs / 1000) + 1 }, (_, i) => i);
  return (
    <svg className="plot" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Высота голоса и громкость по времени" data-testid="plot">
      {segs.map(([a, b]) => <rect key={a} x={x(a * hopMs)} y={0} width={Math.max(1, x(b * hopMs) - x(a * hopMs))} height={plotH} className="vseg" />)}
      <path d={area} className="energy" />
      {f0Hz.map((v, i) => (v === null ? null : <circle key={i} cx={x(i * hopMs)} cy={fy(v)} r={1.6} className="f0" />))}
      {r.syllables.map((s) => <line key={s.peakMs} x1={x(s.peakMs)} x2={x(s.peakMs)} y1={plotH} y2={plotH - (s.prominent ? 14 : 7)} className="syl" />)}
      {voiced.length > 0 && <>
        <text x={2} y={12} className="axis">{Math.round(hi)} Гц</text>
        <text x={2} y={plotH - 4} className="axis">{Math.round(lo)} Гц</text>
      </>}
      {secs.map((s) => <text key={s} x={x(s * 1000)} y={H - 4} className="axis" textAnchor="middle">{s} с</text>)}
    </svg>
  );
}
