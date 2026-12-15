// Session planner. Pure: callers pass `now` and `rnd`. Queue order: due reviews -> weak spots -> new / progress.
// Time shares are scaled from the 30-minute sample: review 4, new 5, listening 5, production 5, shadowing 4, free voice 5,
// error wrap-up 2 (wrap-up is planned after the session with `planWrapup`, from the errors made in it).
import type { Difficulty, Example } from '../content/types';
import {
  DELAYED_MIN_DAYS, type ConstructionProgress, isOwned, isWeak, stageOf, targetDifficulty, weakness,
} from './adaptive';
import type { ContentIndex } from './content-index';
import type { LearnerState } from './learner';
import { weightedIndex } from './rng';
import { dueStates } from './srs';
import { type Attempt, DAY_MS, type Mode, type Phase, type Rnd, type Track, isDelayedMode, skillKey } from './types';

export type SessionMinutes = 5 | 10 | 20 | 30 | 60 | 'unlimited';
export const SESSION_OPTIONS: SessionMinutes[] = [5, 10, 20, 30, 60, 'unlimited'];
export const SAMPLE_MINUTES = 30;

export type Section = 'review' | 'new' | 'listening' | 'production' | 'shadowing' | 'freeVoice' | 'wrapup';
/** Minutes in the 30-minute sample session. */
export const SHARES: Record<Section, number> = { review: 4, new: 5, listening: 5, production: 5, shadowing: 4, freeVoice: 5, wrapup: 2 };

/** At most this many unsettled constructions (level < SETTLED_LEVEL, new ones included) are in rotation at once. */
export const MAX_OPEN = 4;
/** A construction is settled for the cap (and counts as a prerequisite) once it passed stage 5 (produce alone). */
export const SETTLED_LEVEL = 5;
/** Safety stop for "unlimited" sessions. */
export const MAX_UNLIMITED_TASKS = 150;

export const EST_SECONDS: Record<Mode | 'learn', number> = { learn: 60, A: 25, B: 40, C: 30, D: 45, E: 30, F: 45, G: 40, H: 90 };

export type TaskKind = 'review' | 'weak' | 'new' | 'wrapup';
const KIND_RANK: Record<TaskKind, number> = { review: 0, weak: 1, new: 2, wrapup: 3 };

export interface Task {
  id: string;
  kind: TaskKind;
  section: Section;
  constructionId: string;
  track: Track;
  mode: Mode;
  phase: Phase;
  /** Ladder stage of the construction when planned (1..8). */
  stage: number;
  difficulty: Difficulty;
  exampleId?: string;
  /** Transform set (D), question (G) or speech topic (H). */
  itemId?: string;
  estSeconds: number;
  /** Reviews only: the SRS due time (<= now). */
  dueAt?: number;
  reason: string;
}

export interface Session {
  id: string;
  plannedMinutes: SessionMinutes;
  createdAt: number;
  queue: Task[];
  cursor: number;
  /** Seconds reserved for the error wrap-up after the queue. */
  wrapupSeconds: number;
}

export interface PlanInput {
  content: ContentIndex;
  state: LearnerState;
  minutes: SessionMinutes;
  now: number;
  rnd: Rnd;
  sessionId: string;
  maxOpen?: number;
}

export const sectionSeconds = (minutes: SessionMinutes, section: Section): number =>
  minutes === 'unlimited' ? Infinity : (SHARES[section] * 60 * minutes) / SAMPLE_MINUTES;

export const openCount = (state: LearnerState): number => Object.values(state.progress).filter((p) => p.level < SETTLED_LEVEL).length;

/** Constructions that may be introduced now, in teaching order. Needs free slots and all prereqs settled. */
export function unlockable(content: ContentIndex, state: LearnerState, maxOpen = MAX_OPEN): string[] {
  let slots = maxOpen - openCount(state);
  const out: string[] = [];
  for (const id of content.order) {
    if (slots <= 0) break;
    if (state.progress[id]) continue;
    const c = content.byId.get(id);
    if (!c) continue;
    const ready = c.prereq.every((p) => (state.progress[p]?.level ?? -1) >= SETTLED_LEVEL);
    if (!ready || !content.examplesOf.get(id)?.length) continue;
    out.push(id);
    slots--;
  }
  return out;
}

function sectionOfTrack(track: Track, mode: Mode): Section {
  if (track === 'read') return 'new';
  if (track === 'listen') return 'listening';
  if (track === 'produce') return 'production';
  return mode === 'F' ? 'shadowing' : 'freeVoice';
}

