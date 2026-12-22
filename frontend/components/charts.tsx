"use client";

// Dependency-free SVG charts. Colours are applied with style={{ fill: "var(--x)" }} so they
// follow the theme. Charts measure their container so text stays at a fixed size.

import { useEffect, useLayoutEffect, useRef, useState } from "react";

export interface Segment {
  key: string;
  label: string;
  value: number;
  color: string;
}

export function niceMax(value: number): number {
  if (value <= 0) return 1;
  const exp = Math.pow(10, Math.floor(Math.log10(value)));
  const f = value / exp;
  const nice = f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10;
  return nice * exp;
}

function isNiceStep(step: number): boolean {
  if (step <= 0) return false;
  const exp = Math.pow(10, Math.floor(Math.log10(step)));
  const f = Math.round((step / exp) * 1000) / 1000;
  return [1, 2, 2.5, 5].includes(f);
}

/** Tick values from 0 to max. Prefers `count` intervals but switches to a nearby count when
 *  that gives round steps (50 → 0, 10, 20… instead of 0, 12.5, 25…). */
export function ticks(max: number, count = 4): number[] {
  const tries = count <= 2 ? [count, 1] : [count, 5, 4, 3, 2];
  const n = tries.find((c) => isNiceStep(max / c)) ?? count;
  const step = max / n;
  return Array.from({ length: n + 1 }, (_, i) => Math.round(i * step * 100) / 100);
}

/** Round step and domain covering [min, max] with about `count` intervals. */
export function niceDomain(min: number, max: number, count = 5): { lo: number; hi: number; ticks: number[] } {
  if (max <= min) max = min + 1;
  const raw = (max - min) / count;
  const exp = Math.pow(10, Math.floor(Math.log10(raw)));
  const f = raw / exp;
  const step = (f <= 1 ? 1 : f <= 2 ? 2 : f <= 5 ? 5 : 10) * exp;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const out: number[] = [];
  for (let t = lo; t <= hi + step / 2; t += step) out.push(Math.round(t * 100) / 100);
  return { lo, hi, ticks: out };
}

const useIso = typeof window === "undefined" ? useEffect : useLayoutEffect;

function useWidth(fallback = 600) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(fallback);
  useIso(() => {
    const el = ref.current;
    if (!el) return;
    setW(el.clientWidth || fallback);
    // Ignore zero readings (hidden, or mid-resize) so a chart never collapses.
    const ro = new ResizeObserver(([e]) => {
      const next = Math.round(e.contentRect.width);
      if (next >= 40) setW(next);
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, [fallback]);
  return [ref, w] as const;
}

const AXIS_TEXT = { fill: "var(--ink-3)", fontSize: 11 } as const;
const GRID = { stroke: "var(--line)" } as const;

/* ---------- HTML charts ---------- */

export function StackedBar({ segments, height = 8 }: { segments: Segment[]; height?: number }) {
  const total = segments.reduce((s, x) => s + Math.max(0, x.value), 0) || 1;
  return (
    <div
      className="flex w-full gap-px overflow-hidden rounded-sm bg-surface-3"
      style={{ height }}
      role="img"
      aria-label={segments.map((s) => `${s.label} ${Math.round((100 * s.value) / total)}%`).join(", ")}
    >
      {segments.map((s) =>
        s.value > 0 ? (
          <div key={s.key} title={`${s.label}: ${Math.round(s.value)}`} style={{ width: `${(100 * s.value) / total}%`, background: s.color }} />
        ) : null,
      )}
    </div>
  );
}

export function Legend({ items }: { items: { label: string; color: string; dashed?: boolean; shape?: "dot" | "line" }[] }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-3">
      {items.map((i) => (
        <li key={i.label} className="flex items-center gap-1.5 whitespace-nowrap">
          {i.shape === "line" ? (
            <span aria-hidden="true" className="w-4 border-t-2" style={{ borderColor: i.color, borderStyle: i.dashed ? "dashed" : "solid" }} />
          ) : (
            <span aria-hidden="true" className="h-2 w-2 rounded-full" style={{ background: i.color }} />
          )}
          {i.label}
        </li>
      ))}
    </ul>
  );
}

/** Labelled horizontal bars: label, bar, value. One hue; the label carries identity. */
export function HBars({
  rows,
  format = (v) => String(Math.round(v)),
  labelWidth = 140,
  color = "var(--chart-1)",
}: {
  rows: { key: string; label: string; value: number; sub?: string; href?: string }[];
  format?: (v: number) => string;
  labelWidth?: number;
  color?: string;
}) {
  const max = Math.max(1e-9, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="grid items-center gap-3 text-sm" style={{ gridTemplateColumns: `${labelWidth}px 1fr auto` }}>
          <span className="truncate text-ink-2" title={r.label}>
            {r.label}
          </span>
          <span className="h-2 rounded-sm bg-surface-3">
            <span className="block h-full rounded-sm" style={{ width: `${Math.max(1, (100 * Math.max(0, r.value)) / max)}%`, background: color }} />
          </span>
          <span className="num min-w-12 text-right">
            {format(r.value)}
            {r.sub ? <span className="ml-1.5 text-xs text-ink-3">{r.sub}</span> : null}
          </span>
        </li>
      ))}
    </ul>
  );
}

