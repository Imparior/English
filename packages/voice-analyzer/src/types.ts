// Public types of the analyzer. Every number the analyzer reports is a Measure with a unit.
// A value that could not be measured is null and has a matching entry in `notMeasured`.
// There is deliberately no 0-100 score anywhere.

export type Unit = 'ms' | 'dBFS' | 'dB' | '%' | 'Hz' | 'st' | 'st/s' | 'syll/s' | 'count' | 'ratio' | 'r';

export interface Measure<U extends Unit = Unit> { value: number; unit: U }

export interface Span { startMs: number; endMs: number }
export interface Pause extends Span { durationMs: number }

/** Why a field has no value. `code` is stable (UIs translate it), `reason` is English prose. */
export type NotMeasuredCode =
  | 'empty' // no samples
  | 'too-short' // buffer shorter than the analysis needs
  | 'no-speech' // VAD found no speech
  | 'no-silence' // no non-speech portion to measure noise on
  | 'too-few-voiced' // not enough voiced frames for a pitch statistic
  | 'too-few-syllables' // not enough syllable nuclei for a relative measure
  | 'no-pauses' // speech has no silent gap >= 200 ms
  | 'digital-silence' // background is exact zeros: noise-based ratios are unbounded
  | 'flat-contour' // contour varies too little for a correlation to mean anything
  | 'stationary-signal' // flat, loud envelope for seconds (mains hum, fan, held tone): periodicity without modulation is not speech
  | 'continuous-voicing' // a take of 10 s or more that is voiced over 90 % of the time: not human speech, no number is trusted
  | 'no-syllables' // speech was found but no syllable nucleus was: a count of 0 would be a measurement of nothing
  | 'no-reference' // comparison needs a reference AnalysisResult
  | 'reference-unusable'; // reference has no speech / no contours

export interface NotMeasured { field: string; code: NotMeasuredCode; reason: string }

export type QualityFlag =
  | 'clipping' // clipping >= 0.1 % of samples
  | 'too-quiet' // speech level below -45 dBFS
  | 'noisy' // SNR below 15 dB
  | 'no-speech'
  | 'too-short' // shorter than 0.5 s
  | 'non-finite-samples'; // NaN/Infinity in the input (replaced by 0)

export type Direction = 'rise' | 'fall' | 'level';

export interface FinalMovement {
  /** Rise/fall if |change| >= 1.5 st, else level. */
  direction: Direction;
  /** Least-squares F0 change over the window, in semitones (positive = rise). */
  change: Measure<'st'>;
  slope: Measure<'st/s'>;
  /** The analysed window: the last <= 500 ms of the last voiced stretch. */
  window: Span;
}

export interface Syllable {
  /** Time of the intensity peak (nucleus). */
  peakMs: number;
  /** From the intensity dip before to the dip after (clamped to the speech segment). */
  startMs: number;
  endMs: number;
  duration: Measure<'ms'>;
  /** Peak intensity relative to the median syllable peak. Null if fewer than 3 syllables. */
  relIntensity: Measure<'dB'> | null;
  /** F0 at the nucleus relative to the median syllable F0. Null if unvoiced or fewer than 3 voiced syllables. */
  relF0: Measure<'st'> | null;
  f0: Measure<'Hz'> | null;
  /** relIntensity >= 3 dB or relF0 >= 2 st. False when both are null. */
  prominent: boolean;
}

export interface Contours {
  /** Frame i is centred at i * hopMs. */
  hopMs: number;
  /** F0 per frame (after the octave guard), null = unvoiced. */
  f0Hz: (number | null)[];
  /** YIN voicing confidence 1 - d'(tau), 0..1. */
  voicing: number[];
  /** 25 ms RMS energy per frame, dBFS, floor -120. */
  energyDbfs: number[];
  /** 1 = speech frame (VAD), 0 = non-speech. */
  speech: number[];
}

export interface Comparison {
  /** User speech span / reference speech span. */
  durationRatio: Measure<'ratio'>;
  /** Mean |F0 difference| along the DTW path over frames voiced in both, each F0 relative to its own median. */
  pitchDistance: Measure<'st'> | null;
  /** Pearson r of the aligned, speaker-normalised F0 contours (voiced-in-both frames); null if either SD < 0.5 st. */
  pitchCorrelation: Measure<'r'> | null;
  /** Mean |energy difference| along the path, each energy relative to its own speech maximum. */
  energyDistance: Measure<'dB'>;
  /** Null if either SD < 1 dB. */
  energyCorrelation: Measure<'r'> | null;
  /** Mean |deviation| of the warping path from uniform tempo, in reference time. */
  timingDeviation: Measure<'ms'>;
  /** Sampled path: [referenceMs, userMs] pairs (times inside each speech span, from 0). */
  path: [number, number][];
  finalMovement: { user: Direction | null; reference: Direction | null; same: boolean | null };
}

export interface AnalysisResult {
  schema: 'voice-analyzer/1';
  input: {
    sampleRate: number;
    samples: number;
    duration: Measure<'ms'>;
    /** Internal analysis rate (signal is resampled to it except for level/clipping). */
    analysisRate: number;
    nonFiniteSamples: number;
  };
  quality: {
    /** RMS of the whole buffer, 20*log10(rms); a full-scale sine reads -3.01 dBFS. */
    rms: Measure<'dBFS'> | null;
    peak: Measure<'dBFS'> | null;
    /** Samples at full scale (|x| >= 0.999) or in flat-top runs (>= 3 equal samples, |x| >= 0.25). */
    clipping: Measure<'%'> | null;
    /** Median 25 ms frame energy over non-speech frames. -120 = digital silence (measurement floor). */
    noiseFloor: Measure<'dBFS'> | null;
    /** Power mean of speech frames. */
    speechLevel: Measure<'dBFS'> | null;
    snr: Measure<'dB'> | null;
    flags: QualityFlag[];
  };
  speech: {
    detected: boolean;
    segments: Span[];
    /** Start of the first speech segment from the start of the buffer. */
    latency: Measure<'ms'> | null;
    /** First speech start to last speech end. */
    span: Measure<'ms'> | null;
    /** Sum of speech segment durations. */
    phonation: Measure<'ms'> | null;
    /** Silent gaps >= 200 ms between speech segments (leading/trailing silence excluded). */
    pauses: Pause[];
    pauseCount: Measure<'count'> | null;
    longestPause: Measure<'ms'> | null;
    meanPause: Measure<'ms'> | null;
    totalPause: Measure<'ms'> | null;
  };
  rate: {
    syllableCount: Measure<'count'> | null;
    /** Syllables / speech span (pauses included). */
    speechRate: Measure<'syll/s'> | null;
    /** Syllables / phonation time (pauses excluded). */
    articulationRate: Measure<'syll/s'> | null;
  };
  pitch: {
    /** Voiced time inside speech. */
    voiced: Measure<'ms'> | null;
    median: Measure<'Hz'> | null;
    p5: Measure<'Hz'> | null;
    p95: Measure<'Hz'> | null;
    /** 12*log2(p95/p5). */
    range: Measure<'st'> | null;
    final: FinalMovement | null;
  };
  syllables: Syllable[];
  contours: Contours;
  comparison: Comparison | null;
  notMeasured: NotMeasured[];
}

export interface AnalyzeOptions { reference?: AnalysisResult }
