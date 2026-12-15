// Shared components, part 5: task pieces (meaning blocks, word tiles, construction card, review panel parts, audio, pickers).
import { type ReactNode } from 'react';
import type { Block as MeaningBlock } from '../../content';
import { Icon, type IconName } from '../icons';
import { Button, Chip, Chips, LadderDots, Pattern, Segmented, cx } from './atoms';
import { Block, BlockBody, Inset } from './layout';

// ---- MeaningBlocks (A, E): tap the block you did not understand --------------------------------------------------------------
export function MeaningBlocks({ blocks, marked, onToggle, showRu = 'marked', disabled }: {
  blocks: MeaningBlock[]; marked: ReadonlySet<number>; onToggle?: (i: number) => void; showRu?: 'marked' | 'all' | 'none'; disabled?: boolean;
}) {
  return (
    <div className="mbs">
      {blocks.map((b, i) => (
        <button key={i} type="button" className="mb" aria-pressed={marked.has(i)} disabled={disabled} onClick={() => onToggle?.(i)}>
          {b.en}
          {(showRu === 'all' || (showRu === 'marked' && marked.has(i))) && <span className="ru">{b.ru}</span>}
        </button>
      ))}
    </div>
  );
}

// ---- WordTiles (C): slot + pool; tap moves a tile, tap in the slot returns it -----------------------------------------------------
export function WordTiles({ pool, placed, onPlace, onReturn, disabled }: { pool: { id: number; word: string }[]; placed: number[]; onPlace: (id: number) => void; onReturn: (id: number) => void; disabled?: boolean }) {
  const byId = new Map(pool.map((t) => [t.id, t]));
  return (
    <>
      <div className="slot" aria-label="Твоя фраза" data-testid="slot">
        {placed.map((id) => <button key={id} type="button" className="tile" disabled={disabled} onClick={() => onReturn(id)}>{byId.get(id)?.word}</button>)}
      </div>
      <div className="tiles" data-testid="tiles">
        {pool.map((t) => <button key={t.id} type="button" className={cx('tile', placed.includes(t.id) && 'used')} disabled={disabled} onClick={() => onPlace(t.id)}>{t.word}</button>)}
      </div>
    </>
  );
}

// ---- ConstructionCard / HintPanel ---------------------------------------------------------------------------------------------------
export function ConstructionCard({ head = 'Конструкция', pattern, meaningRu, explainRu, stage, stageName, example, className }: {
  head?: string; pattern: string; meaningRu: string; explainRu?: string; stage?: number; stageName?: string; example?: { en: string; ru: string }; className?: string;
}) {
  return (
    <Block head={head.toUpperCase()} className={className}>
      <BlockBody tight>
        <Pattern pattern={pattern} />
        <p className="ru">{meaningRu}</p>
        {explainRu && <p className="sec">{explainRu}</p>}
        {example && <Inset><p style={{ fontWeight: 500 }}>{example.en}</p><p className="sec">{example.ru}</p></Inset>}
        {stage != null && <div className="sec" style={{ display: 'flex', alignItems: 'center', gap: 8 }}><LadderDots stage={stage} now /> Ступень {stage} из 8{stageName && <> · {stageName}</>}</div>}
      </BlockBody>
    </Block>
  );
}

/** Hidden until asked; opening is logged as a hint (the attempt carries it). */
export function HintPanel({ shown, onShow, children }: { shown: boolean; onShow: () => void; children: ReactNode }) {
  if (shown) return <>{children}</>;
  return (
    <Block head="ПОДСКАЗКА">
      <BlockBody tight>
        <p className="sec">Скрыта, чтобы проверка была честной. Если откроешь, попытка засчитается с подсказкой.</p>
        <div className="btns" style={{ maxWidth: 260 }}><Button size="m" icon="bulb" onClick={onShow}>Показать подсказку</Button></div>
      </BlockBody>
    </Block>
  );
}

