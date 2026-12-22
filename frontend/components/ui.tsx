"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { STATUS_LABEL } from "@/lib/format";
import type { Status } from "@/lib/types";

/* ---------- Page structure ---------- */

export function PageHeader({
  title,
  meta,
  actions,
  crumb,
}: {
  title: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  crumb?: React.ReactNode;
}) {
  return (
    <header className="mb-4">
      {crumb ? <div className="mb-1 text-xs text-ink-3">{crumb}</div> : null}
      <div className="flex items-center justify-between gap-4">
        <div className="flex min-w-0 items-center gap-3">
          <h1 className="truncate whitespace-nowrap text-xl font-semibold tracking-[-0.01em]">{title}</h1>
        </div>
        {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
      </div>
      {meta ? <div className="mt-0.5 truncate text-xs text-ink-3">{meta}</div> : null}
    </header>
  );
}

export function Panel({
  title,
  meta,
  actions,
  children,
  className = "",
  flush = false,
  id,
}: {
  title?: React.ReactNode;
  meta?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  flush?: boolean;
  id?: string;
}) {
  return (
    <section id={id} className={`glass min-w-0 rounded-xl border border-line ${className}`}>
      {title ? (
        <div className="flex h-10 items-center justify-between gap-3 border-b border-line px-4">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="whitespace-nowrap text-sm font-semibold">{title}</h2>
            {meta ? <span className="truncate text-xs text-ink-3">{meta}</span> : null}
          </div>
          {actions ? <div className="flex shrink-0 items-center gap-2">{actions}</div> : null}
        </div>
      ) : null}
      <div className={flush ? "" : "p-4"}>{children}</div>
    </section>
  );
}

const TONE = {
  default: "text-ink",
  aging: "text-aging",
  watch: "text-watch",
  ok: "text-ok",
};

export interface Metric {
  label: string;
  value: React.ReactNode;
  sub?: React.ReactNode;
  tone?: keyof typeof TONE;
}

/** One bordered strip of numbers, divided by hairlines. Not a card per number. */
export function MetricStrip({ items, className = "" }: { items: Metric[]; className?: string }) {
  return (
    <dl
      className={`glass grid divide-x divide-line rounded-xl border border-line ${className}`}
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` }}
    >
      {items.map((m) => (
        <div key={m.label} className="min-w-0 px-4 py-3">
          <dt className="truncate text-xs text-ink-3">{m.label}</dt>
          <dd className={`num mt-1 truncate text-xl font-semibold leading-7 ${TONE[m.tone ?? "default"]}`}>{m.value}</dd>
          {m.sub ? <dd className="truncate text-xs text-ink-3">{m.sub}</dd> : null}
        </div>
      ))}
    </dl>
  );
}

/* ---------- Status ---------- */

const DOT: Record<Status, string> = { aging: "bg-aging", watch: "bg-watch", on_track: "bg-ok" };

/** Status as a coloured dot plus the word, never colour alone. */
export function StatusDot({ status }: { status: Status }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm text-ink-2">
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${DOT[status]}`} />
      {STATUS_LABEL[status]}
    </span>
  );
}

/** Kept for existing imports and tests. */
export const StatusPill = StatusDot;

export function RiskBadge({ pct }: { pct?: number }) {
  return (
    <span
      title="Chance that, as listed, the car is still unsold when it would turn Aging"
      className="inline-flex h-5 items-center whitespace-nowrap rounded border border-line px-1.5 text-xs font-medium text-aging"
    >
      {pct === undefined ? "At risk" : `Risk ${Math.round(pct)}%`}
    </span>
  );
}

/* ---------- Controls ---------- */

