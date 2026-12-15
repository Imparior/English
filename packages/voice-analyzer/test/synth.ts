// Deterministic synthetic test signals.

/** Mulberry32 PRNG. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Gaussian white noise with the given RMS. */
export function noise(n: number, rms: number, seed = 1): Float32Array {
  const r = rng(seed);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const u = Math.max(1e-12, r()), v = r();
    out[i] = rms * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  }
  return out;
}

export const silence = (sec: number, sr: number) => new Float32Array(Math.round(sec * sr));

/**
 * Harmonic "voice": F0 track f0(t) (Hz, t in s from segment start), 1/k harmonic amplitudes up to 4 kHz,
 * peak amplitude `amp`, optional amplitude envelope env(t) in 0..1, 10 ms raised-cosine fades.
 */
export function voice(sec: number, sr: number, f0: (t: number) => number, amp = 0.3, env: (t: number) => number = () => 1, harmonics = 8): Float32Array {
  const n = Math.round(sec * sr);
  const out = new Float32Array(n);
  let phase = 0;
  const fade = Math.round(0.01 * sr);
  let norm = 0;
  for (let k = 1; k <= harmonics; k++) norm += 1 / k;
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const f = f0(t);
    phase += (2 * Math.PI * f) / sr;
    let s = 0;
    for (let k = 1; k <= harmonics && k * f < Math.min(4000, sr / 2); k++) s += Math.sin(k * phase) / k;
    let g = env(t);
    if (i < fade) g *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
    if (n - 1 - i < fade) g *= 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / fade);
    out[i] = (amp * g * s) / norm;
  }
  return out;
}

export function tone(sec: number, sr: number, hz: number, amp = 0.5): Float32Array {
  const n = Math.round(sec * sr);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * Math.sin((2 * Math.PI * hz * i) / sr);
  return out;
}

export function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((s, p) => s + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

export function add(a: Float32Array, b: Float32Array): Float32Array {
  const out = a.slice();
  for (let i = 0; i < Math.min(a.length, b.length); i++) out[i] = out[i]! + b[i]!;
  return out;
}

/** Syllable-like envelope: raised cosine bumps at `rate` per second (0 at the dips), depth 0..1. */
export const syllableEnv = (rate: number, depth = 1) => (t: number) => 1 - depth * (0.5 + 0.5 * Math.cos(2 * Math.PI * rate * t));

/** Mains hum: fundamental plus 2nd and 3rd harmonic (-6 and -12 dB), scaled to `dbfs` RMS. */
export function hum(sec: number, sr: number, hz: number, dbfs: number): Float32Array {
  const n = Math.round(sec * sr);
  const out = new Float32Array(n);
  const rms = Math.sqrt(0.5 * (1 + 0.25 + 0.0625));
  const amp = 10 ** (dbfs / 20) / rms;
  for (let i = 0; i < n; i++) {
    const p = (2 * Math.PI * hz * i) / sr;
    out[i] = amp * (Math.sin(p) + 0.5 * Math.sin(2 * p + 0.7) + 0.25 * Math.sin(3 * p + 1.9));
  }
  return out;
}

export const dc = (n: number, level: number) => new Float32Array(n).fill(level);

/** Pad `x` with zeros to `n` samples, starting at `at` seconds. */
export function place(x: Float32Array, at: number, total: number, sr: number): Float32Array {
  const out = new Float32Array(Math.round(total * sr));
  out.set(x, Math.round(at * sr));
  return out;
}

/** Peak-normalise to `peak` (linear). */
export function scaleTo(x: Float32Array, peak: number): Float32Array {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]!));
  return p > 0 ? x.map((v) => (v * peak) / p) : x;
}

/**
 * Formant-like vowel: glottal pulse train (low-passed, so about -12 dB/octave) through a cascade of 2nd-order
 * resonators at `formants` (Hz, bandwidth Hz). `breath` adds aspiration noise (relative RMS) for a breathy voice.
 * NOT recorded speech: no coarticulation, no jitter or shimmer, no spectral tilt change with effort.
 */
export function vowel(sec: number, sr: number, f0: (t: number) => number, formants: [number, number][], amp = 0.3, env: (t: number) => number = () => 1, breath = 0, seed = 11): Float32Array {
  const n = Math.round(sec * sr);
  const src = new Float32Array(n);
  const r = rng(seed);
  let phase = 0, lp = 0;
  for (let i = 0; i < n; i++) {
    phase += f0(i / sr) / sr;
    let pulse = 0;
    if (phase >= 1) { phase -= 1; pulse = 1; }
    lp += 0.2 * (pulse * 5 - lp); // one-pole smoothing of the pulse
    src[i] = lp + breath * (r() - 0.5) * 2;
  }
  let sig: Float32Array = src;
  for (const [fc, bw] of formants) {
    const rr = Math.exp((-Math.PI * bw) / sr), th = (2 * Math.PI * fc) / sr;
    const a1 = -2 * rr * Math.cos(th), a2 = rr * rr, g = 1 - rr;
    const o = new Float32Array(n);
    let y1 = 0, y2 = 0;
    for (let i = 0; i < n; i++) { const y = g * sig[i]! - a1 * y1 - a2 * y2; o[i] = y; y2 = y1; y1 = y; }
    sig = o;
  }
  const fade = Math.round(0.015 * sr);
  const out = new Float32Array(n);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(sig[i]!));
  for (let i = 0; i < n; i++) {
    let g = env(i / sr);
    if (i < fade) g *= 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
    if (n - 1 - i < fade) g *= 0.5 - 0.5 * Math.cos((Math.PI * (n - 1 - i)) / fade);
    out[i] = (amp * g * sig[i]!) / (peak || 1);
  }
  return out;
}

/** Fricative-like noise burst: first-difference (high-passed) white noise with a raised-cosine envelope. */
export function fricative(sec: number, sr: number, amp = 0.05, seed = 5): Float32Array {
  const n = Math.round(sec * sr);
  const w = noise(n + 1, 1, seed);
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) out[i] = amp * 0.5 * (w[i + 1]! - w[i]!) * (0.5 - 0.5 * Math.cos((2 * Math.PI * (i + 0.5)) / n));
  return out;
}

export const VOWELS: Record<string, [number, number][]> = {
  a: [[730, 90], [1090, 110], [2440, 160]],
  i: [[270, 60], [2290, 200], [3010, 250]],
  u: [[300, 70], [870, 100], [2240, 200]],
  e: [[530, 80], [1840, 150], [2480, 200]],
};

/**
 * "Utterance" of consonant-vowel syllables: fricative burst (70 ms), vowel (160 ms) with its own F0 glide, 40 ms gap.
 * Returns the signal and the syllable count.
 */
export function cvSpeech(syllables: number, sr: number, baseHz = 140, breath = 0, amp = 0.3): { x: Float32Array; syllables: number } {
  const keys = Object.keys(VOWELS);
  const parts: Float32Array[] = [];
  for (let k = 0; k < syllables; k++) {
    parts.push(fricative(0.07, sr, amp * 0.25, 20 + k));
    const hz = baseHz * (1 + 0.15 * Math.sin(k * 1.3));
    parts.push(vowel(0.16, sr, (t) => hz * (1 - 0.1 * t), VOWELS[keys[k % keys.length]!]!, amp, (t) => 0.6 + 0.4 * Math.sin(Math.PI * Math.min(1, t / 0.16)), breath, 30 + k));
    parts.push(silence(0.04, sr));
  }
  return { x: concat(...parts), syllables };
}