function chooseMode(content: ContentIndex, cid: string, track: Track, stage: number, rnd: Rnd, review: boolean): Mode {
  if (track === 'read') return 'A';
  if (track === 'listen') return 'E';
  if (track === 'produce') {
    if (stage <= 4) return 'C';
    const hasD = !!content.transformsOf.get(cid)?.length;
    if (stage === 5) return hasD && rnd() < 0.4 ? 'D' : 'B';
    const i = weightedIndex([0.5, 0.25, hasD ? 0.25 : 0], rnd);
    return (['B', 'C', 'D'] as const)[i] ?? 'B';
  }
  const hasQ = !!content.questionsOf.get(cid)?.length;
  const hasT = !!content.topicsOf.get(cid)?.length;
  if (review) return hasQ ? 'G' : 'F';
  if (hasQ && (!hasT || rnd() < 0.5)) return 'G';
  return hasT ? 'H' : 'F';
}

class Builder {
  private used = new Set<string>();
  private n = 0;
  constructor(private p: PlanInput) {}

  avoid(exampleId: string | undefined) {
    if (exampleId) this.used.add(exampleId);
  }

  /** Best example for a task. Check tasks never repeat an example of this session (the ladder's "two clean at the same difficulty" must be two
   * different sentences, M8); other tasks only prefer a fresh one. At stage 6 (`avoidTopics`) only examples outside the home topics are served
   * while there are any: a topic penalty is smaller than one difficulty step, so ranking alone kept serving ignored home-topic examples (H5). */
  example(cid: string, target: Difficulty, prog: ConstructionProgress | undefined, avoidTopics: boolean, phase: Phase = 'practice'): Example | undefined {
    let xs = this.p.content.examplesOf.get(cid) ?? [];
    if (avoidTopics && prog?.homeTopics.length) {
      const other = xs.filter((e) => !prog.homeTopics.includes(e.topic));
      if (other.length) xs = other;
    }
    if (phase === 'check' || phase === 'delayed') xs = xs.filter((e) => !this.used.has(e.id));
    let best: Example | undefined;
    let bestScore = Infinity;
    for (const e of xs) {
      let s = Math.abs(e.difficulty - target) * 10;
      if (this.used.has(e.id)) s += 6; // reuse an example before leaving the target difficulty (same-difficulty rule)
      const seen = this.p.state.seen[e.id];
      if (seen !== undefined) s += 3 + 2 / (1 + (this.p.now - seen) / DAY_MS);
      s += this.p.rnd() * 0.5;
      if (s < bestScore) { bestScore = s; best = e; }
    }
    if (best) this.used.add(best.id);
    return best;
  }

  make(o: {
    kind: TaskKind; cid: string; track: Track; mode: Mode; phase: Phase; stage: number; reason: string; dueAt?: number;
    prog?: ConstructionProgress; section?: Section;
  }): Task | null {
    const { content, rnd } = this.p;
    const target = o.prog ? targetDifficulty(o.prog) : 1;
    const task: Task = {
      id: `${this.p.sessionId}:${this.n}`, kind: o.kind, section: o.section ?? sectionOfTrack(o.track, o.mode), constructionId: o.cid,
      track: o.track, mode: o.mode, phase: o.phase, stage: o.stage, difficulty: target,
      estSeconds: o.phase === 'learn' ? EST_SECONDS.learn : EST_SECONDS[o.mode], reason: o.reason,
      ...(o.dueAt !== undefined ? { dueAt: o.dueAt } : {}),
    };
    if (o.mode === 'D') {
      const ts = content.transformsOf.get(o.cid) ?? [];
      const t = ts[Math.floor(rnd() * ts.length)];
      if (!t) return this.make({ ...o, mode: 'B' });
      task.itemId = t.id;
    } else if (o.mode === 'G') {
      const qs = content.questionsOf.get(o.cid) ?? [];
      const q = qs[Math.floor(rnd() * qs.length)];
      if (!q) return this.make({ ...o, mode: 'F' });
      task.itemId = q.id;
    } else if (o.mode === 'H') {
      const ts = content.topicsOf.get(o.cid) ?? [];
      const t = ts[Math.floor(rnd() * ts.length)];
      if (!t) return this.make({ ...o, mode: 'F' });
      task.itemId = t.id;
    } else {
      const e = this.example(o.cid, target, o.prog, o.prog !== undefined && stageOf(o.prog) === 6, o.phase);
      if (!e) return null;
      task.exampleId = e.id;
      task.difficulty = e.difficulty;
    }
    this.n++;
    return task;
  }
}

