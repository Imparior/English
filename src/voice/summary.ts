// Compact summary of an AnalysisResult for the Recording row and for the AI pack. Pure. No score is ever computed here.
import type { AnalysisResult } from 'voice-analyzer';
import type { AnalysisSummary } from '../storage/recording-types';

const v = (m: { value: number } | null | undefined): number | null => (m ? Math.round(m.value * 100) / 100 : null);

export function summarizeAnalysis(r: AnalysisResult, now: number, cmp?: { recordingId: string }): AnalysisSummary {
  const c = r.comparison;
  return {
    v: 1, analyzedAt: now,
    latencyMs: v(r.speech.latency), speechSpanMs: v(r.speech.span), phonationMs: v(r.speech.phonation),
    pauseCount: v(r.speech.pauseCount), totalPauseMs: v(r.speech.totalPause), longestPauseMs: v(r.speech.longestPause),
    syllableCount: v(r.rate.syllableCount), speechRate: v(r.rate.speechRate), articulationRate: v(r.rate.articulationRate),
    pitchMedianHz: v(r.pitch.median), pitchRangeSt: v(r.pitch.range),
    finalDirection: r.pitch.final?.direction ?? null, finalChangeSt: v(r.pitch.final?.change),
    peakDbfs: v(r.quality.peak), snrDb: v(r.quality.snr),
    flags: [...r.quality.flags],
    notMeasured: r.notMeasured.map((n) => ({ field: n.field, code: n.code })),
    ...(c && cmp ? {
      comparison: {
        to: 'own-take' as const, recordingId: cmp.recordingId, durationRatio: v(c.durationRatio) ?? 0, pitchDistanceSt: v(c.pitchDistance), pitchCorrelation: v(c.pitchCorrelation),
        timingDeviationMs: v(c.timingDeviation) ?? 0,
      },
    } : {}),
  };
}

/** Pitch contour in semitones relative to the median voiced F0 of the take (null = unvoiced), one point per analyzer frame. */
export function contourSemitones(r: AnalysisResult): { hopMs: number; st: (number | null)[] } {
  const f = r.contours.f0Hz;
  const voiced = f.filter((x): x is number => x !== null).sort((a, b) => a - b);
  const med = voiced.length ? (voiced[Math.floor((voiced.length - 1) / 2)] as number) : 0;
  return { hopMs: r.contours.hopMs, st: f.map((x) => (x !== null && med > 0 ? Math.round(12 * Math.log2(x / med) * 100) / 100 : null)) };
}
