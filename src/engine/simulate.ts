// Simulation harness: synthetic content + simulated learners run N days of sessions through the real engine.
// Used by simulate.test.ts. Pure and deterministic per seed (no clock, no Math.random).
import type { ContentPack, Difficulty, Topic } from '../content/types';
import { isOwned } from './adaptive';
import { indexContent } from './content-index';
import { type LearnerState, applyAttempt, emptyLearner } from './learner';
import { MAX_OPEN, SETTLED_LEVEL, type Session, type SessionMinutes, type Task, openCount, planSession, planWrapup } from './planner';
import { mulberry32 } from './rng';
import { INTERVALS_DAYS } from './srs';
import { type Attempt, DAY_MS, type Result, type Rnd, type Track, makeAttemptId, skillKey } from './types';

// ---- synthetic content -------------------------------------------------------------------------------------

const TOPIC_PATTERN: Topic[] = [
  'daily', 'work', 'daily', 'usLife', 'daily', 'hobby', 'work', 'daily', 'opinion', 'work',
  'daily', 'usLife', 'daily', 'work', 'hobby', 'daily', 'opinion', 'work', 'usLife', 'daily',
]; // 8 daily, 5 work, 3 usLife, 2 hobby, 2 opinion per 20 = 40/25/15/10/10
const DIFFICULTIES: Difficulty[] = [1, 1, 2, 2, 3, 3, 4, 5];

/** Deterministic synthetic pack that passes the default lint: `n` constructions over 12 units, 8 examples each. */
export function makeSyntheticPack(n = 24): ContentPack {
  const pack: ContentPack = { constructions: [], examples: [], transforms: [], questions: [], topics: [] };
  const perUnit = Math.max(1, Math.floor(n / 12));
  let k = 0;
  for (let i = 0; i < n; i++) {
    const id = `c${String(i + 1).padStart(2, '0')}`;
    const unit = Math.min(12, 1 + Math.floor(i / perUnit));
    const prev = i > 0 ? `c${String(i).padStart(2, '0')}` : undefined;
    const prereq = prev && (i % 2 === 1 || unit % 3 === 0) ? [prev] : [];
    pack.constructions.push({
      id, pattern: `pattern ${id}`, meaningRu: `смысл ${id}`, explainRu: `объяснение ${id}`, ruPitfall: `ошибка ${id}`,
      confusedWith: prev ? [prev] : [], unit, prereq, tags: [`unit${unit}`],
    });
    for (let e = 0; e < 8; e++, k++) {
      const en = `Block one ${id} e${e}, block two ${id} e${e}.`;
      pack.examples.push({
        id: `${id}-e${e}`, constructionIds: [id], en, ru: `пример ${id} ${e}`, altEn: [`Alt ${id} e${e}.`],
        blocks: [{ en: `Block one ${id} e${e},`, ru: 'блок один' }, { en: `block two ${id} e${e}.`, ru: 'блок два' }],
        topic: TOPIC_PATTERN[k % 20] as Topic, difficulty: DIFFICULTIES[e] as Difficulty,
      });
    }
    if (i % 3 === 0) {
      pack.transforms.push({ id: `${id}-t`, constructionIds: [id], base: `Base ${id}.`, steps: [{ instructionRu: 'вопрос', answers: [`Q ${id}?`], explainRu: 'пояснение' }] });
    }
    if (i % 2 === 0) pack.questions.push({ id: `${id}-q`, en: `Question ${id}?`, sampleAnswers: [`Answer ${id}.`], targets: [id] });
    if (i % 3 === 1) pack.topics.push({ id: `${id}-s`, ru: `тема ${id}`, targets: [id] });
  }
  return pack;
}

// ---- simulated learners ------------------------------------------------------------------------------------

