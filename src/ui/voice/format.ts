// Russian words for voice measurements. Values always carry units; a value that was not measured says why. No scores.
import type { AnalysisSummary } from '../../storage';

export const fmtNum = (v: number, d = 1) => v.toLocaleString('ru-RU', { maximumFractionDigits: d, minimumFractionDigits: 0 });
export const mmss = (ms: number) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
export const secs = (ms: number) => fmtNum(ms / 1000, 1);
export const kb = (bytes: number) => (bytes >= 1_000_000 ? `${fmtNum(bytes / 1_000_000, 1)} МБ` : `${Math.max(1, Math.round(bytes / 1000))} КБ`);

export const REASON_RU: Record<string, string> = {
  empty: 'запись пустая', 'too-short': 'запись слишком короткая', 'no-speech': 'речь не найдена', 'stationary-signal': 'ровный гул без речи', 'continuous-voicing': 'звук без пауз, это не речь', 'no-syllables': 'слоги не найдены', 'no-silence': 'нет тишины, чтобы измерить шум',
  'too-few-voiced': 'слишком мало звонкой речи', 'too-few-syllables': 'меньше трёх слогов', 'no-pauses': 'пауз нет', 'no-reference': 'нет эталона',
  'reference-unusable': 'в эталоне не найдена речь', 'digital-silence': 'фон — полная цифровая тишина', 'flat-contour': 'мелодия почти ровная, сравнивать форму нечего',
};
export const FIELD_RU: Record<string, string> = {
  'quality.rms': 'Громкость', 'quality.peak': 'Пик', 'quality.clipping': 'Перегруз', 'quality.noiseFloor': 'Уровень шума', 'quality.speechLevel': 'Уровень речи', 'quality.snr': 'Сигнал/шум',
  'speech.latency': 'Время до первого слова', 'speech.span': 'Длина речи', 'speech.phonation': 'Время звучания', 'speech.pauseCount': 'Паузы', 'speech.longestPause': 'Самая длинная пауза',
  'speech.meanPause': 'Средняя пауза', 'speech.totalPause': 'Паузы всего', 'rate.syllableCount': 'Слоги', 'rate.speechRate': 'Темп', 'rate.articulationRate': 'Темп без пауз',
  'pitch.voiced': 'Звонкая речь', 'pitch.median': 'Высота голоса', 'pitch.p5': 'Нижняя граница тона', 'pitch.p95': 'Верхняя граница тона', 'pitch.range': 'Диапазон тона',
  'pitch.final': 'Конец фразы', 'syllables.prominence': 'Ударные слоги', comparison: 'Сравнение', 'comparison.pitchDistance': 'Расхождение мелодии', 'comparison.pitchCorrelation': 'Сходство мелодии',
  'comparison.energyCorrelation': 'Сходство громкости',
};
export const FLAG_RU: Record<string, string> = {
  clipping: 'Перегруз: часть сигнала обрезана. Отодвинь микрофон или говори тише.', 'too-quiet': 'Очень тихо: поднеси микрофон ближе.',
  noisy: 'Много шума: речь меньше чем на 15 дБ громче фона.', 'no-speech': 'Речь не найдена.', 'too-short': 'Запись короче полсекунды.', 'non-finite-samples': 'В записи были битые отсчёты, они заменены нулями.',
};
export const DIR_RU = { rise: 'подъём', fall: 'понижение', level: 'ровно' } as const;

export interface Measurement { value: string; unit?: string; label: string; muted?: boolean }

const m = (v: number | null, d: number, unit: string, label: string): Measurement => (v === null ? { value: '—', label: `${label} · не измерено`, muted: true } : { value: fmtNum(v, d), ...(unit ? { unit } : {}), label });

/** Values for the MeasureGrid of one take. `mode` picks and orders them as in the mockup (F pace/pauses/range/end, G latency/length/pauses/pace, H length/pace/pauses/latency). */
export function measurementsOf(a: AnalysisSummary, mode: 'F' | 'G' | 'H', durationMs: number): Measurement[] {
  const pauses: Measurement = a.pauseCount === null ? { value: '—', label: 'паузы · не измерено', muted: true } : { value: String(a.pauseCount), label: a.pauseCount ? `паузы от 0,2 с · всего ${secs(a.totalPauseMs ?? 0)} с` : 'паузы от 0,2 с' };
  const rate = m(a.speechRate, 1, 'сл/с', 'темп речи');
  const latency = a.latencyMs === null ? { value: '—', label: 'до первого слова · не измерено', muted: true } : { value: secs(a.latencyMs), unit: 'с', label: 'до первого слова' };
  const range = m(a.pitchRangeSt, 1, 'пт', 'диапазон тона');
  const end: Measurement = a.finalDirection === null ? { value: '—', label: 'конец фразы · не измерено', muted: true } : { value: DIR_RU[a.finalDirection], label: 'конец фразы' };
  const len: Measurement = { value: mmss(a.speechSpanMs ?? durationMs), label: a.speechSpanMs !== null ? 'длина речи' : 'длина записи' };
  const out = mode === 'F' ? [rate, pauses, range, end] : mode === 'G' ? [latency, len, pauses, rate] : [len, rate, pauses, latency];
  const c = a.comparison;
  if (c && mode === 'F') {
    out.push({ value: fmtNum(c.durationRatio, 2), unit: '×', label: 'длительность к прошлой записи' });
    out.push(c.pitchDistanceSt === null ? { value: '—', label: 'расхождение мелодии · не измерено', muted: true } : { value: fmtNum(c.pitchDistanceSt, 1), unit: 'пт', label: 'расхождение мелодии с прошлой' });
    out.push({ value: fmtNum(c.timingDeviationMs, 0), unit: 'мс', label: 'отклонение ритма от прошлой' });
    out.push(c.pitchCorrelation === null ? { value: '—', label: 'сходство мелодии · не измерено', muted: true } : { value: fmtNum(c.pitchCorrelation, 2), unit: 'r', label: 'сходство мелодии с прошлой' });
  }
  return out;
}

/** "Не измерено" rows: the analyzer's own entries (translated) plus what this app cannot measure at all yet. */
export function notMeasuredRows(a: AnalysisSummary | null, mode: 'F' | 'G' | 'H', hasOwnReference: boolean): { title: string; why: string }[] {
  const rows: { title: string; why: string }[] = [];
  const seen = new Set<string>();
  for (const n of a?.notMeasured ?? []) {
    if (n.code === 'no-reference' && (mode !== 'F' || hasOwnReference)) continue;
    if (n.field.startsWith('comparison') && n.code === 'no-reference') continue;
    const title = FIELD_RU[n.field] ?? n.field;
    if (seen.has(title)) continue;
    seen.add(title);
    rows.push({ title, why: REASON_RU[n.code] ?? n.code });
  }
  if (mode === 'F' && !hasOwnReference) rows.unshift({ title: 'Сравнение с эталоном', why: 'эталон — системный голос, его аудио нельзя измерить. Сравнение появится со второй записью этой фразы' });
  rows.push({ title: 'Звуки (произношение)', why: 'нужна модель фонем, её в приложении ещё нет' });
  return rows;
}
