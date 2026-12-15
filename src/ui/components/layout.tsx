// Shared components, part 2: blocks, rows, headers, board, panes, foot.
import { type ReactNode } from 'react';
import { Icon, type IconName } from '../icons';
import { cx, IconButton, Switch } from './atoms';

// ---- Block: tinted film, CAPS head "NAME · count", quiet action ------------------------------------------------------
export function Block({ head, act, children, className, id }: { head?: ReactNode; act?: { label: string; onClick: () => void }; children?: ReactNode; className?: string; id?: string }) {
  return (
    <section className={cx('blk', className)} id={id}>
      {head != null && (
        <div className="bh">
          <span className="caps">{head}</span>
          {act && <button type="button" className="act" onClick={act.onClick}>{act.label}<Icon name="chev" /></button>}
        </div>
      )}
      {children}
    </section>
  );
}
/** Padded block body. `tight` = no top padding (right under a head). */
export const BlockBody = ({ children, tight, className }: { children: ReactNode; tight?: boolean; className?: string }) => <div className={cx('bb', tight && 'tight', className)}>{children}</div>;
export const Inset = ({ children }: { children: ReactNode }) => <div className="in">{children}</div>;

// ---- Row: lead | title / sub | value / sub | chevron -------------------------------------------------------------------
export interface RowProps {
  lead?: IconName | ReactNode;
  leadAcc?: boolean;
  title: ReactNode;
  sub?: ReactNode;
  value?: ReactNode;
  valueSub?: ReactNode;
  right?: ReactNode;
  onClick?: () => void;
  chev?: boolean;
  current?: boolean;
  dense?: boolean;
  wrap?: boolean;
  dimmed?: boolean;
  /** Renders a switch; the whole row toggles. */
  sw?: boolean;
  testId?: string;
  className?: string;
}
export function Row(p: RowProps) {
  const lead = typeof p.lead === 'string' ? <Icon name={p.lead} /> : p.lead;
  const inner = (
    <>
      {p.lead != null && <span className={cx('lead', p.leadAcc && 'acc')}>{lead}</span>}
      <span className="tx"><span className={cx('t', p.wrap && 'w')}>{p.title}</span>{p.sub != null && p.sub !== '' && <span className="s">{p.sub}</span>}</span>
      {p.right}
      {(p.value != null || p.valueSub != null) && <span className="v">{p.value != null && <b>{p.value}</b>}{p.valueSub != null && <span>{p.valueSub}</span>}</span>}
      {p.sw != null && <Switch on={p.sw} />}
      {(p.chev ?? !!p.onClick) && p.sw == null && <Icon name="chev" className="chev" />}
    </>
  );
  const cls = cx('r', p.dense && 'det', p.dimmed && 'dimmed', p.className);
  return p.onClick
    ? <button type="button" className={cls} onClick={p.onClick} aria-current={p.current ? 'true' : undefined} data-testid={p.testId}>{inner}</button>
    : <div className={cls} aria-current={p.current ? 'true' : undefined} data-testid={p.testId}>{inner}</div>;
}
export const Rows = ({ children }: { children: ReactNode }) => <div className="rows">{children}</div>;

// ---- Headers (TopBar) --------------------------------------------------------------------------------------------------
export function TopRoot({ title, sub, right }: { title: string; sub?: string; right?: ReactNode }) {
  return <header className="top"><h1>{title}</h1>{sub && <span className="sub">{sub}</span>}<span className="sp" />{right}</header>;
}
export function TopBack({ title, sub, right, onBack }: { title: string; sub?: string; right?: ReactNode; onBack: () => void }) {
  return (
    <header className="top has-back"><IconButton name="back" label="Назад" ink onClick={onBack} /><h1>{title}</h1>{sub && <span className="sub">{sub}</span>}<span className="sp" />{right}</header>
  );
}
/** ✕ + progress segments (done muted, current peach) + time left. */
export function SessionBar({ done, total, left, closeLabel = 'Выйти из сессии', onClose }: { done: number; total: number; left?: string; closeLabel?: string; onClose: () => void }) {
  const n = Math.min(total, 40);
  const scale = total > 40 ? total / 40 : 1;
  return (
    <header className="top has-back">
      <IconButton name="close" label={closeLabel} ink onClick={onClose} />
      <div className="prog" role="progressbar" aria-valuenow={done} aria-valuemax={total} aria-label={`Задание ${Math.min(done + 1, total)} из ${total}`}>
        {Array.from({ length: n }, (_, i) => <i key={i} className={i < done / scale ? 'done' : i < (done + 1) / scale ? 'now' : ''} />)}
      </div>
      {left != null && <span className="timer" title="Осталось">{left}</span>}
    </header>
  );
}

// ---- Board (columns of blocks), panes (task | review | queue), foot ---------------------------------------------------------
export const Board = ({ children, enter = true }: { children: ReactNode; enter?: boolean }) => <div className={cx('board', enter && 'enter')}>{children}</div>;

export const ModeHead = ({ mode, name, help }: { mode: string; name: string; help?: ReactNode }) => (
  <div className="modehead"><span className="caps">{mode} · {name}</span>{help && <span className="meta">{help}</span>}</div>
);

/** TaskLayout: split = task | review; wide = task | review | queue. `reviewSplitOnly` hides pane B on the phone (it is the hint panel before the check). */
export function TaskLayout({ head, a, b, c, foot, two, reviewSplitOnly }: { head?: ReactNode; a: ReactNode; b?: ReactNode; c?: ReactNode; foot?: ReactNode; two?: boolean; reviewSplitOnly?: boolean }) {
  return (
    <>
      {head}
      <div className={cx('panes', two && 'two')}>
        <div className="pane pane-a">{a}</div>
        <div className={cx('pane pane-b sticky', reviewSplitOnly && 'only-split')}>{b}</div>
        <div className="pane pane-c">{c}</div>
      </div>
      {foot}
    </>
  );
}
export const Foot = ({ children }: { children: ReactNode }) => <div className="foot"><div className="btns">{children}</div></div>;
export const TaskCard = ({ children }: { children: ReactNode }) => <Block><div className="task-q">{children}</div></Block>;

// ---- FactTiles, WeekStrip, PlanList ----------------------------------------------------------------------------------------
export function FactTiles({ items }: { items: { value: ReactNode; label: string; acc?: boolean }[] }) {
  return <div className="facts">{items.map((f) => <div key={f.label} className="fact"><b className={f.acc ? 'acc' : undefined}>{f.value}</b><span>{f.label}</span></div>)}</div>;
}
export function WeekStrip({ days }: { days: { label: string; state: 'on' | 'today' | 'off' }[] }) {
  return <div className="week">{days.map((d, i) => <span key={i}><i className={d.state === 'off' ? undefined : d.state} />{d.label}</span>)}</div>;
}
export function PlanList({ rows }: { rows: { icon: IconName; name: string; count?: string; minutes: string }[] }) {
  return (
    <div className="plan">
      {rows.map((r) => <div className="pl" key={r.name}><Icon name={r.icon} /><span>{r.name}{r.count && <> <span className="mut">· {r.count}</span></>}</span><b>{r.minutes}</b></div>)}
    </div>
  );
}
