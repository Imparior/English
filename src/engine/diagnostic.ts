// Placement diagnostic: 15-20 minutes of probes over the 12 units (read, listen, produce) + 3 voice samples.
// Results are mapped to ladder start levels: owned constructions skip stages and go straight to checks.
import { UNIT_MAX, UNIT_MIN } from '../content/types';
import type { ContentIndex } from './content-index';
import { EST_SECONDS, MAX_OPEN, SETTLED_LEVEL } from './planner';
import { shuffled } from './rng';
import type { Result, Rnd, Track } from './types';

export interface Probe {
  id: string;
  unit: number;
  constructionId: string;
  track: Extract<Track, 'read' | 'listen' | 'produce'>;
  mode: 'A' | 'E' | 'B';
  exampleId: string;
}
export interface ProbeResult {
  probeId: string;
  result: Result;
  hints: number;
}
export interface DiagnosticPlan {
  probes: Probe[];
  /** Speech topic ids for the 3 voice samples (low, middle, high units). */
  voiceTopicIds: string[];
  estimatedMinutes: number;
}

/** Start level of a probed construction: stages 1+2 / 3 / 4 (hinted) / 5 passed. */
export const LEVEL_AFTER = { none: 0, read: 2, listen: 3, produceHint: 4, produce: 5 } as const;
/** Start level of the constructions of a probed unit that were not probed themselves: none. One easy probe says nothing about the other
 * constructions of its unit (the audit's all-pass run opened 60 constructions against MAX_OPEN = 4 and nothing could unlock), so they are
 * not introduced; they unlock in teaching order like any new construction, with their prerequisites settled and a free slot. */
export const UNPROBED_CAP = 0;
/** Difficulty probes aim at: typical, not trivial and not the hardest sentences. */
export const PROBE_DIFFICULTY = 2;

const typical = (d: number) => Math.abs(d - PROBE_DIFFICULTY);

export function selectProbes(content: ContentIndex, rnd: Rnd): DiagnosticPlan {
  const probes: Probe[] = [];
  const tracks = [['read', 'A'], ['listen', 'E'], ['produce', 'B']] as const;
  for (let unit = UNIT_MIN; unit <= UNIT_MAX; unit++) {
    const candidates = content.constructions.filter((c) => c.unit === unit && (content.examplesOf.get(c.id)?.length ?? 0) > 0);
    if (!candidates.length) continue;
    // the construction with most examples near the typical difficulty (ties: seeded random)
    const scored = shuffled(candidates, rnd).map((c) => ({ c, n: (content.examplesOf.get(c.id) ?? []).filter((e) => typical(e.difficulty) <= 1).length }));
    scored.sort((a, b) => b.n - a.n);
    const c = (scored[0] as (typeof scored)[number]).c;
    const exs = [...(content.examplesOf.get(c.id) ?? [])].sort((a, b) => typical(a.difficulty) - typical(b.difficulty) || (a.id < b.id ? -1 : 1));
    tracks.forEach(([track, mode], i) => {
      const ex = exs[i % exs.length] as (typeof exs)[number];
      probes.push({ id: `dx-${unit}-${track}`, unit, constructionId: c.id, track, mode, exampleId: ex.id });
    });
  }
  const topics = [...new Map([...content.topicsOf.values()].flat().map((t) => [t.id, t])).values()]
    .map((t) => ({ t, u: Math.max(...t.targets.map((id) => content.byId.get(id)?.unit ?? 1)) }))
    .sort((a, b) => a.u - b.u || (a.t.id < b.t.id ? -1 : 1));
  const pickAt = (f: number) => topics[Math.min(topics.length - 1, Math.floor(f * topics.length))]?.t.id;
  const voice = [...new Set([pickAt(0), pickAt(0.5), pickAt(0.99)].filter((x): x is string => !!x))];
  const seconds = probes.reduce((s, p) => s + EST_SECONDS[p.mode], 0) + voice.length * 60;
  return { probes, voiceTopicIds: voice, estimatedMinutes: Math.round(seconds / 60) };
}

