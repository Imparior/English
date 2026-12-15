// Downmix and band-limited resampling (windowed-sinc, Blackman window, anti-aliasing on downsampling).

/** Average planar channels into one. Channels of unequal length are truncated to the shortest. */
export function downmix(channels: ArrayLike<number>[]): Float32Array {
  if (channels.length === 0) return new Float32Array(0);
  const n = Math.min(...channels.map((c) => c.length));
  const out = new Float32Array(n);
  const k = 1 / channels.length;
  for (const c of channels) for (let i = 0; i < n; i++) out[i] = out[i]! + c[i]! * k;
  return out;
}

/** Average an interleaved buffer (L R L R ...) into one channel. */
export function downmixInterleaved(data: ArrayLike<number>, channelCount: number): Float32Array {
  if (channelCount < 1) throw new RangeError('channelCount must be >= 1');
  const n = Math.floor(data.length / channelCount);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let c = 0; c < channelCount; c++) s += data[i * channelCount + c]!;
    out[i] = s / channelCount;
  }
  return out;
}

const ZEROS = 16; // zero crossings of the sinc on each side (at the cutoff rate)
const TABLE_STEPS = 512; // table resolution per zero crossing

/**
 * Resample `x` from `fromRate` to `toRate`.
 * Kernel: sinc with cutoff 0.97 * min(fromNyquist, toNyquist), Blackman window over +-16 zero crossings,
 * normalised per output sample (exact DC gain, sane edges). Output length = round(n * toRate / fromRate).
 */
export function resample(x: Float32Array, fromRate: number, toRate: number): Float32Array {
  if (!(fromRate > 0) || !(toRate > 0)) throw new RangeError('sample rates must be > 0');
  if (fromRate === toRate) return x.slice();
  const ratio = toRate / fromRate;
  const outLen = Math.round(x.length * ratio);
  const out = new Float32Array(outLen);
  if (x.length === 0) return out;
  // Cutoff in cycles per input sample.
  const fc = 0.5 * Math.min(1, ratio) * 0.97;
  const half = ZEROS / (2 * fc); // kernel half-length in input samples
  const tableLen = ZEROS * TABLE_STEPS;
  const table = new Float64Array(tableLen + 2);
  for (let k = 0; k <= tableLen + 1; k++) {
    const u = Math.min(1, k / tableLen); // 0..1 across the half-kernel
    const z = ZEROS * u;
    const sinc = z === 0 ? 1 : Math.sin(Math.PI * z) / (Math.PI * z);
    const w = 0.42 + 0.5 * Math.cos(Math.PI * u) + 0.08 * Math.cos(2 * Math.PI * u);
    table[k] = k > tableLen ? 0 : sinc * w;
  }
  const step = 1 / ratio;
  for (let j = 0; j < outLen; j++) {
    const t = j * step;
    const i0 = Math.max(0, Math.ceil(t - half));
    const i1 = Math.min(x.length - 1, Math.floor(t + half));
    let acc = 0, wsum = 0;
    for (let i = i0; i <= i1; i++) {
      const pos = (Math.abs(i - t) / half) * tableLen;
      const k = Math.floor(pos);
      if (k >= tableLen) continue;
      const fr = pos - k;
      const w = table[k]! + (table[k + 1]! - table[k]!) * fr;
      acc += x[i]! * w;
      wsum += w;
    }
    out[j] = wsum > 1e-9 ? acc / wsum : 0;
  }
  return out;
}
