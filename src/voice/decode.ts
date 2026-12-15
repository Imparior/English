// Blob (any format the browser can play) -> mono Float32Array at the decoder's sample rate.
import { downmix } from 'voice-analyzer';

export interface Pcm { samples: Float32Array; sampleRate: number }

export async function decodeBlob(blob: Blob): Promise<Pcm> {
  const data = await blob.arrayBuffer();
  // A real AudioContext (as the spec'd decode path); OfflineAudioContext as fallback where it cannot be created.
  let ctx: BaseAudioContext;
  try { ctx = new AudioContext(); } catch { ctx = new OfflineAudioContext(1, 1, 48000); }
  try {
    const buf = await ctx.decodeAudioData(data);
    const channels = Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c));
    return { samples: channels.length === 1 ? channels[0]!.slice() : downmix(channels), sampleRate: buf.sampleRate };
  } finally {
    if (ctx instanceof AudioContext) void ctx.close();
  }
}
