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
  const kernel = (dist: number) => { // table-interpolated kernel weight at |distance| in input samples (0 outside)
    const pos = (dist / half) * tableLen;
    const k = Math.floor(pos);
    if (k >= tableLen) return 0;
    return table[k]! + (table[k + 1]! - table[k]!) * (pos - k);
  };
  const generic = (j: number) => {
    const t = (j * fromRate) / toRate;
    const i0 = Math.max(0, Math.ceil(t - half));
    const i1 = Math.min(x.length - 1, Math.floor(t + half));
    let acc = 0, wsum = 0;
    for (let i = i0; i <= i1; i++) {
      const w = kernel(Math.abs(i - t));
      acc += x[i]! * w;
      wsum += w;
    }
    out[j] = wsum > 1e-9 ? acc / wsum : 0;
  };
  // Rational ratios (48000 -> 16000, 44100 -> 16000, ...) repeat after L outputs: weights are tabulated once
  // per phase and normalised. Outputs whose kernel would be cut by the buffer ends take the generic path.
  const g = gcd(Math.round(fromRate), Math.round(toRate));
  const L = Math.round(toRate) / g, M = Math.round(fromRate) / g;
  const poly = Number.isInteger(fromRate) && Number.isInteger(toRate) && L <= MAX_PHASES;
  if (!poly) {
    for (let j = 0; j < outLen; j++) generic(j);
    return out;
  }
  const width = Math.floor(2 * half) + 2; // taps per phase, upper bound
  const kLo = new Int32Array(L), kN = new Int32Array(L);
  const wt = new Float64Array(L * width);
  for (let p = 0; p < L; p++) {
    const frac = p / L; // t = base + frac
    const lo = Math.ceil(frac - half), hi = Math.floor(frac + half);
    kLo[p] = lo; kN[p] = hi - lo + 1;
    let wsum = 0;
    for (let k = lo; k <= hi; k++) { const w = kernel(Math.abs(k - frac)); wt[p * width + (k - lo)] = w; wsum += w; }
    if (wsum > 1e-9) for (let k = 0; k < kN[p]!; k++) wt[p * width + k] = wt[p * width + k]! / wsum;
  }
  for (let j = 0; j < outLen; j++) {
    const jm = j * M;
    const base = Math.floor(jm / L), p = jm - base * L;
    const first = base + kLo[p]!, n = kN[p]!;
    if (first < 0 || first + n > x.length) { generic(j); continue; }
    let acc = 0;
    const o = p * width;
    for (let k = 0; k < n; k++) acc += x[first + k]! * wt[o + k]!;
    out[j] = acc;
  }
  return out;
}

const MAX_PHASES = 2000;
const gcd = (a: number, b: number): number => (b === 0 ? a : gcd(b, a % b));