const passed = (r: ProbeResult | undefined) => !!r && r.result >= 2;

/** Adaptive stop rules: should this probe be skipped given the results so far? Skipped probes count as not passed. */
export function shouldSkipProbe(probe: Probe, plan: Probe[], results: ProbeResult[]): boolean {
  const byId = new Map(results.map((r) => [r.probeId, r]));
  const sameUnit = (track: Probe['track']) => plan.find((p) => p.unit === probe.unit && p.track === track);
  const res = (p: Probe | undefined) => (p ? byId.get(p.id) : undefined);
  if (probe.track === 'listen' && res(sameUnit('read')) && !passed(res(sameUnit('read')))) return true;
  if (probe.track === 'produce' && res(sameUnit('listen')) && !passed(res(sameUnit('listen')))) return true;
  if (probe.track === 'produce' && res(sameUnit('read')) && !passed(res(sameUnit('read')))) return true;
  // two units in a row failed even recognition: stop probing further units
  const units = [...new Set(plan.map((p) => p.unit))].sort((a, b) => a - b);
  const i = units.indexOf(probe.unit);
  if (i >= 2) {
    const failedRead = (u: number) => {
      const r = res(plan.find((p) => p.unit === u && p.track === 'read'));
      return !!r && !passed(r);
    };
    if (failedRead(units[i - 1] as number) && failedRead(units[i - 2] as number)) return true;
  }
  return false;
}

export interface UnitOutcome {
  unit: number;
  constructionId: string;
  /** What the probes showed (0..5). */
  level: number;
  hintedProduce: boolean;
  /** false when the level was measured but the construction is not started now: the open cap (MAX_OPEN unsettled constructions) was already used by earlier units. */
  introduced?: boolean;
}
export interface DiagnosticOutcome {
  /** Only constructions with a start level above 0. */
  startLevels: Record<string, number>;
  units: UnitOutcome[];
  /** Ladder stages skipped in total (sum of start levels). */
  skippedStages: number;
}

export function mapDiagnostic(content: ContentIndex, plan: Probe[], results: ProbeResult[], opts: { maxOpen?: number } = {}): DiagnosticOutcome {
  const maxOpen = opts.maxOpen ?? MAX_OPEN;
  let unsettled = 0;
  const byId = new Map(results.map((r) => [r.probeId, r]));
  const startLevels: Record<string, number> = {};
  const units: UnitOutcome[] = [];
  const units_ = [...new Set(plan.map((p) => p.unit))].sort((a, b) => a - b);
  for (const unit of units_) {
    const ps = plan.filter((p) => p.unit === unit);
    const get = (t: Probe['track']) => {
      const p = ps.find((x) => x.track === t);
      return p ? byId.get(p.id) : undefined;
    };
    const read = get('read');
    const listen = get('listen');
    const produce = get('produce');
    let level: number = LEVEL_AFTER.none;
    let hinted = false;
    if (passed(read)) {
      level = LEVEL_AFTER.read;
      if (passed(listen)) {
        level = LEVEL_AFTER.listen;
        if (passed(produce)) {
          hinted = (produce as ProbeResult).hints > 0;
          level = hinted ? LEVEL_AFTER.produceHint : LEVEL_AFTER.produce;
        }
      }
    }
    const probed = (ps[0] as Probe).constructionId;
    // only the probed construction gets its level; a level below "settled" takes one of the open slots, so the earliest units get them first
    const open = level > 0 && level < SETTLED_LEVEL;
    const introduced = level > 0 && (!open || unsettled < maxOpen);
    if (open && introduced) unsettled++;
    units.push({ unit, constructionId: probed, level, hintedProduce: hinted, introduced });
    if (introduced) startLevels[probed] = level;
  }
  return { startLevels, units, skippedStages: Object.values(startLevels).reduce((a, b) => a + b, 0) };
}
