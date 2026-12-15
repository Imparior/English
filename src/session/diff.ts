// Diff of what the learner typed against the closest accepted variant, shown on HIS words (original case and punctuation).
import { normalize } from '../engine';

export type DiffSegKind = 'same' | 'del' | 'ins';
export interface DiffSegment { kind: DiffSegKind; text: string }

const toks = (s: string) => s.trim().split(/\s+/).filter(Boolean).map((raw) => ({ raw, key: normalize(raw) })).filter((t) => t.key !== '');

/** LCS diff by normalized word. `del` = the learner's word that is wrong or extra, `ins` = the word from the variant that was needed. */
export function diffSegments(input: string, expected: string): DiffSegment[] {
  const a = toks(input);
  const b = toks(expected);
  const dp: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) {
    dp[i]![j] = a[i]!.key === b[j]!.key ? dp[i + 1]![j + 1]! + 1 : Math.max(dp[i + 1]![j]!, dp[i]![j + 1]!);
  }
  const out: DiffSegment[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    if (i < a.length && j < b.length && a[i]!.key === b[j]!.key) { out.push({ kind: 'same', text: a[i]!.raw }); i++; j++; }
    else if (i < a.length && (j >= b.length || dp[i + 1]![j]! >= dp[i]![j + 1]!)) { out.push({ kind: 'del', text: a[i]!.raw }); i++; }
    else { out.push({ kind: 'ins', text: b[j]!.raw }); j++; }
  }
  return out;
}