// ---- ReviewPanel parts --------------------------------------------------------------------------------------------------------------
export function Verdict({ kind, children, icon, testId }: { kind: 'ok' | 'mid' | 'no'; children: ReactNode; icon?: IconName; testId?: string }) {
  const ic = icon ?? (kind === 'ok' ? 'check' : kind === 'mid' ? 'tilde' : 'x');
  return <div className={cx('verdict', kind)} data-testid={testId}><span className="ic"><Icon name={ic} /></span>{children}</div>;
}
export const AnswerLine = ({ label, children, diff, testId }: { label: string; children: ReactNode; diff?: boolean; testId?: string }) => (
  <div className="ans"><span className="lab">{label}</span><span className={cx('txt', diff && 'diff')} data-testid={testId}>{children}</span></div>
);
export type DiffSeg = { kind: 'same' | 'del' | 'ins'; text: string };
export function DiffText({ segs }: { segs: readonly DiffSeg[] }) {
  return <>{segs.map((s, i) => <span key={i}>{i > 0 && ' '}{s.kind === 'del' ? <del>{s.text}</del> : s.kind === 'ins' ? <ins>{s.text}</ins> : s.text}</span>)}</>;
}
export function Variants({ items, label, numbered }: { items: string[]; label: string; numbered?: boolean }) {
  return (
    <div className="ans"><span className="lab">{label}</span>
      <div className="variants" data-testid="variants">{items.map((v, i) => <div className="vr" key={i}>{numbered && <span className="meta">{i + 1}</span>}<span>{v}</span></div>)}</div>
    </div>
  );
}

/** `grade` is the index of the button (0 Неверно .. 3 Верно); the engine result behind it is `selfResult(grade)`. */
export interface GradeOption { grade: 0 | 1 | 2 | 3; label: string; next: string }
export function GradeBar({ options, value, onPick }: { options: GradeOption[]; value: number | null; onPick: (r: 0 | 1 | 2 | 3) => void }) {
  return (
    <div className="ans">
      <span className="lab">Оцени сам</span>
      <div className="grade" role="group" aria-label="Оценка">
        {options.map((o) => <button key={o.grade} type="button" aria-pressed={value === o.grade} onClick={() => onPick(o.grade)}>{o.label}<small>{o.next}</small></button>)}
      </div>
    </div>
  );
}

export function ErrorTagPicker({ tags, value, onToggle }: { tags: { tag: string; ru: string }[]; value: string[]; onToggle: (tag: string) => void }) {
  return (
    <div className="ans"><span className="lab">Что не так · можно несколько</span>
      <Chips>{tags.map((t) => <Chip key={t.tag} on={value.includes(t.tag)} onClick={() => onToggle(t.tag)}>{t.ru}</Chip>)}</Chips>
    </div>
  );
}

// ---- Audio: BigPlay, speed, count --------------------------------------------------------------------------------------------------------
export function BigPlay({ playing, onClick, primary = true, label = 'Слушать' }: { playing: boolean; onClick: () => void; primary?: boolean; label?: string }) {
  return <button type="button" className={cx('play xl', primary && 'p')} aria-label={playing ? 'Остановить' : label} onClick={onClick}><Icon name={playing ? 'pause' : 'play'} /></button>;
}

export const RATE_ITEMS = [0.6, 0.75, 0.9, 1, 1.15].map((r) => ({ value: String(r), label: String(r).replace('.', ',') }));
export function SpeedPicker({ rate, onChange }: { rate: number; onChange: (r: number) => void }) {
  return <Segmented items={RATE_ITEMS} value={String(rate)} onChange={(v) => onChange(Number(v))} label="Скорость" name="speed" />;
}

export const MINUTE_ITEMS = [{ value: '5', label: '5' }, { value: '10', label: '10' }, { value: '20', label: '20' }, { value: '30', label: '30' }, { value: '60', label: '60' }, { value: 'unlimited', label: '∞', aria: 'Без лимита' }];
export const THEME_ITEMS = [{ value: 'light', label: 'Светлая' }, { value: 'dark', label: 'Тёмная' }, { value: 'auto', label: 'Авто' }] as const;
