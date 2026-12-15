// Runs the pure-DSP analyzer off the main thread.
import { analyze, type AnalysisResult } from 'voice-analyzer';

export interface AnalyzeRequest { id: number; samples: Float32Array; sampleRate: number; reference?: AnalysisResult }
export type AnalyzeResponse = { id: number; result: AnalysisResult } | { id: number; error: string };

self.onmessage = (e: MessageEvent<AnalyzeRequest>) => {
  const { id, samples, sampleRate, reference } = e.data;
  let msg: AnalyzeResponse;
  try { msg = { id, result: analyze(samples, sampleRate, { reference }) }; }
  catch (err) { msg = { id, error: err instanceof Error ? err.message : String(err) }; }
  (self as unknown as Worker).postMessage(msg);
};
