// Pieces the trainers share: mode meta, SessionQueue, task clock, speech, the typed-answer ReviewPanel.
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Construction } from '../../../content';
import { type CheckOutcome, type LearnerState, type Mode, type SkillState, type Task, skillKey, stageOf, STAGES } from '../../../engine';
import { type DiffSegment, diffSegments, resultWord, SELF_TAGS } from '../../../session';
import type { StoredSession } from '../../../storage';
import { SystemTts, type TtsProvider } from '../../../voice';
import { Block, BlockBody, DiffText, type GradeOption, ErrorTagPicker, GradeBar, Hint, LadderDots, Row, Rows, StatusWord, AnswerLine, Variants, Verdict } from '../../components';
import type { IconName } from '../../icons';

export const MODE_META: Record<Mode, { name: string; icon: IconName }> = {
  A: { name: 'Понимание', icon: 'eye' }, B: { name: 'Перевод на английский', icon: 'swap' }, C: { name: 'Конструкция', icon: 'blocks' }, D: { name: 'Трансформация', icon: 'refresh' },
  E: { name: 'Аудирование', icon: 'ear' }, F: { name: 'Шэдоуинг', icon: 'speak' }, G: { name: 'Быстрый ответ', icon: 'bolt' }, H: { name: 'Свободная речь', icon: 'chat' },
};

export const stageName = (stage: number) => (STAGES[stage - 1]?.ru ?? '').replace(/^./, (c) => c.toUpperCase());

// ---- SessionQueue (wide right pane) ------------------------------------------------------------------------------------------
export function SessionQueue({ session, patterns }: { session: StoredSession; patterns: Map<string, string> }) {
  const n = session.queue.length;
  const from = Math.max(0, session.cursor - 6);
  const rows = session.queue.slice(from, Math.min(n, from + 12));
  return (
    <Block head={`СЕССИЯ · ЗАДАНИЕ ${Math.min(session.cursor + 1, n)} ИЗ ${n}`}>
      <Rows>
        {rows.map((t, k) => {
          const i = from + k;
          const r = session.results.find((x) => x.taskId === t.id);
          const w = i < session.cursor ? resultWord(r) : null;
          return (
            <Row key={t.id} dense lead={MODE_META[t.mode].icon} leadAcc={i === session.cursor} title={MODE_META[t.mode].name} sub={patterns.get(t.constructionId) ?? t.constructionId}
              right={i === session.cursor ? <StatusWord kind="acc">Сейчас</StatusWord> : w ? <StatusWord kind={w.kind}>{w.word}</StatusWord> : undefined} />
          );
        })}
      </Rows>
    </Block>
  );
}

// ---- clock: when the task was shown, when the learner first did something ------------------------------------------------------
export function useTaskClock() {
  const shownAt = useRef(Date.now());
  const firstAt = useRef<number | null>(null);
  const markInput = useCallback(() => { if (firstAt.current === null) firstAt.current = Date.now(); }, []);
  const take = useCallback(() => {
    const end = Date.now();
    return { latencyMs: (firstAt.current ?? end) - shownAt.current, durationMs: end - shownAt.current };
  }, []);
  return { markInput, take };
}

// ---- speech (system voice now, pre-rendered audio later behind the same interface) ---------------------------------------------------
export function useSpeech() {
  const tts = useMemo<TtsProvider>(() => new SystemTts(), []);
  const [playing, setPlaying] = useState(false);
  const timer = useRef(0);
  useEffect(() => () => { window.clearTimeout(timer.current); if (tts.available()) tts.cancel(); }, [tts]);
  const speak = useCallback(async (text: string, rate: number) => {
    if (!tts.available()) return false;
    window.clearTimeout(timer.current);
    setPlaying(true);
    // some browsers never fire `end` without a voice: stop the spinner by estimate
    const guess = Math.max(2500, (text.length * 90) / rate + 2000);
    timer.current = window.setTimeout(() => setPlaying(false), guess);
    await tts.speak(text, rate);
    window.clearTimeout(timer.current);
    setPlaying(false);
    return true;
  }, [tts]);
  const stop = useCallback(() => { if (tts.available()) tts.cancel(); setPlaying(false); }, [tts]);
  return { available: tts.available(), playing, speak, stop };
}

