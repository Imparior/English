// Analyzer glue for the UI: decode a recording on the main thread, analyse it in a Web Worker.
import type { AnalysisResult } from 'voice-analyzer';
import type { AnalyzeRequest, AnalyzeResponse } from './analyzer.worker';
import { decodeBlob } from './decode';

export type { AnalysisResult, Comparison, Measure, NotMeasured, NotMeasuredCode, QualityFlag, Syllable, Unit } from 'voice-analyzer';

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, { resolve: (r: AnalysisResult) => void; reject: (e: Error) => void }>();

function getWorker(): Worker {
  if (worker) return worker;
  const w = new Worker(new URL('./analyzer.worker.ts', import.meta.url), { type: 'module' });
  w.onmessage = (e: MessageEvent<AnalyzeResponse>) => {
    const p = pending.get(e.data.id);
    if (!p) return;
    pending.delete(e.data.id);
    if ('result' in e.data) p.resolve(e.data.result); else p.reject(new Error(e.data.error));
  };
  w.onerror = (e) => {
    for (const p of pending.values()) p.reject(new Error(e.message || 'analyzer worker failed'));
    pending.clear();
    w.terminate();
    worker = null;
  };
  worker = w;
  return w;
}

/** Analyse PCM in the worker. The samples buffer is transferred (the caller's array becomes empty). */
export function analyzePcm(samples: Float32Array, sampleRate: number, reference?: AnalysisResult): Promise<AnalysisResult> {
  const id = nextId++;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    const req: AnalyzeRequest = { id, samples, sampleRate, reference };
    getWorker().postMessage(req, [samples.buffer]);
  });
}

/** Decode a recorded blob and analyse it. */
export async function analyzeBlob(blob: Blob, reference?: AnalysisResult): Promise<AnalysisResult> {
  const { samples, sampleRate } = await decodeBlob(blob);
  return analyzePcm(samples, sampleRate, reference);
}
