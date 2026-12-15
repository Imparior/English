import { pickMime } from './mime';

export type RecState = 'idle' | 'recording' | 'paused';
export interface Take { blob: Blob; mime: string; durationMs: number }

/** Raw speech capture: processing off so the analyzer sees the real signal.
 * `start()` is idempotent (M2): while the microphone request is pending every caller gets the same promise, while recording it does nothing, so a second
 * call can never open a second stream. `release()` drops a start that is still in flight. A recorder that ends by itself (headset unplugged, permission
 * revoked, a phone call, an encoder error) hands over what it captured through `onUnexpectedEnd` (M12). */
export class Recorder {
  private rec?: MediaRecorder;
  private stream?: MediaStream;
  private chunks: Blob[] = [];
  private startedAt = 0;
  private pausedAt = 0;
  private pausedTotal = 0;
  private endAt: number | null = null;
  private starting: Promise<void> | null = null;
  private generation = 0;
  private done: Promise<Take> | null = null;
  private stopRequested = false;
  private endReason: 'track-ended' | 'recorder-error' = 'recorder-error';
  state: RecState = 'idle';
  /** Called with the take when the recording ended without `stop()` being asked for. */
  onUnexpectedEnd?: (take: Take, reason: 'track-ended' | 'recorder-error') => void;
  /** The live microphone stream (for a level meter); undefined when not recording. */
  get media(): MediaStream | undefined { return this.state === 'idle' ? undefined : this.stream; }

  start(): Promise<void> {
    if (this.state !== 'idle') return Promise.resolve();
    if (this.starting) return this.starting;
    const p = this.open().finally(() => { if (this.starting === p) this.starting = null; });
    this.starting = p;
    return p;
  }

  private async open(): Promise<void> {
    this.dropStream(); // a stream left over from an earlier take must never stay live behind the new one
    const gen = this.generation;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } });
    if (gen !== this.generation) { stream.getTracks().forEach((t) => t.stop()); return; } // released while the microphone request was pending
    this.stream = stream;
    const mime = pickMime((m) => MediaRecorder.isTypeSupported(m));
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined);
    this.rec = rec;
    this.chunks = [];
    this.pausedTotal = 0;
    this.endAt = null;
    this.stopRequested = false;
    this.endReason = 'recorder-error';
    rec.ondataavailable = (e) => { if (e.data.size) this.chunks.push(e.data); };
    this.done = new Promise<Take>((resolve) => {
      let settled = false;
      const settle = () => {
        if (settled) return;
        settled = true;
        this.beginEnd();
        const durationMs = Math.max(0, Math.round((this.endAt as number) - this.startedAt - this.pausedTotal));
        this.dropStream();
        this.state = 'idle';
        const type = rec.mimeType || this.chunks[0]?.type || 'audio/webm';
        const take: Take = { blob: new Blob(this.chunks, { type }), mime: type, durationMs };
        resolve(take);
        return take;
      };
      rec.onstop = () => { const take = settle(); if (take && !this.stopRequested) this.onUnexpectedEnd?.(take, this.endReason); };
      rec.onerror = () => { this.endReason = 'recorder-error'; this.halt(); };
      for (const t of stream.getTracks()) {
        t.onended = () => { if (this.rec === rec && this.state !== 'idle' && !this.stopRequested) { this.endReason = 'track-ended'; this.halt(); } };
      }
      // an encoder that died without a stop event: do not wait for it forever
      this.forceSettle = () => { const take = settle(); if (take && !this.stopRequested) this.onUnexpectedEnd?.(take, this.endReason); };
    });
    rec.start();
    this.startedAt = performance.now();
    this.state = 'recording';
  }
  private forceSettle?: () => void;

  /** Ask the recorder to stop; if it cannot (already inactive or throws), settle with what was captured. */
  private halt(): void {
    this.beginEnd();
    const rec = this.rec;
    if (!rec) return;
    try {
      if (rec.state !== 'inactive') rec.stop();
      else this.forceSettle?.();
    } catch {
      this.forceSettle?.();
    }
  }
  /** Stamp the end of the take (once) so the duration does not include the time the stop event needs. */
  private beginEnd(): void {
    if (this.endAt !== null) return;
    if (this.state === 'paused') this.pausedTotal += performance.now() - this.pausedAt;
    this.endAt = performance.now();
  }
  private dropStream(): void {
    this.stream?.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    this.stream = undefined;
  }

  pause(): void {
    if (this.state !== 'recording' || this.rec?.state !== 'recording') return;
    this.rec.pause(); this.pausedAt = performance.now(); this.state = 'paused';
  }
  resume(): void {
    if (this.state !== 'paused' || this.rec?.state !== 'paused') return;
    this.rec.resume(); this.pausedTotal += performance.now() - this.pausedAt; this.state = 'recording';
  }

  /** Stop and return the take. Safe after the recorder already stopped by itself: resolves with what was captured. Calling it twice returns the same take. */
  stop(): Promise<Take> {
    if (!this.rec || !this.done) return Promise.reject(new Error('not recording'));
    this.stopRequested = true;
    this.halt();
    return this.done;
  }

  /** Drop everything: a start that is still waiting for the microphone is cancelled (its stream is stopped when it arrives), a live recording is stopped and thrown away. */
  release(): void {
    this.generation++;
    this.starting = null;
    if (this.rec && this.state !== 'idle') {
      this.stopRequested = true;
      this.halt();
      this.forceSettle?.(); // the state must be idle right away, a new start() may follow
    } else {
      this.dropStream();
    }
  }
}