/* ---------- Columns ---------- */

export function Columns({
  bars,
  height = 180,
  yLabel,
  format = (v) => String(Math.round(v)),
}: {
  bars: { label: string; value: number; color?: string; title?: string }[];
  height?: number;
  yLabel?: string;
  format?: (v: number) => string;
}) {
  const [ref, W] = useWidth();
  const pad = { l: 32, r: 4, t: 8, b: 22 };
  const max = niceMax(Math.max(...bars.map((b) => b.value), 1));
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const bw = iw / Math.max(1, bars.length);
  const gap = Math.min(6, bw * 0.2);
  const every = Math.ceil(bars.length / Math.max(1, Math.floor(iw / 36)));
  return (
    <div ref={ref} className="w-full">
      <svg width={W} height={height} role="img" aria-label={yLabel ?? "Column chart"} className="block">
        {ticks(max, height < 140 ? 2 : 4).map((t) => {
          const y = pad.t + ih - (t / max) * ih;
          return (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y} y2={y} style={GRID} />
              <text x={pad.l - 6} y={y + 4} textAnchor="end" style={AXIS_TEXT}>
                {format(t)}
              </text>
            </g>
          );
        })}
        {bars.map((b, i) => {
          const h = (b.value / max) * ih;
          const x = pad.l + i * bw + gap / 2;
          return (
            <g key={`${b.label}-${i}`}>
              <rect x={x} y={pad.t + ih - h} width={Math.max(1, bw - gap)} height={Math.max(0, h)} rx={2} style={{ fill: b.color ?? "var(--chart-1)" }}>
                <title>{b.title ?? `${b.label}: ${format(b.value)}`}</title>
              </rect>
              {i % every === 0 ? (
                <text x={x + (bw - gap) / 2} y={height - 6} textAnchor="middle" style={AXIS_TEXT}>
                  {b.label}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ---------- Scatter ---------- */

export interface ScatterPoint {
  id: string;
  x: number;
  y: number;
  color: string;
  label: string;
}

export function Scatter({
  points,
  xLabel,
  yLabel,
  guides = [],
  onSelect,
  height = 300,
}: {
  points: ScatterPoint[];
  xLabel: string;
  yLabel: string;
  guides?: { slope: number; label: string; color: string }[];
  onSelect?: (id: string) => void;
  height?: number;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<ScatterPoint | null>(null);
  const pad = { l: 40, r: 12, t: 8, b: 36 };
  const xs = points.map((p) => p.x);
  // The x axis starts near the data, not at zero, so the points use the full width.
  const xd = niceDomain(xs.length ? Math.min(...xs) : 0, Math.max(...xs, 1), 6);
  const yd = niceDomain(0, Math.max(...points.map((p) => p.y), 1), 6);
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const sx = (v: number) => pad.l + ((v - xd.lo) / (xd.hi - xd.lo)) * iw;
  const sy = (v: number) => pad.t + ih - ((v - yd.lo) / (yd.hi - yd.lo)) * ih;
  const clip = "scatter-clip";
  return (
    <div ref={ref} className="relative w-full">
      <svg width={W} height={height} role="img" aria-label={`${yLabel} against ${xLabel}`} className="block">
        <defs>
          <clipPath id={clip}>
            <rect x={pad.l} y={pad.t} width={iw} height={ih} />
          </clipPath>
        </defs>
        {yd.ticks.map((t) => (
          <g key={`y${t}`}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} style={GRID} />
            <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" style={AXIS_TEXT}>
              {t}
            </text>
          </g>
        ))}
        {xd.ticks.map((t) => (
          <text key={`x${t}`} x={sx(t)} y={pad.t + ih + 16} textAnchor="middle" style={AXIS_TEXT}>
            {t}
          </text>
        ))}
        <text x={pad.l + iw / 2} y={height - 4} textAnchor="middle" style={AXIS_TEXT}>
          {xLabel}
        </text>
        <text x={11} y={pad.t + ih / 2} textAnchor="middle" style={AXIS_TEXT} transform={`rotate(-90 11 ${pad.t + ih / 2})`}>
          {yLabel}
        </text>
        <g clipPath={`url(#${clip})`}>
          {guides.map((g) => (
            <line
              key={g.label}
              x1={sx(xd.lo)}
              y1={sy(xd.lo * g.slope)}
              x2={sx(xd.hi)}
              y2={sy(xd.hi * g.slope)}
              style={{ stroke: g.color, strokeDasharray: "4 4", strokeWidth: 1 }}
            />
          ))}
        </g>
        {guides.map((g) => {
          const xEnd = Math.min(xd.hi, yd.hi / g.slope);
          return (
            <text key={g.label} x={sx(xEnd) - 4} y={sy(xEnd * g.slope) + 14} textAnchor="end" style={{ ...AXIS_TEXT, fill: g.color }}>
              {g.label}
            </text>
          );
        })}
        {points.map((p) => (
          <circle
            key={p.id}
            cx={sx(p.x)}
            cy={sy(p.y)}
            r={hover?.id === p.id ? 5 : 3.5}
            style={{ fill: p.color, fillOpacity: hover && hover.id !== p.id ? 0.45 : 0.85, stroke: "var(--surface)", strokeWidth: 1 }}
            className={onSelect ? "cursor-pointer" : ""}
            onMouseEnter={() => setHover(p)}
            onMouseLeave={() => setHover(null)}
            onClick={onSelect ? () => onSelect(p.id) : undefined}
          >
            <title>{p.label}</title>
          </circle>
        ))}
      </svg>
      {hover ? (
        <div
          className="pointer-events-none absolute z-10 max-w-64 rounded-md border border-line bg-surface-solid px-2 py-1 text-xs text-ink"
          style={{ left: Math.min(sx(hover.x) + 10, W - 260), top: Math.max(0, sy(hover.y) - 30) }}
        >
          {hover.label}
        </div>
      ) : null}
    </div>
  );
}

/* ---------- Lines ---------- */

export interface LineSeries {
  key: string;
  label: string;
  color: string;
  values: [number, number][];
  dashed?: boolean;
  width?: number;
}

export function Lines({
  series,
  xLabel,
  yLabel,
  yMax: yMaxIn,
  yFormat = (v) => String(v),
  markers = [],
  height = 220,
  diagonal = false,
  dots = false,
}: {
  series: LineSeries[];
  xLabel: string;
  yLabel: string;
  yMax?: number;
  yFormat?: (v: number) => string;
  markers?: { x: number; label: string; color: string }[];
  height?: number;
  diagonal?: boolean;
  dots?: boolean;
}) {
  const [ref, W] = useWidth();
  const pad = { l: 40, r: 12, t: 16, b: 36 };
  const allX = series.flatMap((s) => s.values.map((v) => v[0]));
  const allY = series.flatMap((s) => s.values.map((v) => v[1]));
  const xd = niceDomain(0, Math.max(...allX, ...markers.map((m) => m.x), 1), 6);
  const yMax = yMaxIn ?? niceMax(Math.max(...allY, 1));
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const sx = (v: number) => pad.l + (v / xd.hi) * iw;
  const sy = (v: number) => pad.t + ih - (v / yMax) * ih;
  return (
    <div ref={ref} className="w-full">
      <svg width={W} height={height} role="img" aria-label={`${yLabel} by ${xLabel}`} className="block">
        {ticks(yMax).map((t) => (
          <g key={`y${t}`}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} style={GRID} />
            <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" style={AXIS_TEXT}>
              {yFormat(t)}
            </text>
          </g>
        ))}
        {xd.ticks.map((t) => (
          <text key={`x${t}`} x={sx(t)} y={pad.t + ih + 16} textAnchor="middle" style={AXIS_TEXT}>
            {Math.round(t)}
          </text>
        ))}
        <text x={pad.l + iw / 2} y={height - 4} textAnchor="middle" style={AXIS_TEXT}>
          {xLabel}
        </text>
        {diagonal ? (
          <line
            x1={sx(0)}
            y1={sy(0)}
            x2={sx(Math.min(xd.hi, yMax))}
            y2={sy(Math.min(xd.hi, yMax))}
            style={{ stroke: "var(--chart-muted)", strokeDasharray: "4 4" }}
          />
        ) : null}
        {markers.map((m, i) => (
          <g key={m.label}>
            <line x1={sx(m.x)} x2={sx(m.x)} y1={pad.t} y2={pad.t + ih} style={{ stroke: m.color, strokeDasharray: "3 3" }} />
            <text
              x={sx(m.x) + (i % 2 ? -4 : 4)}
              y={pad.t - 4}
              textAnchor={i % 2 ? "end" : "start"}
              style={{ ...AXIS_TEXT, fill: m.color }}
            >
              {m.label}
            </text>
          </g>
        ))}
        {series.map((s) => (
          <path
            key={s.key}
            d={s.values.map(([x, y], i) => `${i ? "L" : "M"}${sx(x).toFixed(1)},${sy(y).toFixed(1)}`).join(" ")}
            style={{
              fill: "none",
              stroke: s.color,
              strokeWidth: s.width ?? 2,
              strokeDasharray: s.dashed ? "5 4" : undefined,
              strokeLinejoin: "round",
            }}
          />
        ))}
        {dots
          ? series.flatMap((s) =>
              s.values.map(([x, y]) => (
                <circle key={`${s.key}-${x}`} cx={sx(x)} cy={sy(y)} r={3.5} style={{ fill: s.color, stroke: "var(--surface)", strokeWidth: 2 }}>
                  <title>{`${xLabel} ${Math.round(x)}: ${yLabel} ${Math.round(y)}`}</title>
                </circle>
              )),
            )
          : null}
      </svg>
    </div>
  );
}

/* ---------- Waterfall ---------- */

export interface WaterfallStep {
  label: string;
  value: number;
  color: string;
  total?: boolean;
}

// Each delta step floats from the running total; total steps stand on the axis.
export function Waterfall({ steps, height = 220 }: { steps: WaterfallStep[]; height?: number }) {
  const [ref, W] = useWidth();
  const pad = { l: 36, r: 4, t: 18, b: 36 };
  let run = 0;
  const bars = steps.map((s) => {
    const start = s.total ? 0 : run;
    const end = s.total ? s.value : run + s.value;
    run = s.total ? s.value : end;
    return { ...s, start: Math.min(start, end), end: Math.max(start, end), delta: s.value };
  });
  const yd = niceDomain(0, Math.max(...bars.map((b) => b.end), 1), 5);
  const max = yd.hi;
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const bw = iw / bars.length;
  const w = Math.min(56, bw * 0.6);
  const sy = (v: number) => pad.t + ih - (v / max) * ih;
  return (
    <div ref={ref} className="w-full">
      <svg
        width={W}
        height={height}
        className="block"
        role="img"
        aria-label={steps.map((s) => `${s.label} ${Math.round(s.value)} days`).join(", ")}
      >
        {yd.ticks.map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} style={GRID} />
            <text x={pad.l - 6} y={sy(t) + 4} textAnchor="end" style={AXIS_TEXT}>
              {t}
            </text>
          </g>
        ))}
        {bars.map((b, i) => {
          const cx = pad.l + i * bw + bw / 2;
          const x = cx - w / 2;
          const words = b.label.split(" ");
          const level = sy(b.total ? b.end : b.delta >= 0 ? b.end : b.start);
          return (
            <g key={b.label}>
              <rect x={x} y={sy(b.end)} width={w} height={Math.max(1.5, sy(b.start) - sy(b.end))} rx={2} style={{ fill: b.color }}>
                <title>{`${b.label}: ${Math.round(b.value)} days`}</title>
              </rect>
              {i < bars.length - 1 ? (
                <line x1={x + w} x2={cx + bw - w / 2} y1={level} y2={level} style={{ stroke: "var(--chart-muted)", strokeDasharray: "2 2" }} />
              ) : null}
              <text x={cx} y={sy(b.end) - 5} textAnchor="middle" style={{ fill: "var(--ink)", fontSize: 11, fontWeight: 600 }}>
                {b.total ? Math.round(b.value) : `${b.delta >= 0 ? "+" : "-"}${Math.abs(Math.round(b.delta))}`}
              </text>
              <text x={cx} y={height - 20} textAnchor="middle" style={AXIS_TEXT}>
                {words.slice(0, words.length > 2 ? 2 : 1).join(" ")}
              </text>
              {words.length > 1 ? (
                <text x={cx} y={height - 6} textAnchor="middle" style={AXIS_TEXT}>
                  {words.slice(words.length > 2 ? 2 : 1).join(" ")}
                </text>
              ) : null}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ---------- Area (with crosshair tooltip) ---------- */

export interface AreaSeries {
  key: string;
  label: string;
  color: string;
  values: number[]; // one value per x step
  dashed?: boolean;
}

export function Area({
  series,
  xLabels,
  height = 240,
  format = (v) => String(Math.round(v)),
  tooltipTitle = (i) => xLabels[i],
}: {
  series: AreaSeries[];
  xLabels: string[];
  height?: number;
  format?: (v: number) => string;
  tooltipTitle?: (i: number) => string;
}) {
  const [ref, W] = useWidth();
  const [hover, setHover] = useState<number | null>(null);
  const n = xLabels.length;
  const pad = { l: 36, r: 12, t: 12, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const yMax = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const sx = (i: number) => pad.l + (n > 1 ? (i / (n - 1)) * iw : 0);
  const sy = (v: number) => pad.t + ih - (v / yMax) * ih;
  const every = Math.max(1, Math.ceil(n / Math.max(2, Math.floor(iw / 64))));
  const gid = `area-${series.map((s) => s.key).join("-")}`;
  return (
    <div ref={ref} className="relative w-full">
      <svg
        width={W}
        height={height}
        role="img"
        aria-label={series.map((s) => s.label).join(" and ")}
        className="block"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(e) => {
          const x = e.clientX - e.currentTarget.getBoundingClientRect().left;
          const i = Math.round(((x - pad.l) / Math.max(1, iw)) * (n - 1));
          setHover(i < 0 || i >= n ? null : i);
        }}
      >
        <defs>
          {series.map((s) => (
            <linearGradient key={s.key} id={`${gid}-${s.key}`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" style={{ stopColor: s.color, stopOpacity: 0.28 }} />
              <stop offset="100%" style={{ stopColor: s.color, stopOpacity: 0 }} />
            </linearGradient>
          ))}
        </defs>
        {ticks(yMax).map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={sy(t)} y2={sy(t)} style={GRID} />
            <text x={pad.l - 8} y={sy(t) + 4} textAnchor="end" style={AXIS_TEXT}>
              {format(t)}
            </text>
          </g>
        ))}
        {xLabels.map((l, i) =>
          i % every === 0 || i === n - 1 ? (
            <text key={l} x={sx(i)} y={height - 8} textAnchor={i === 0 ? "start" : i === n - 1 ? "end" : "middle"} style={AXIS_TEXT}>
              {l}
            </text>
          ) : null,
        )}
        {series.map((s) => {
          const line = s.values.map((v, i) => `${i ? "L" : "M"}${sx(i).toFixed(1)},${sy(v).toFixed(1)}`).join(" ");
          return (
            <g key={s.key}>
              {!s.dashed ? <path d={`${line} L${sx(n - 1)},${sy(0)} L${sx(0)},${sy(0)} Z`} style={{ fill: `url(#${gid}-${s.key})` }} /> : null}
              <path
                d={line}
                style={{ fill: "none", stroke: s.color, strokeWidth: 2, strokeLinejoin: "round", strokeDasharray: s.dashed ? "5 4" : undefined }}
              />
            </g>
          );
        })}
        {hover != null ? (
          <g>
            <line x1={sx(hover)} x2={sx(hover)} y1={pad.t} y2={pad.t + ih} style={{ stroke: "var(--line-strong)" }} />
            {series.map((s) => (
              <circle key={s.key} cx={sx(hover)} cy={sy(s.values[hover])} r={4} style={{ fill: s.color, stroke: "var(--surface-solid)", strokeWidth: 2 }} />
            ))}
          </g>
        ) : null}
      </svg>
      {hover != null ? (
        <div
          className="pointer-events-none absolute top-2 z-10 min-w-40 space-y-1 rounded-md border border-line bg-surface-solid px-3 py-2 text-sm shadow-md"
          style={sx(hover) > W / 2 ? { right: W - sx(hover) + 12 } : { left: sx(hover) + 12 }}
        >
          <p className="text-xs font-medium text-ink-3">{tooltipTitle(hover)}</p>
          {series.map((s) => (
            <p key={s.key} className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: s.color }} />
              <span className="text-ink-2">{s.label}</span>
              <span className="num ml-auto pl-3 font-medium">{format(s.values[hover])}</span>
            </p>
          ))}
        </div>
      ) : null}
    </div>
  );
}