// ---- construction facts for hint panels and review -----------------------------------------------------------------------------------
export function skillOf(learner: LearnerState, task: Task): SkillState | undefined {
  return learner.skills[skillKey(task.constructionId, task.track)];
}
export const stageNow = (learner: LearnerState, c: Construction) => { const p = learner.progress[c.id]; return p ? stageOf(p) : 1; };

// ---- typed-answer ReviewPanel (B, C, D steps): auto ok, or variants + diff + self grade + tags --------------------------------------------
export interface TypedReviewProps {
  check: CheckOutcome;
  text: string;
  accepted: string[];
  explain?: ReactNode;
  grade: 0 | 1 | 2 | 3 | null;
  onGrade: (r: 0 | 1 | 2 | 3) => void;
  gradeOptions: GradeOption[];
  tags: string[];
  onTag: (t: string) => void;
  /** After an auto match: ladder stage reached and the next review. */
  after?: { stage: number; pattern: string; next: string } | null;
  doneLabel?: string;
  /** "Не знаю" was pressed: the answer is 0 whatever the text says, no grade to pick. */
  gaveUp?: boolean;
}
export function TypedReview(p: TypedReviewProps) {
  const { check } = p;
  if (check.kind === 'match' && !p.gaveUp) {
    const others = p.accepted.filter((_, i) => i !== check.index);
    return (
      <Block className="rv">
        <BlockBody className="review">
          <Verdict kind="ok">Верно</Verdict>
          <AnswerLine label="Твой ответ · засчитан автоматически" testId="your-answer">{p.text}</AnswerLine>
          {others.length > 0 && <Variants label="Так тоже верно" items={others.slice(0, 4)} />}
          {p.after && (
            <div className="sec" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <LadderDots stage={p.after.stage} now /> {p.after.pattern} · ступень {p.after.stage} из 8 · проверка {p.after.next}
            </div>
          )}
        </BlockBody>
      </Block>
    );
  }
  const closest = (check.kind === 'review' ? check.closest : p.accepted[check.index]) ?? p.accepted[0] ?? '';
  const segs: DiffSegment[] = p.text.trim() ? diffSegments(p.text, closest) : [];
  return (
    <Block className="rv">
      <BlockBody>
        {p.gaveUp ? <Verdict kind="no">Не знаю: ответ не засчитан</Verdict> : <Verdict kind="mid">Не совпало с вариантами</Verdict>}
        <AnswerLine label="Твой ответ · отличия от ближайшего варианта" diff testId="your-answer">{p.text.trim() ? <DiffText segs={segs} /> : <span className="mut">Ответа нет</span>}</AnswerLine>
        <Variants label="Верные варианты" items={p.accepted.slice(0, 5)} numbered />
        {p.explain && <Hint icon="info">{typeof p.explain === 'string' ? shortExplain(p.explain) : p.explain}</Hint>}
        {!p.gaveUp && <GradeBar options={p.gradeOptions} value={p.grade} onPick={p.onGrade} />}
        {!p.gaveUp && (p.grade === null || p.grade < 3) && <ErrorTagPicker tags={SELF_TAGS} value={p.tags} onToggle={p.onTag} />}
      </BlockBody>
    </Block>
  );
}

/** First sentences of a long explanation (up to ~220 characters) for the review hint line. */
export function shortExplain(text: string, max = 220): string {
  if (text.length <= max) return text;
  const parts = text.match(/[^.!?]+[.!?]+(\s|$)/g) ?? [text];
  let out = '';
  for (const s of parts) { if (out && (out + s).length > max) break; out += s; }
  return (out || text.slice(0, max)).trim();
}

/** Tags the checker suggested, limited to the 7 quick tags. */
export const suggestedQuick = (check: CheckOutcome): string[] => (check.kind === 'review' ? check.suggestedTags.filter((t) => SELF_TAGS.some((x) => x.tag === t)) : []);