export interface Profile {
  name: string;
  /** Logit offset of the base ability. */
  ability: number;
  /** Memory half-scale in days for a fresh skill (grows with successful reviews). */
  memoryDays: number;
  /** Chance scale of asking for a hint when unsure. */
  hintiness: number;
  /** Typical latency in ms. */
  speedMs: number;
}
export const PROFILES: Record<'strong' | 'average' | 'weak', Profile> = {
  strong: { name: 'strong', ability: 2.2, memoryDays: 9, hintiness: 0.1, speedMs: 2200 },
  average: { name: 'average', ability: 0.9, memoryDays: 4, hintiness: 0.25, speedMs: 3500 },
  weak: { name: 'weak', ability: -0.1, memoryDays: 1.6, hintiness: 0.45, speedMs: 5500 },
};
const TRACK_PENALTY: Record<Track, number> = { read: 0, listen: 0.4, produce: 0.9, speak: 1.3 };
const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

class Brain {
  expoC: Record<string, number> = {};
  succ: Record<string, number> = {};
  lastSeen: Record<string, number> = {};
  constructor(private p: Profile, private rnd: Rnd) {}

  answer(cid: string, track: Track, difficulty: number, ts: number, learn: boolean): { result: Result; hints: number; latencyMs: number } {
    if (learn) {
      this.expoC[cid] = (this.expoC[cid] ?? 0) + 1;
      return { result: 2, hints: 0, latencyMs: 8000 };
    }
    const key = skillKey(cid, track);
    const z = this.p.ability + 0.55 * Math.pow(this.expoC[cid] ?? 0, 0.7) - 0.8 * (difficulty - 1) - TRACK_PENALTY[track];
    const p0 = sigmoid(z);
    const last = this.lastSeen[key];
    const stability = this.p.memoryDays * (1 + 0.8 * (this.succ[key] ?? 0));
    const recall = last === undefined ? 0.9 : Math.exp(-((ts - last) / DAY_MS) / stability);
    let p = p0 * recall + (1 - recall) * 0.08;
    let hints = 0;
    if (this.rnd() < this.p.hintiness * (1 - p)) {
      hints = 1;
      p += (1 - p) * 0.5;
    }
    const ok = this.rnd() < p;
    const result: Result = ok ? (p > 0.85 && hints === 0 && this.rnd() < 0.6 ? 3 : 2) : this.rnd() < 0.3 ? 1 : 0;
    this.expoC[cid] = (this.expoC[cid] ?? 0) + 1;
    this.lastSeen[key] = ts;
    this.succ[key] = ok ? (this.succ[key] ?? 0) + 1 : Math.floor((this.succ[key] ?? 0) / 2);
    const latencyMs = Math.round(this.p.speedMs * (1.6 - p) * (0.8 + 0.4 * this.rnd()) + (hints ? 1500 : 0));
    return { result, hints, latencyMs };
  }
}

// ---- the run -----------------------------------------------------------------------------------------------

export interface UnlockEvent {
  day: number;
  constructionId: string;
  openBefore: number;
  /** Prereqs not settled at the time (must be empty). */
  unmetPrereq: string[];
  /** Earlier constructions in teaching order that were eligible but not introduced (must be empty). */
  skippedEligible: string[];
}
export interface DayStat {
  day: number;
  tasks: number;
  reviews: number;
  weak: number;
  newTasks: number;
  plannedSeconds: number;
  open: number;
  introduced: number;
  levelSum: number;
}
export interface SimResult {
  profile: string;
  seed: number;
  log: Attempt[];
  state: LearnerState;
  sessions: Session[];
  days: DayStat[];
  unlocks: UnlockEvent[];
  violations: string[];
  reviews: number;
  weakTasks: number;
  lapses: number;
  introduced: number;
  owned: number;
  levelSum: number;
  maxOpen: number;
  skips: number;
  /** Ladder tasks (kind `new`, phase `check`) whose attempt did not count for the ladder (decision `ignored`) although the construction was still at the planned stage. A sound planner serves none: audit H5 served 14 of 14. */
  ladderIgnored: { day: number; constructionId: string; stage: number; mode: string; topic?: string }[];
  /** Longest run of sessions in which a construction was served ladder tasks and its level did not change. */
  maxStuck: { constructionId: string; level: number; sessions: number };
}

export interface SimOptions {
  pack: ContentPack;
  profile: Profile;
  seed: number;
  days?: number;
  minutes?: SessionMinutes;
  maxOpen?: number;
  /** Days the learner does not study (0-based), to test gaps. */
  offDays?: number[];
}

