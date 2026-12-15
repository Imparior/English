// Charts of the stats screen: Sparkline, BarChart (minutes per day), LadderBar (stacked 8 stages + legend). Classes: app.css `.spark .chart .cb .ladbar .ladleg`.
import { useLayoutEffect, useRef, useState } from 'react';

/** 62 x 24 line. Fewer than 2 points draws nothing. */
export function Sparkline({ values, w = 62, h = 24 }: { values: number[] | null; w?: number; h?: number }) {
  if (!values || values.length < 2) return <span className="spark" aria-hidden="true" />;
  let mn = Math.min(...values);
  let mx = Math.max(...values);
  const span = Math.max(mx - mn, Math.abs(mx) * 0.2 || 1);
  mn -= (span - (mx - mn)) / 2;
  mx = mn + span;
  const k = (h - 4) / span;
  const pts = values.map((v, i) => `${(i * (w / (values.length - 1))).toFixed(1)},${(h - 2 - (v - mn) * k).toFixed(1)}`).join(' ');
  return <svg className="spark" viewBox={`0 0 ${w} ${h}`} aria-hidden="true"><polyline className="ln" points={pts} strokeLinecap="round" strokeLinejoin="round" /></svg>;
}

/** Width of an element, tracked (charts are drawn at the box's real width). */
function useWidth(initial = 340) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(initial);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const set = () => setW(Math.max(200, Math.round(el.clientWidth)));
    set();
    const ro = new ResizeObserver(set);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

export interface Bar { label: string; value: number; quiet?: boolean }
export function BarChart({ bars, max, ticks, label, height = 150 }: { bars: Bar[]; max: number; ticks: number[]; label: string; height?: number }) {
  const [ref, W] = useWidth();
  const H = height;
  const L = 26;
  const B = 20;
  const T = 6;
  const y = (v: number) => T + (H - T - B) * (1 - v / max);
  const bw = (W - L) / Math.max(1, bars.length);
  return (
    <div ref={ref} role="img" aria-label={label} data-testid="bar-chart">
      <svg className="chart" width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        {ticks.map((t) => (
          <g key={t}><line className="grid" x1={L} x2={W} y1={y(t)} y2={y(t)} /><text className="axis" x={L - 6} y={y(t) + 4} textAnchor="end">{Math.round(t)}</text></g>
        ))}
        {bars.map((b, i) => {
          const h = Math.max(b.value ? 3 : 0, ((H - T - B) * b.value) / max);
          return (
            <g key={i}>
              <rect className={b.quiet ? 'cb q' : 'cb'} x={L + i * bw + bw * 0.18} y={H - B - h} width={bw * 0.64} height={h} rx={2} />
              {b.label && <text className="axis" x={L + i * bw + bw / 2} y={H - 5} textAnchor="middle">{b.label}</text>}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

// grey -> green, as in the mockup
export const LADDER_COLORS = [
  'var(--c3-line2)', 'color-mix(in srgb,var(--c3-mut) 35%,transparent)', 'color-mix(in srgb,var(--c3-mut) 55%,transparent)', 'color-mix(in srgb,var(--c3-mut) 80%,transparent)',
  'var(--c3-chart)', 'color-mix(in srgb,var(--c3-pos) 55%,transparent)', 'color-mix(in srgb,var(--c3-pos) 80%,transparent)', 'var(--c3-pos)',
];
export function LadderBar({ counts, names }: { counts: number[]; names: string[] }) {
  return (
    <>
      <div className="ladbar" role="img" aria-label={counts.map((n, i) => `${names[i]}: ${n}`).join(', ')}>
        {counts.map((n, i) => (n > 0 ? <i key={i} style={{ flex: n, background: LADDER_COLORS[i] }} /> : null))}
      </div>
      <div className="ladleg">{counts.map((n, i) => <span key={i}><i style={{ background: LADDER_COLORS[i] }} />{names[i]}<b>{n}</b></span>)}</div>
    </>
  );
}