/** Plan one session. The result is saved after every completed task (cursor) so it can be resumed. */
export function planSession(input: PlanInput): Session {
  const { content, state, minutes, now, rnd } = input;
  const maxOpen = input.maxOpen ?? MAX_OPEN;
  const b = new Builder(input);
  const wrapupSeconds = minutes === 'unlimited' ? 0 : sectionSeconds(minutes, 'wrapup');
  const queueBudget = minutes === 'unlimited' ? Infinity : minutes * 60 - wrapupSeconds;

  // ---- candidate pools, each in priority order -------------------------------------------------------------
  const reviewPool: Task[] = [];
  const weakPool: Task[] = [];
  const progressPool: Task[] = [];
  const claimed = new Set<string>(); // skill keys already planned as reviews

  // 1. due reviews: stage-8 delayed checks first, then SRS due states (most overdue first)
  for (const p of Object.values(state.progress)) {
    if (p.level === 7 && now - p.enteredAt >= DELAYED_MIN_DAYS * DAY_MS) {
      const track: Track = content.questionsOf.get(p.constructionId)?.length ? 'speak' : 'produce';
      const picked = chooseMode(content, p.constructionId, track, 8, rnd, true);
      const t = b.make({
        kind: 'review', cid: p.constructionId, track, mode: isDelayedMode(picked) ? picked : 'B', phase: 'delayed',
        stage: 8, prog: p, dueAt: p.enteredAt + DELAYED_MIN_DAYS * DAY_MS, reason: 'delayed check (3+ days, no hints)',
      });
      if (t) reviewPool.push(t);
    }
  }
  for (const s of dueStates(state.skills, now)) {
    const p = state.progress[s.constructionId];
    const stage = p ? stageOf(p) : 2;
    const mode = chooseMode(content, s.constructionId, s.track, isOwned(p ?? { level: 0 }) ? 8 : stage, rnd, true);
    const longGap = now - s.last >= DELAYED_MIN_DAYS * DAY_MS;
    // only a task where the learner produces the sentence can be the final delayed check; reading / listening / shadowing again is a plain review (M6)
    const phase: Phase = p && p.level >= 7 && longGap && isDelayedMode(mode) ? 'delayed' : 'check';
    const t = b.make({
      kind: 'review', cid: s.constructionId, track: s.track, mode, phase, stage, dueAt: s.due, ...(p ? { prog: p } : {}),
      reason: `SRS due, interval step ${s.intervalIdx + 1}`,
    });
    if (t) { reviewPool.push(t); claimed.add(skillKey(s.constructionId, s.track)); }
  }

  // 2. weak spots: practice (hints allowed), planned in the block of the construction's stage
  const weak = Object.values(state.progress)
    .filter((p) => isWeak(p) && p.level >= 1)
    .sort((x, y) => weakness(y) - weakness(x) || (content.orderOf.get(x.constructionId) ?? 0) - (content.orderOf.get(y.constructionId) ?? 0));
  const weakIds = new Set(weak.map((p) => p.constructionId));
  for (const p of weak) {
    const stage = Math.max(2, stageOf(p) >= 8 ? 5 : stageOf(p));
    const track: Track = stage <= 2 ? 'read' : stage === 3 ? 'listen' : stage <= 6 ? 'produce' : 'speak';
    const mode = chooseMode(content, p.constructionId, track, stage, rnd, false);
    const t = b.make({
      kind: 'weak', cid: p.constructionId, track, mode, phase: 'practice', stage, prog: p,
      reason: `weak spot: ${Math.round(weakness(p) * 100)}% of recent attempts not clean`,
    });
    if (t) weakPool.push(t);
  }

  // 3. progress: open constructions by stage, then new unlocks
  const open = Object.values(state.progress)
    .filter((p) => !isOwned(p) && p.level < 7 && !weakIds.has(p.constructionId))
    .sort((x, y) => (content.orderOf.get(x.constructionId) ?? 0) - (content.orderOf.get(y.constructionId) ?? 0));
  const stageTask = (p: ConstructionProgress) => {
    const stage = stageOf(p);
    const track: Track = stage === 2 ? 'read' : stage === 3 ? 'listen' : stage <= 6 ? 'produce' : 'speak';
    const mode = stage === 4 ? 'C' : chooseMode(content, p.constructionId, track, stage, rnd, false);
    return b.make({ kind: 'new', cid: p.constructionId, track, mode, phase: 'check', stage, prog: p, reason: `ladder stage ${stage}` });
  };
  const requires = new Map<Task, Task>(); // a recognize check needs the meaning screen of its construction in the same plan (L1)
  const byBlock = new Map<Section, Task[]>();
  const addBlock = (t: Task | null) => {
    if (!t) return;
    const l = byBlock.get(t.section) ?? [];
    l.push(t);
    byBlock.set(t.section, l);
  };
  /** The meaning screen of a construction + two recognize checks that depend on it. */
  function introduction(cid: string, prog: ConstructionProgress | undefined, reason: string) {
    const learn = b.make({ kind: 'new', cid, track: 'read', mode: 'A', phase: 'learn', stage: 1, section: 'new', ...(prog ? { prog } : {}), reason });
    if (!learn) return;
    addBlock(learn);
    for (let i = 0; i < 2; i++) {
      const check = b.make({ kind: 'new', cid, track: 'read', mode: 'A', phase: 'check', stage: 2, section: 'new', ...(prog ? { prog } : {}), reason: 'recognize' });
      if (!check) continue;
      requires.set(check, learn);
      addBlock(check);
    }
  }
  for (const p of open) {
    if (stageOf(p) === 1) {
      // learn already confirmed? level 0 means meaning not yet confirmed
      introduction(p.constructionId, p, 'meaning (not confirmed yet)');
      continue;
    }
    const n = stageOf(p) === 7 ? 1 : 2;
    for (let i = 0; i < n; i++) addBlock(stageTask(p));
  }
  for (const cid of unlockable(content, state, maxOpen)) introduction(cid, undefined, 'new construction: meaning');
  // shadowing: constructions that passed recognition and have no fresh speak practice
  for (const p of Object.values(state.progress).filter((q) => q.level >= 2 && !isOwned(q))) {
    const s = state.skills[skillKey(p.constructionId, 'speak')];
    if (s && s.due > now) continue;
    if (claimed.has(skillKey(p.constructionId, 'speak'))) continue;
    addBlock(b.make({ kind: 'new', cid: p.constructionId, track: 'speak', mode: 'F', phase: 'practice', stage: stageOf(p), prog: p, section: 'shadowing', reason: 'shadowing' }));
  }
  for (const sec of ['new', 'listening', 'production', 'shadowing', 'freeVoice'] as Section[]) progressPool.push(...(byBlock.get(sec) ?? []));

  // ---- fill: pass 1 respects section budgets, pass 2 spends what is left on reviews -> weak -> progress ------------
  const queue: Task[] = [];
  const usedBySection: Record<Section, number> = { review: 0, new: 0, listening: 0, production: 0, shadowing: 0, freeVoice: 0, wrapup: 0 };
  let total = 0;
  const added = new Set<Task>();
  const cap = minutes === 'unlimited' ? MAX_UNLIMITED_TASKS : Infinity;
  const add = (t: Task, respectSection: boolean): boolean => {
    if (added.has(t) || queue.length >= cap) return false;
    const need = requires.get(t);
    if (need && !added.has(need) && !add(need, respectSection)) return false;
    if (queue.length >= cap) return false;
    const budget = sectionSeconds(minutes, t.kind === 'review' ? 'review' : t.section);
    const key = t.kind === 'review' ? 'review' : t.section;
    if (respectSection && usedBySection[key] >= budget) return false;
    if (total + t.estSeconds > queueBudget + (respectSection ? 20 : 0)) return false;
    added.add(t);
    queue.push(t);
    usedBySection[key] += t.estSeconds;
    total += t.estSeconds;
    return true;
  };
  for (const pool of [reviewPool, weakPool, progressPool]) for (const t of pool) add(t, true);
  for (const pool of [reviewPool, weakPool, progressPool]) for (const t of pool) add(t, false);

  const ordered = queue.map((t, i) => ({ t, i })).sort((x, y) => KIND_RANK[x.t.kind] - KIND_RANK[y.t.kind] || x.i - y.i).map((x) => x.t);
  return { id: input.sessionId, plannedMinutes: minutes, createdAt: now, queue: ordered, cursor: 0, wrapupSeconds };
}

