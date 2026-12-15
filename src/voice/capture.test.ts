import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Recorder, type Take } from './capture';

// Fake microphone + MediaRecorder: enough of the browser API to drive the Recorder.
class FakeTrack { live = true; onended: (() => void) | null = null; stop() { this.live = false; } end() { this.live = false; this.onended?.(); } }
class FakeStream { tracks = [new FakeTrack()]; getTracks() { return this.tracks; } }
class FakeRecorder {
  static instances: FakeRecorder[] = [];
  static isTypeSupported() { return true; }
  state: 'inactive' | 'recording' | 'paused' = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((e: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  onerror: (() => void) | null = null;
  stopCalls = 0;
  constructor(public stream: FakeStream) { FakeRecorder.instances.push(this); }
  start() { this.state = 'recording'; }
  pause() { this.state = 'paused'; }
  resume() { this.state = 'recording'; }
  stop() {
    this.stopCalls++;
    if (this.state === 'inactive') throw new DOMException('The MediaRecorder is already inactive', 'InvalidStateError');
    this.state = 'inactive';
    queueMicrophone(() => { this.ondataavailable?.({ data: new Blob(['abc'], { type: 'audio/webm' }) }); this.onstop?.(); });
  }
  /** The browser stops it by itself, with the stop event. */
  die() { this.state = 'inactive'; this.ondataavailable?.({ data: new Blob(['xy'], { type: 'audio/webm' }) }); this.onstop?.(); }
}
const queueMicrophone = (f: () => void) => { void Promise.resolve().then(f); };

let streams: FakeStream[];
let gum: ReturnType<typeof vi.fn>;
beforeEach(() => {
  streams = []; FakeRecorder.instances = [];
  gum = vi.fn(() => new Promise<FakeStream>((res) => { const s = new FakeStream(); streams.push(s); setTimeout(() => res(s), 0); }));
  vi.stubGlobal('navigator', { mediaDevices: { getUserMedia: gum } });
  vi.stubGlobal('MediaRecorder', class extends FakeRecorder {});
});
afterEach(() => { vi.unstubAllGlobals(); });
const live = () => streams.flatMap((s) => s.tracks).filter((t) => t.live).length;

describe('Recorder.start is idempotent (M2)', () => {
  it('two starts in a row open ONE microphone stream', async () => {
    const r = new Recorder();
    const a = r.start();
    const b = r.start();
    expect(b).toBe(a);
    await Promise.all([a, b]);
    expect(gum).toHaveBeenCalledTimes(1);
    expect(streams).toHaveLength(1);
    expect(FakeRecorder.instances).toHaveLength(1);
    await r.start(); // already recording: nothing happens
    expect(gum).toHaveBeenCalledTimes(1);
    const take = await r.stop();
    expect(take.mime).toBe('audio/webm');
    expect(live()).toBe(0); // no track is left live: no mic indicator
  });

  it('release() while the microphone request is pending stops the stream when it arrives and starts no recorder', async () => {
    const r = new Recorder();
    const p = r.start();
    r.release();
    await p;
    expect(r.state).toBe('idle');
    expect(FakeRecorder.instances).toHaveLength(0);
    expect(live()).toBe(0);
  });

  it('a new start after release works (React strict mode mounts twice)', async () => {
    const r = new Recorder();
    r.release();
    await r.start();
    expect(r.state).toBe('recording');
    await r.stop();
  });

  it('release() of a live recording stops it at once and frees the state for a new start', async () => {
    const r = new Recorder();
    await r.start();
    r.release();
    expect(r.state).toBe('idle');
    expect(live()).toBe(0);
    await r.start();
    expect(r.state).toBe('recording');
    expect(gum).toHaveBeenCalledTimes(2);
    await r.stop();
    expect(live()).toBe(0);
  });
});

describe('Recorder stops safely (M12)', () => {
  it('stop() after the recorder already stopped by itself resolves with what was captured and does not throw', async () => {
    const r = new Recorder();
    await r.start();
    FakeRecorder.instances[0]!.state = 'inactive'; // stopped by the browser, the stop event has not reached us yet
    const take = await r.stop();
    expect(take.durationMs).toBeGreaterThanOrEqual(0);
    expect(r.state).toBe('idle');
    expect(live()).toBe(0);
  });

  it('stop() twice returns the same take', async () => {
    const r = new Recorder();
    await r.start();
    const [a, b] = await Promise.all([r.stop(), r.stop()]);
    expect(a).toBe(b);
    expect(FakeRecorder.instances[0]!.stopCalls).toBe(1);
  });

  it('a track that ends (headset unplugged) finishes the recording with what was captured and tells the UI', async () => {
    const r = new Recorder();
    const seen: { take: Take; reason: string }[] = [];
    r.onUnexpectedEnd = (take, reason) => seen.push({ take, reason });
    await r.start();
    streams[0]!.tracks[0]!.end();
    await new Promise((res) => setTimeout(res, 0));
    expect(r.state).toBe('idle');
    expect(seen).toHaveLength(1);
    expect(seen[0]!.reason).toBe('track-ended');
    expect(seen[0]!.take.blob.size).toBe(3);
    expect(live()).toBe(0);
    await expect(r.stop()).resolves.toBe(seen[0]!.take); // a late stop() gets the same take
  });

  it('a recorder error finishes the recording the same way', async () => {
    const r = new Recorder();
    const seen: string[] = [];
    r.onUnexpectedEnd = (_t, reason) => seen.push(reason);
    await r.start();
    const fake = FakeRecorder.instances[0]!;
    fake.state = 'inactive'; // an errored MediaRecorder is already inactive: stop() would throw
    fake.onerror?.();
    await new Promise((res) => setTimeout(res, 0));
    expect(r.state).toBe('idle');
    expect(seen).toEqual(['recorder-error']);
    expect(live()).toBe(0);
  });

  it('a normal stop() does not count as an unexpected end', async () => {
    const r = new Recorder();
    const cb = vi.fn();
    r.onUnexpectedEnd = cb;
    await r.start();
    await r.stop();
    expect(cb).not.toHaveBeenCalled();
  });

  it('pause time is not part of the duration', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    try {
      const r = new Recorder();
      await r.start();
      vi.advanceTimersByTime(1000);
      r.pause();
      vi.advanceTimersByTime(5000);
      r.resume();
      vi.advanceTimersByTime(500);
      const t = await r.stop();
      expect(t.durationMs).toBe(1500);
    } finally { vi.useRealTimers(); }
  });
});
