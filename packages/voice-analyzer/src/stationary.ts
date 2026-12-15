// Stationary-signal detector. Speech has an energy envelope that moves (syllables, pauses, phrases); mains hum,
// fans, a held tone and a flat room do not. Periodicity alone is therefore not evidence of speech: a frame inside a
// long, flat stretch of the envelope is excluded from the speech decision (audit M11).
import { percentile } from './util';

const BLOCK_FRAMES = 50; // 0.5 s at a 10 ms hop
const FLAT_RANGE_DB = 4; // p90 - p10 of the frame energies inside one block
const SAME_LEVEL_DB = 3; // neighbouring flat blocks belong to one stretch only if their medians are this close
export const MIN_STATIONARY_BLOCKS = 6; // 3 s: shorter flat stretches (a held vowel, a 2 s test tone) are left alone
export const LOUD_STATIONARY_DB = -70; // flat stretches quieter than this are silence, not "a signal"

export interface Stationary {
  /** 1 = frame lies in a flat stretch of at least 3 s. */
  mask: Uint8Array;
  /** Frames in flat stretches whose level is above LOUD_STATIONARY_DB. */
  loudFrames: number;
}

export function findStationary(energy: Float64Array): Stationary {
  const nf = energy.length;
  const mask = new Uint8Array(nf);
  const nb = Math.floor(nf / BLOCK_FRAMES);
  const flat = new Uint8Array(nb);
  const level = new Float64Array(nb);
  for (let b = 0; b < nb; b++) {
    const blk = energy.subarray(b * BLOCK_FRAMES, (b + 1) * BLOCK_FRAMES);
    level[b] = percentile(blk, 50);
    flat[b] = percentile(blk, 90) - percentile(blk, 10) < FLAT_RANGE_DB ? 1 : 0;
  }
  let loudFrames = 0;
  let b = 0;
  while (b < nb) {
    if (!flat[b]) { b++; continue; }
    let e = b;
    while (e + 1 < nb && flat[e + 1] && Math.abs(level[e + 1]! - level[e]!) <= SAME_LEVEL_DB) e++;
    if (e - b + 1 >= MIN_STATIONARY_BLOCKS) {
      const end = e === nb - 1 ? nf : (e + 1) * BLOCK_FRAMES; // the partial block at the end joins the last stretch
      for (let k = b * BLOCK_FRAMES; k < end; k++) mask[k] = 1;
      if (percentile(level.subarray(b, e + 1), 50) > LOUD_STATIONARY_DB) loudFrames += end - b * BLOCK_FRAMES;
    }
    b = e + 1;
  }
  return { mask, loudFrames };
}
