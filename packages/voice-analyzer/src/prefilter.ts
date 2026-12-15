// Pre-filter run in place on the 16 kHz analysis signal before framing: DC removal and a 4th-order Butterworth high-pass.
// Removes DC offset and most of 50/60 Hz mains hum (about -6.5 dB at 60 Hz, -12 dB at 50 Hz). It does NOT remove
// 100/120 Hz hum or its harmonics (those are inside the voice range): stationary.ts rejects them by their flat envelope.

export const HIGH_PASS_HZ = 70;

/** Subtract the mean, then high-pass at `fc` Hz (causal, so timings shift by a few ms at most). In place; returns `x`. */
export function removeDcAndRumble(x: Float32Array, sr: number, fc = HIGH_PASS_HZ): Float32Array {
  if (x.length === 0) return x;
  let sum = 0;
  for (let i = 0; i < x.length; i++) sum += x[i]!;
  const dc = sum / x.length;
  for (let i = 0; i < x.length; i++) x[i] = x[i]! - dc;
  // Two cascaded RBJ high-pass biquads with the Q values of a 4th-order Butterworth.
  for (const q of [0.5411961, 1.3065630]) {
    const w = (2 * Math.PI * fc) / sr, cw = Math.cos(w), alpha = Math.sin(w) / (2 * q);
    const a0 = 1 + alpha;
    const b0 = (1 + cw) / 2 / a0, b1 = -(1 + cw) / a0, b2 = b0;
    const a1 = (-2 * cw) / a0, a2 = (1 - alpha) / a0;
    let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
    for (let i = 0; i < x.length; i++) {
      const xi = x[i]!;
      const yi = b0 * xi + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
      x2 = x1; x1 = xi; y2 = y1; y1 = yi;
      x[i] = yi;
    }
  }
  return x;
}