export const SIM_START = Date.UTC(2027, 0, 4, 18, 0, 0);

export function simulate(o: SimOptions): SimResult {
  const rnd = mulberry32(o.seed);
  const brainRnd = mulberry32(o.seed ^ 0x9e3779b9);
  const content = indexContent(o.pack);
  const brain = new Brain(o.profile, brainRnd);
  const days = o.days ?? 30;
  const minutes = o.minutes ?? 20;
  const maxOpen = o.maxOpen ?? MAX_OPEN;
  let state = emptyLearner();
  const log: Attempt[] = [];
  const attemptNo: Record<string, number> = {};
  const res: SimResult = {
    profile: o.profile.name, seed: o.seed, log, state, sessions: [], days: [], unlocks: [], violations: [], reviews: 0, weakTasks: 0,
    lapses: 0, introduced: 0, owned: 0, levelSum: 0, maxOpen: 0, skips: 0, ladderIgnored: [], maxStuck: { constructionId: '', level: 0, sessions: 0 },
  };
  const stuck = new Map<string, { level: number; sessions: number }>();

  for (let day = 0; day < days; day++) {
    if (o.offDays?.includes(day)) continue;
    let now = SIM_START + day * DAY_MS;
    const sessionId = `s${day}`;
    const planProgress = state.progress; // eligibility is judged on the state the plan was made from, not on what the session did since
    const planInput = { content, state, minutes, now, rnd, sessionId, maxOpen };
    const session = planSession(planInput);
    res.sessions.push(session);
    // plan-time invariants
    const unlocksPlanned = new Set(session.queue.filter((t) => t.phase === 'learn' && !state.progress[t.constructionId]).map((t) => t.constructionId));
    if (openCount(state) + unlocksPlanned.size > Math.max(maxOpen, openCount(state))) res.violations.push(`day ${day}: open cap exceeded at plan time`);
    for (const t of session.queue) {
      if (t.kind === 'review' && t.dueAt !== undefined && t.dueAt > now) res.violations.push(`day ${day}: review ${t.constructionId}|${t.track} planned before due`);
      if (t.kind === 'review' && t.dueAt === undefined) res.violations.push(`day ${day}: review without dueAt`);
    }

    const sessionAttempts: Attempt[] = [];
    const run = (t: Task) => {
      const ex = t.exampleId ? content.examples.get(t.exampleId) : undefined;
      const difficulty = (ex?.difficulty ?? t.difficulty) as Difficulty;
      const first = !state.progress[t.constructionId];
      if (first) {
        const unlockedBefore = state.progress;
        const prereqs = content.byId.get(t.constructionId)?.prereq ?? [];
        const idx = content.orderOf.get(t.constructionId) ?? 0;
        const skippedEligible = content.order.slice(0, idx).filter((id) => {
          if (unlockedBefore[id]) return false;
          const c = content.byId.get(id);
          return !!c && c.prereq.every((p) => (planProgress[p]?.level ?? -1) >= SETTLED_LEVEL) && !!content.examplesOf.get(id)?.length;
        });
        res.unlocks.push({
          day, constructionId: t.constructionId, openBefore: openCount(state),
          unmetPrereq: prereqs.filter((p) => (planProgress[p]?.level ?? -1) < SETTLED_LEVEL), skippedEligible,
        });
      }
      const ans = brain.answer(t.constructionId, t.track, difficulty, now, t.phase === 'learn');
      attemptNo[t.constructionId] = (attemptNo[t.constructionId] ?? 0) + 1;
      const a: Attempt = {
        id: makeAttemptId(now, sessionId, log.length), ts: now, sessionId, constructionId: t.constructionId, ...(t.exampleId ? { exampleId: t.exampleId } : {}),
        ...(t.itemId ? { itemId: t.itemId } : {}), mode: t.mode, track: t.track, phase: t.phase, hints: ans.hints, result: ans.result,
        graded: t.mode === 'A' || t.mode === 'E' ? 'self' : 'auto', errorTags: ans.result <= 1 ? ['other'] : [], latencyMs: ans.latencyMs,
        durationMs: Math.round(ans.latencyMs * 1.5), difficulty, attemptNo: attemptNo[t.constructionId] as number,
        ...(ex ? { topic: ex.topic } : {}),
      };
      const before = state.skills[skillKey(a.constructionId, a.track)];
      const levelBefore = state.progress[t.constructionId]?.level ?? 0;
      const out = applyAttempt(state, a);
      state = out.state;
      // a second planned task of a stage the first one just finished is obsolete, not a defect: only count tasks that were still timely
      if (t.kind === 'new' && t.phase === 'check' && out.decision === 'ignored' && levelBefore === t.stage - 1) res.ladderIgnored.push({ day, constructionId: a.constructionId, stage: t.stage, mode: t.mode, ...(a.topic ? { topic: a.topic } : {}) });
      log.push(a);
      sessionAttempts.push(a);
      if (out.srs) {
        const o2 = out.srs;
        if (!o2.first) {
          const maxUp = o2.skipped ? 2 : 1;
          if (o2.moved > maxUp || o2.moved < -2) res.violations.push(`day ${day}: interval moved ${o2.moved} for ${a.constructionId}|${a.track}`);
          if (o2.skipped) res.skips++;
          if (before && o2.early && o2.moved > 0) res.violations.push(`day ${day}: early review advanced`);
        }
        const idxNow = o2.state.intervalIdx;
        if (idxNow < 0 || idxNow >= INTERVALS_DAYS.length) res.violations.push(`day ${day}: interval idx out of range`);
        if (o2.state.due < a.ts) res.violations.push(`day ${day}: due before attempt ts`);
      }
      now += t.estSeconds * 1000;
      res.maxOpen = Math.max(res.maxOpen, openCount(state));
    };
    for (const t of session.queue) run(t);
    for (const t of planWrapup({ ...planInput, state, now }, session, sessionAttempts)) run(t);

    res.reviews += session.queue.filter((t) => t.kind === 'review').length;
    res.weakTasks += session.queue.filter((t) => t.kind === 'weak').length;
    // stuck check: constructions served ladder tasks today whose level is the same as at the end of their previous served day
    for (const cid of new Set(session.queue.filter((t) => t.kind === 'new' && t.phase === 'check').map((t) => t.constructionId))) {
      const level = state.progress[cid]?.level ?? 0;
      const prev = stuck.get(cid);
      const cur = prev && prev.level === level ? { level, sessions: prev.sessions + 1 } : { level, sessions: 1 };
      stuck.set(cid, cur);
      if (cur.sessions > res.maxStuck.sessions) res.maxStuck = { constructionId: cid, level, sessions: cur.sessions };
    }
    const ps = Object.values(state.progress);
    res.days.push({
      day, tasks: session.queue.length, reviews: session.queue.filter((t) => t.kind === 'review').length,
      weak: session.queue.filter((t) => t.kind === 'weak').length, newTasks: session.queue.filter((t) => t.kind === 'new').length,
      plannedSeconds: session.queue.reduce((s, t) => s + t.estSeconds, 0), open: openCount(state), introduced: ps.length,
      levelSum: ps.reduce((s, p) => s + p.level, 0),
    });
  }
  const ps = Object.values(state.progress);
  res.state = state;
  res.introduced = ps.length;
  res.owned = ps.filter(isOwned).length;
  res.levelSum = ps.reduce((s, p) => s + p.level, 0);
  res.lapses = Object.values(state.skills).reduce((s, k) => s + k.lapses, 0);
  return res;
}

export function summaryTable(rs: SimResult[]): string {
  const head = ['learner', 'seed', 'introduced', 'owned', 'levelSum', 'reviews', 'weak', 'lapses', 'skips', 'maxOpen', 'attempts'];
  const rows = rs.map((r) => [r.profile, r.seed, r.introduced, r.owned, r.levelSum, r.reviews, r.weakTasks, r.lapses, r.skips, r.maxOpen, r.log.length].map(String));
  const w = head.map((h, i) => Math.max(h.length, ...rows.map((r) => (r[i] as string).length)));
  const line = (cells: string[]) => cells.map((c, i) => c.padStart(w[i] as number)).join('  ');
  return [line(head), line(w.map((n) => '-'.repeat(n))), ...rows.map(line)].join('\n');
}