/** Error wrap-up: ask again what went wrong in this session (different example), within the reserved seconds. */
export function planWrapup(input: PlanInput, session: Pick<Session, 'wrapupSeconds'>, attempts: Attempt[]): Task[] {
  const b = new Builder(input);
  const failed = new Map<string, Attempt>();
  for (const a of attempts) {
    if (a.phase === 'learn' || a.phase === 'diagnostic') continue;
    if (a.result <= 1 || (a.hints > 0 && a.mode !== 'C')) failed.set(a.constructionId, a);
  }
  const out: Task[] = [];
  let sec = 0;
  for (const a of failed.values()) b.avoid(a.exampleId);
  for (const a of failed.values()) {
    if (sec >= session.wrapupSeconds) break;
    if (a.mode === 'G' || a.mode === 'H') continue; // voice tasks are not repeated in the wrap-up
    const prog = input.state.progress[a.constructionId];
    const t = b.make({
      kind: 'wrapup', cid: a.constructionId, track: a.track, mode: a.mode === 'D' ? 'B' : a.mode, phase: 'practice',
      stage: prog ? stageOf(prog) : 2, section: 'wrapup', ...(prog ? { prog } : {}), reason: 'error wrap-up',
    });
    if (t) { out.push(t); sec += t.estSeconds; }
  }
  return out;
}

export const sessionSecondsPlanned = (s: Session) => s.queue.reduce((a, t) => a + t.estSeconds, 0);