export function Tabs<T extends string>({
  tabs,
  value,
  onChange,
  label,
}: {
  tabs: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="tablist" aria-label={label} className="flex items-end gap-4 border-b border-line">
      {tabs.map((t) => {
        const on = t.value === value;
        return (
          <button
            key={t.value}
            role="tab"
            type="button"
            aria-selected={on}
            onClick={() => onChange(t.value)}
            className={`-mb-px flex h-9 items-center gap-1.5 whitespace-nowrap border-b-2 text-sm font-medium transition-colors ${
              on ? "border-primary text-ink" : "border-transparent text-ink-3 hover:text-ink"
            }`}
          >
            {t.label}
            {t.count !== undefined ? <span className="num text-xs text-ink-3">{t.count}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Segmented<T extends string>({
  options,
  value,
  onChange,
  label,
}: {
  options: { value: T; label: string; count?: number }[];
  value: T;
  onChange: (v: T) => void;
  label: string;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex h-8 shrink-0 rounded-md border border-line bg-surface p-0.5">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={`flex items-center gap-1 whitespace-nowrap rounded px-2.5 text-xs font-medium transition-colors ${
            value === o.value ? "bg-surface-3 text-ink" : "text-ink-3 hover:text-ink"
          }`}
        >
          {o.label}
          {o.count !== undefined ? <span className="num text-ink-3">{o.count}</span> : null}
        </button>
      ))}
    </div>
  );
}

const BUTTON = {
  primary: "bg-primary text-on-primary hover:bg-primary-hover border border-transparent",
  secondary: "border border-line bg-surface text-ink hover:bg-surface-2 hover:border-line-strong",
  ghost: "border border-transparent text-ink-2 hover:bg-surface-2 hover:text-ink",
};
const SIZE = { md: "h-8 px-3", sm: "h-7 px-2" };

export function Button({
  children,
  onClick,
  variant = "secondary",
  size = "md",
  disabled,
  type = "button",
  href,
  title,
}: {
  children: React.ReactNode;
  onClick?: () => void;
  variant?: keyof typeof BUTTON;
  size?: keyof typeof SIZE;
  disabled?: boolean;
  type?: "button" | "submit";
  href?: string;
  title?: string;
}) {
  const cls = `inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-sm font-medium transition-colors disabled:pointer-events-none disabled:opacity-50 ${BUTTON[variant]} ${SIZE[size]}`;
  if (href)
    return (
      <Link href={href} className={cls} title={title}>
        {children}
      </Link>
    );
  return (
    <button type={type} onClick={onClick} disabled={disabled} className={cls} title={title}>
      {children}
    </button>
  );
}

export const STORE_OPTIONS = [
  { id: "", name: "All stores" },
  { id: "S1", name: "Downtown" },
  { id: "S2", name: "Airport Road" },
  { id: "S3", name: "Lakeside" },
  { id: "S4", name: "Valley" },
];

export function StoreSelect({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <label className="shrink-0">
      <span className="sr-only">Store</span>
      <select value={value} onChange={(e) => onChange(e.target.value)} className="field pr-6">
        {STORE_OPTIONS.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </label>
  );
}

/* ---------- Feedback ---------- */

export function Skeleton({ className = "h-4 w-full" }: { className?: string }) {
  return <div className={`skeleton ${className}`} aria-hidden="true" />;
}

export function LoadingRows({ rows = 8 }: { rows?: number }) {
  return (
    <div role="status" aria-label="Loading" className="divide-y divide-line">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="flex h-11 items-center gap-4 px-4">
          <Skeleton className="h-3 w-48" />
          <Skeleton className="h-3 flex-1" />
          <Skeleton className="h-3 w-16" />
        </div>
      ))}
    </div>
  );
}

export function LoadingPage() {
  return (
    <div role="status" aria-label="Loading" className="space-y-4">
      <Skeleton className="h-6 w-56" />
      <Skeleton className="h-[74px] w-full rounded-md" />
      <div className="grid grid-cols-3 gap-4">
        <Skeleton className="col-span-2 h-72 rounded-md" />
        <Skeleton className="h-72 rounded-md" />
      </div>
    </div>
  );
}

export function ErrorBox({ message }: { message: string }) {
  return (
    <div role="alert" className="rounded-md border border-line bg-surface px-4 py-3 text-sm">
      <span className="font-medium text-aging">Request failed.</span> <span className="text-ink-2">{message}</span>
    </div>
  );
}

export function EmptyState({
  title,
  hint,
  icon,
  action,
}: {
  title: string;
  hint?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-6 py-12 text-center">
      <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-3">
        {icon ?? (
          <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth={1.6} aria-hidden="true">
            <circle cx="11" cy="11" r="6" />
            <path d="M20 20l-4.5-4.5" />
          </svg>
        )}
      </span>
      <p className="text-sm font-medium">{title}</p>
      {hint ? <p className="mt-1 max-w-sm text-sm text-ink-3">{hint}</p> : null}
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

/** One KPI as its own glass card: label, large value, change badge, one line of context. */
export function StatCard({
  label,
  value,
  tone = "default",
  badge,
  badgeTone = "default",
  sub,
  progress,
  href,
}: {
  label: string;
  value: React.ReactNode;
  tone?: keyof typeof TONE;
  badge?: string;
  badgeTone?: keyof typeof TONE;
  sub?: React.ReactNode;
  /** 0–1, drawn as a thin bar under the value. */
  progress?: { value: number; color?: string; label?: string };
  href?: string;
}) {
  const body = (
    <>
      <p className="truncate text-sm text-ink-2">{label}</p>
      <div className="mt-2 flex min-w-0 items-center gap-2">
        <p className={`num truncate text-[28px] font-semibold leading-9 tracking-[-0.02em] ${TONE[tone]}`}>{value}</p>
        {badge ? (
          <span className={`num shrink-0 rounded-md border border-line bg-surface-solid px-1.5 py-0.5 text-xs font-medium ${TONE[badgeTone]}`}>
            {badge}
          </span>
        ) : null}
      </div>
      {progress ? (
        <div className="mt-3" title={progress.label}>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-3">
            <div
              className="h-full rounded-full"
              style={{ width: `${Math.max(0, Math.min(1, progress.value)) * 100}%`, background: progress.color ?? "var(--chart-1)" }}
            />
          </div>
        </div>
      ) : null}
      {sub ? <p className="mt-2 truncate text-xs text-ink-3">{sub}</p> : null}
    </>
  );
  const cls = "glass block min-w-0 rounded-xl border border-line p-5";
  return href ? (
    <Link href={href} className={`${cls} transition-colors hover:border-line-strong`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

/* ---------- Data table ---------- */

export interface Column<T> {
  key: string;
  label: string;
  /** Numbers are right-aligned. */
  numeric?: boolean;
  sort?: (row: T) => number | string;
  render: (row: T) => React.ReactNode;
  width?: string;
  className?: string;
}

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  onRowClick,
  initialSort,
  maxHeight,
  empty,
  caption,
  compact = false,
  fixed = false,
  rowClassName,
  pageSize,
  hidden,
}: {
  columns: Column<T>[];
  rows: T[];
  rowKey: (row: T) => string;
  onRowClick?: (row: T) => void;
  initialSort?: { key: string; dir: "asc" | "desc" };
  maxHeight?: string;
  empty?: React.ReactNode;
  caption: string;
  compact?: boolean;
  /** Fixed layout: columns without a width share what is left. */
  fixed?: boolean;
  rowClassName?: (row: T) => string;
  /** Show this many rows per page with a footer pager. Omit to show every row. */
  pageSize?: number;
  /** Columns to hide (by key), for a column picker. */
  hidden?: Set<string>;
}) {
  const [sort, setSort] = useState(initialSort ?? null);
  const [page, setPage] = useState(0);
  const sorted = useMemo(() => {
    const col = sort && columns.find((c) => c.key === sort.key);
    if (!col?.sort || !sort) return rows;
    const get = col.sort;
    const dir = sort.dir === "asc" ? 1 : -1;
    return [...rows].sort((a, b) => {
      const x = get(a);
      const y = get(b);
      return (typeof x === "string" ? x.localeCompare(String(y)) : x - (y as number)) * dir;
    });
  }, [rows, sort, columns]);

  const pages = pageSize ? Math.max(1, Math.ceil(sorted.length / pageSize)) : 1;
  const current = Math.min(page, pages - 1);
  const shown = pageSize ? sorted.slice(current * pageSize, (current + 1) * pageSize) : sorted;
  useEffect(() => setPage(0), [rows.length, sort]);
  if (hidden?.size) columns = columns.filter((c) => !hidden.has(c.key));

  function toggle(c: Column<T>) {
    if (!c.sort) return;
    setSort((s) =>
      s?.key === c.key ? { key: c.key, dir: s.dir === "desc" ? "asc" : "desc" } : { key: c.key, dir: c.numeric ? "desc" : "asc" },
    );
  }

  return (
    <div className="overflow-auto" style={maxHeight ? { maxHeight } : undefined}>
      <table className={`dt ${compact ? "compact" : ""} ${fixed ? "table-fixed" : ""}`}>
        <caption className="sr-only">{caption}</caption>
        <colgroup>
          {columns.map((c) => (
            <col key={c.key} style={c.width ? { width: c.width } : undefined} />
          ))}
        </colgroup>
        <thead>
          <tr>
            {columns.map((c) => {
              const active = sort?.key === c.key;
              return (
                <th
                  key={c.key}
                  scope="col"
                  className={c.numeric ? "r" : ""}
                  aria-sort={active ? (sort?.dir === "asc" ? "ascending" : "descending") : undefined}
                >
                  {c.sort ? (
                    <button
                      type="button"
                      onClick={() => toggle(c)}
                      className={`inline-flex items-center gap-1 whitespace-nowrap hover:text-ink ${active ? "text-ink" : ""}`}
                    >
                      {c.label}
                      <span aria-hidden="true" className={`text-[10px] ${active ? "" : "opacity-0"}`}>
                        {sort?.dir === "asc" && active ? "▲" : "▼"}
                      </span>
                    </button>
                  ) : (
                    c.label
                  )}
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {shown.map((row) => (
            <tr
              key={rowKey(row)}
              className={`group ${onRowClick ? "cursor-pointer" : ""} ${rowClassName?.(row) ?? ""}`}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
            >
              {columns.map((c) => (
                <td key={c.key} className={`${c.numeric ? "r num" : ""} ${c.className ?? ""}`}>
                  {c.render(row)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length === 0 ? (empty ?? <EmptyState title="Nothing to show" />) : null}
      {pageSize && rows.length > pageSize ? (
        <div className="flex h-11 items-center gap-2 border-t border-line px-4 text-sm text-ink-3">
          <span className="num">
            {current * pageSize + 1}–{Math.min(sorted.length, (current + 1) * pageSize)} of {sorted.length}
          </span>
          <span className="num ml-auto mr-2">
            Page {current + 1} of {pages}
          </span>
          {[
            { label: "First page", glyph: "«", to: 0, off: current === 0 },
            { label: "Previous page", glyph: "‹", to: current - 1, off: current === 0 },
            { label: "Next page", glyph: "›", to: current + 1, off: current >= pages - 1 },
            { label: "Last page", glyph: "»", to: pages - 1, off: current >= pages - 1 },
          ].map((b) => (
            <button
              key={b.label}
              type="button"
              aria-label={b.label}
              disabled={b.off}
              onClick={() => setPage(b.to)}
              className="flex h-7 w-7 items-center justify-center rounded-md border border-line bg-surface-solid text-ink-2 hover:border-line-strong disabled:opacity-40"
            >
              {b.glyph}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

/** A thin horizontal bar for inline magnitudes in tables and lists. */
export function InlineBar({ value, max, color = "var(--chart-1)", width = 64 }: { value: number; max: number; color?: string; width?: number }) {
  const pct = max > 0 ? Math.max(0, Math.min(100, (value / max) * 100)) : 0;
  return (
    <span className="inline-block h-1.5 shrink-0 rounded-sm bg-surface-3 align-middle" style={{ width }} aria-hidden="true">
      <span className="block h-full rounded-sm" style={{ width: `${pct}%`, background: color }} />
    </span>
  );
}

/** "Columns" dropdown: show or hide table columns. Remembered per table in this browser. */
export function ColumnPicker({
  id,
  columns,
  hidden,
  onChange,
}: {
  id: string;
  columns: { key: string; label: string }[];
  hidden: Set<string>;
  onChange: (next: Set<string>) => void;
}) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(`dw-cols-${id}`) ?? "null") as string[] | null;
      if (saved) onChange(new Set(saved));
    } catch {
      // nothing saved
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  function toggle(key: string) {
    const next = new Set(hidden);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    try {
      localStorage.setItem(`dw-cols-${id}`, JSON.stringify([...next]));
    } catch {
      // storage blocked
    }
    onChange(next);
  }
  return (
    <div className="relative" onBlur={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setOpen(false)}>
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface-solid px-3 text-sm text-ink-2 hover:border-line-strong"
      >
        Columns
        {hidden.size ? <span className="num text-xs text-ink-3">{columns.length - hidden.size}/{columns.length}</span> : null}
      </button>
      {open ? (
        <div className="absolute right-0 top-full z-40 mt-1 w-48 rounded-md border border-line bg-surface-solid p-1 shadow-lg">
          {columns.map((c) => (
            <label key={c.key} className="flex h-8 cursor-pointer items-center gap-2 rounded px-2 text-sm hover:bg-surface-2">
              <input type="checkbox" checked={!hidden.has(c.key)} onChange={() => toggle(c.key)} className="accent-[var(--primary)]" />
              {c.label}
            </label>
          ))}
        </div>
      ) : null}
    </div>
  );
}
