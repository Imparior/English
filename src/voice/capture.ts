import { pickMime } from './mime';

export type RecState = 'idle' | 'recording' | 'paused';
export interface Take { blob: Blob; mime: string; durationMs: number }

/** Raw speech capture: processing off so the analyzer sees the real signal. */
export class Recorder {
  private rec?: MediaRecorder;
  private stream?: MediaStream;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private pausedAt = 0;
  private pausedTotal = 0;
  state: RecState = 'idle';
  /** The live microphone stream (for a level meter); undefined when not recording. */
  get media(): MediaStream | undefined { return this.state === 'idle' ? undefined : this.stream; }

  async start(): Promise<void> {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
    });
    const mime = pickMime((m) => MediaRecorder.isTypeSupported(m));
    this.rec = new MediaRecorder(this.stream, mime ? { mimeType: mime } : undefined);
    this.chunks = [];
    this.pausedTotal = 0;
    this.rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.rec.start();
    this.startedAt = performance.now();
    this.state = 'recording';
  }
  pause(): void {
    if (this.state !== 'recording') return;
    this.rec?.pause(); this.pausedAt = performance.now(); this.state = 'paused';
  }
  resume(): void {
    if (this.state !== 'paused') return;
    this.rec?.resume(); this.pausedTotal += performance.now() - this.pausedAt; this.state = 'recording';
  }
  stop(): Promise<Take> {
    const rec = this.rec;
    if (!rec || this.state === 'idle') return Promise.reject(new Error('not recording'));
    if (this.state === 'paused') this.pausedTotal += performance.now() - this.pausedAt;
    const durationMs = Math.round(performance.now() - this.startedAt - this.pausedTotal);
    return new Promise((resolve) => {
      rec.onstop = () => {
        this.stream?.getTracks().forEach((t) => t.stop());
        this.state = 'idle';
        const mime = rec.mimeType || this.chunks[0]?.type || 'audio/webm';
        resolve({ blob: new Blob(this.chunks, { type: mime }), mime, durationMs });
      };
      rec.stop();
    });
  }
}
