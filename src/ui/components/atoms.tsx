// Shared components, part 1: atoms. Names and classes follow design/mockup/SCREENS.md "Component catalog".
import { type ButtonHTMLAttributes, type ReactNode, useLayoutEffect, useRef } from 'react';
import { Icon, type IconName } from '../icons';

export const cx = (...a: (string | false | null | undefined)[]) => a.filter(Boolean).join(' ');

// ---- Button: 40 radius 12; primary `p` = peach; `q` quiet; `d` danger; sizes `m` 32, `s` 28 ----------------------------
export interface ButtonProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'className'> {
  kind?: 'p' | 'q' | 'd';
  size?: 'm' | 's';
  icon?: IconName;
  /** Icon only (48 wide); `label` names it for assistive tech. */
  iconOnly?: boolean;
  full?: boolean;
  className?: string;
}
export function Button({ kind, size, icon, iconOnly, full, className, children, type = 'button', ...rest }: ButtonProps) {
  return (
    <button type={type} className={cx('btn', kind, size, iconOnly && 'icon', full && 'w', className)} {...rest}>
      {icon && <Icon name={icon} />}
      {children != null && children !== false && <span>{children}</span>}
    </button>
  );
}
export const Buttons = ({ children, wrap, col, style }: { children: ReactNode; wrap?: boolean; col?: boolean; style?: React.CSSProperties }) => (
  <div className={cx('btns', wrap && 'wrap', col && 'col')} style={style}>{children}</div>
);

/** Bare glyph button (headers). */
export function IconButton({ name, label, onClick, ink, className }: { name: IconName; label: string; onClick?: () => void; ink?: boolean; className?: string }) {
  return <button type="button" className={cx('ib', ink && 'ink', className)} aria-label={label} title={label} onClick={onClick}><Icon name={name} /></button>;
}

// ---- Segmented: recessed well + sliding bubble. TimePicker, SpeedPicker, ThemePicker are instances ------------------
export interface SegItem<T extends string> { value: T; label: ReactNode; aria?: string }
export function Segmented<T extends string>({ items, value, onChange, large, label, name }: {
  items: SegItem<T>[]; value: T; onChange: (v: T) => void; large?: boolean; label?: string; name?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const place = () => {
      const el = ref.current;
      if (!el) return;
      const b = el.querySelector<HTMLElement>('button[aria-pressed="true"]');
      const bub = el.querySelector<HTMLElement>('.bub');
      if (!b || !bub) { if (bub) bub.style.opacity = '0'; return; }
      bub.style.opacity = '1'; bub.style.width = `${b.offsetWidth}px`; bub.style.transform = `translateX(${b.offsetLeft}px)`;
    };
    place();
    const ro = new ResizeObserver(place);
    if (ref.current) ro.observe(ref.current);
    void document.fonts?.ready.then(place);
    return () => ro.disconnect();
  }, [value, items.length]);
  return (
    <div ref={ref} className={cx('seg', large && 'lg')} role="group" aria-label={label} data-seg={name}>
      <i className="bub" />
      {items.map((it) => (
        <button key={it.value} type="button" aria-pressed={it.value === value} aria-label={it.aria} data-v={it.value} onClick={() => onChange(it.value)}>{it.label}</button>
      ))}
    </div>
  );
}

/** ONE capsule of filter picks (not separate chips). */
export function Capsule<T extends string>({ items, value, onChange, name }: { items: SegItem<T>[]; value: T; onChange: (v: T) => void; name?: string }) {
  return (
    <div className="capsule" role="group" data-capsule={name}>
      <div className="capsule-in">
        {items.map((it) => <button key={it.value} type="button" aria-pressed={it.value === value} onClick={() => onChange(it.value)}>{it.label}</button>)}
      </div>
    </div>
  );
}

// ---- Chip: toggle = filled plaque -------------------------------------------------------------------------------
export function Chip({ on, onClick, count, small, readOnly, children }: { on?: boolean; onClick?: () => void; count?: number; small?: boolean; readOnly?: boolean; children: ReactNode }) {
  return (
    <button type="button" className={cx('chip', small && 'sm')} aria-pressed={!!on} onClick={onClick} disabled={readOnly}>
      {children}{count != null && <> <small>{count}</small></>}
    </button>
  );
}
export const Chips = ({ children }: { children: ReactNode }) => <div className="chips">{children}</div>;

// ---- StatusWord: 7 px dot + coloured word, never a pill ---------------------------------------------------------------
export function StatusWord({ kind, children }: { kind: 'pos' | 'neg' | 'acc' | 'mut'; children: ReactNode }) {
  return <span className={cx('st', kind)}><i className="dot" />{children}</span>;
}

export const Switch = ({ on }: { on: boolean }) => <span className={cx('sw', on && 'on')} aria-hidden="true" />;

// ---- Field --------------------------------------------------------------------------------------------------------------
type FieldProps = { value: string; onChange?: (v: string) => void; placeholder?: string; rows?: number; readOnly?: boolean; autoFocus?: boolean; label?: string; onFirstInput?: () => void; testId?: string; spellCheck?: boolean };
export function Field({ value, onChange, placeholder, rows = 2, readOnly, autoFocus, label, onFirstInput, testId, spellCheck }: FieldProps) {
  return (
    <textarea
      className="field" rows={rows} value={value} readOnly={readOnly} placeholder={placeholder} autoFocus={autoFocus} aria-label={label ?? placeholder}
      data-testid={testId} spellCheck={spellCheck ?? false} autoCapitalize="sentences" autoCorrect="off"
      onChange={(e) => { if (!value && e.target.value) onFirstInput?.(); onChange?.(e.target.value); }}
    />
  );
}

export function SearchField({ value, onChange, placeholder = 'Поиск' }: { value: string; onChange: (v: string) => void; placeholder?: string }) {
  return (
    <label className="search"><Icon name="search" /><input className="ghost" style={{ flex: 1, minWidth: 0, outline: 0 }} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} /></label>
  );
}

// ---- Hint line, Pattern, LadderDots ------------------------------------------------------------------------------------
export const Hint = ({ icon = 'bulb', children, className }: { icon?: IconName; children: ReactNode; className?: string }) => (
  <div className={cx('hint', className)}><Icon name={icon} /><span>{children}</span></div>
);

/** "used to" + slot chip "+ V": keyword in accent, slot muted. Splits the pattern at its first "+" or "/" slot. */
export function Pattern({ pattern }: { pattern: string }) {
  const m = pattern.match(/^(.*?)\s*(\+\s*.*)$/);
  const [k, v] = m ? [m[1], m[2]] : [pattern, ''];
  return <span className="pattern"><span className="k">{k}</span>{v && <span className="v">{v}</span>}</span>;
}

/** 8 squares, the passed ones muted, the current one peach. `stage` = stage number 1..8 (level + 1). */
export function LadderDots({ stage, now }: { stage: number; now?: boolean }) {
  return (
    <span className="lad" title={`Ступень ${stage} из 8`}>
      {Array.from({ length: 8 }, (_, i) => <i key={i} className={i < stage ? (i === stage - 1 && now ? 'now' : 'on') : ''} />)}
    </span>
  );
}
