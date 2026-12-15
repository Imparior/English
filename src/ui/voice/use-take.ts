// One voice take: record, analyse in the worker, keep the blob until the learner moves on, then save it to IndexedDB with the task fields.
import { useCallback, useEffect, useRef, useState } from 'react';
import { type AnalysisResult, type Take, analyzeBlob, contourSemitones, summarizeAnalysis } from '../../voice';
import { type AnalysisSummary, type RecordingExtra, requestPersistence, saveRecording } from '../../storage';
import type { PitchSeries } from '../components';
import { useRecorder } from './use-recorder';

export interface PrevTake { id: string; blob: Blob }

export function useVoiceTake(o: { maxMs?: number; /** Own earlier take of the same phrase (F): the only thing a take can be compared with. */ findPrev?: () => Promise<PrevTake | undefined> }) {
  const [take, setTake] = useState<Take | null>(null);
  const [url, setUrl] = useState('');
  const [analysis, setAnalysis] = useState<AnalysisResult | null>(null);
  const [summary, setSummary] = useState<AnalysisSummary | null>(null);
  const [prev, setPrev] = useState<{ id: string; series: PitchSeries } | null>(null);
  const [busy, setBusy] = useState(false);
  const [analysisError, setAnalysisError] = useState('');
  const savedId = useRef<string | null>(null);
  const gen = useRef(0);
  const findPrev = useRef(o.findPrev);
  findPrev.current = o.findPrev;

  useEffect(() => {
    if (!take) { setUrl(''); return; }
    const u = URL.createObjectURL(take.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [take]);

  const onTake = useCallback(async (t: Take) => {
    const g = ++gen.current;
    savedId.current = null;
    setTake(t); setAnalysis(null); setSummary(null); setPrev(null); setAnalysisError(''); setBusy(true);
    try {
      const p = await findPrev.current?.();
      const ref = p ? await analyzeBlob(p.blob).catch(() => undefined) : undefined;
      const r = await analyzeBlob(t.blob, ref);
      if (g !== gen.current) return;
      setAnalysis(r);
      setSummary(summarizeAnalysis(r, Date.now(), p && ref ? { recordingId: p.id } : undefined));
      if (p && ref) setPrev({ id: p.id, series: contourSemitones(ref) });
    } catch (e) {
      if (g === gen.current) setAnalysisError(e instanceof Error ? e.message : String(e));
    } finally {
      if (g === gen.current) setBusy(false);
    }
  }, []);

  const rec = useRecorder({ ...(o.maxMs ? { maxMs: o.maxMs } : {}), onTake: (t) => void onTake(t) });

  const discard = useCallback(() => { gen.current++; savedId.current = null; setTake(null); setAnalysis(null); setSummary(null); setPrev(null); setBusy(false); setAnalysisError(''); rec.reset(); }, [rec]);

  /** Save the take to IndexedDB (once per take). Returns the recording id. */
  const persist = useCallback(async (extra: RecordingExtra): Promise<string | undefined> => {
    if (!take) return undefined;
    if (savedId.current) return savedId.current;
    const id = crypto.randomUUID();
    void requestPersistence();
    await saveRecording({ id, ts: Date.now(), durationMs: take.durationMs, mime: take.mime, size: take.blob.size, label: '', blob: take.blob, ...extra, ...(summary ? { analysis: summary } : {}) });
    savedId.current = id;
    return id;
  }, [take, summary]);

  return {
    rec, take, url, analysis, summary, busy, analysisError, discard, persist,
    you: analysis ? (contourSemitones(analysis) as PitchSeries) : null, prev,
  };
}
