// Pieces the voice trainers (F, G, H) share: the take block (player + measurements + what was not measured), targets switches, grade block, recording helpers.
import type { ReactNode } from 'react';
import type { LearnerState, Task } from '../../../engine';
import { type SelfGrade, gradeOptions } from '../../../session';
import type { AnalysisSummary } from '../../../storage';
import { SELF_TAGS } from '../../../session';
import type { Attempt } from '../../../engine';
import { AudioPlayer, Block, BlockBody, ErrorTagPicker, GradeBar, Hint, MeasureGrid, NotMeasuredList, Row, Rows } from '../../components';
import { FLAG_RU, measurementsOf, mmss, notMeasuredRows } from '../../voice/format';
import type { useVoiceTake } from '../../voice/use-take';
import { skillOf } from './shared';

export type VoiceTake = ReturnType<typeof useVoiceTake>;

/** 1-based count of attempts of this construction x mode so far + 1 (same rule as TaskScreen.save). */
export const attemptNoOf = (attempts: Attempt[], task: Task) => attempts.filter((a) => a.constructionId === task.constructionId && a.mode === task.mode).length + 1;

export function TakeBlock({ vt, mode, hasOwnReference }: { vt: VoiceTake; mode: 'F' | 'G' | 'H'; hasOwnReference?: boolean }) {
  const t = vt.take;
  if (!t) return null;
  const s: AnalysisSummary | null = vt.summary;
  return (
    <>
      <Block head={`ТВОЯ ЗАПИСЬ · ${mmss(t.durationMs)}`}>
        <BlockBody tight>
          <AudioPlayer src={vt.url} durationMs={t.durationMs} />
          {vt.busy && <p className="sec" data-testid="analysing">Анализ записи…</p>}
          {vt.analysisError && <Hint icon="warn">Не удалось проанализировать запись: {vt.analysisError}. Её всё равно можно оценить и сохранить.</Hint>}
          {s && s.flags.map((f) => <Hint key={f} icon="warn">{FLAG_RU[f] ?? f}</Hint>)}
          {s && <MeasureGrid items={measurementsOf(s, mode, t.durationMs)} />}
        </BlockBody>
      </Block>
      {s && <Block head="НЕ ИЗМЕРЕНО"><NotMeasuredList rows={notMeasuredRows(s, mode, !!hasOwnReference)} /></Block>}
    </>
  );
}

/** Target constructions as switches: the learner marks what he used (his own mark, not a check). */
export function TargetsBlock({ head, items, used, onToggle, hint }: { head: string; items: { id: string; title: string; sub?: string }[]; used: ReadonlySet<string>; onToggle: (id: string) => void; hint?: ReactNode }) {
  return (
    <Block head={head}>
      <Rows>{items.map((t) => <Row key={t.id} title={t.title} sub={t.sub ?? 'Отметь сам'} sw={used.has(t.id)} onClick={() => onToggle(t.id)} testId={`target-${t.id}`} />)}</Rows>
      {hint && <BlockBody>{hint}</BlockBody>}
    </Block>
  );
}

export function GradeBlock({ learner, task, hints, grade, onGrade, tags, onTag, withTags }: {
  learner: LearnerState; task: Task; hints: number; grade: SelfGrade | null; onGrade: (r: SelfGrade) => void; tags?: string[]; onTag?: (t: string) => void; withTags?: boolean;
}) {
  return (
    <Block head="ОЦЕНИ САМ">
      <BlockBody tight>
        <GradeBar options={gradeOptions(skillOf(learner, task), task, hints, Date.now())} value={grade} onPick={onGrade} />
        {withTags && (grade === null || grade < 3) && tags && onTag && <ErrorTagPicker tags={SELF_TAGS} value={tags} onToggle={onTag} />}
      </BlockBody>
    </Block>
  );
}

/** Energy contour of an analysis -> 0..1 bars (n bars). */
export function waveBars(energyDbfs: number[], n = 64): number[] {
  if (!energyDbfs.length) return [];
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i * energyDbfs.length) / n), b = Math.max(a + 1, Math.floor(((i + 1) * energyDbfs.length) / n));
    const m = Math.max(...energyDbfs.slice(a, b));
    out.push(Math.min(1, Math.max(0.04, (m + 70) / 60)));
  }
  return out;
}
