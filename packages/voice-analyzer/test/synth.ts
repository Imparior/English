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
