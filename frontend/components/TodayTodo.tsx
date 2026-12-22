"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { EFFORT_LABEL } from "@/lib/format";
import { DONE_KEY, FIX_OWNER, money, useHoldingCost } from "@/lib/settings";
import type { QueueItem } from "@/lib/types";

import { IconCheck } from "./Icons";
import { DataTable } from "./ui";

type Row = QueueItem & { id: string; rank: number };

/** The ten fixes worth doing first, with who does each and what it saves. Ticks are shared with the fix queue. */
export function TodayTodo({ items }: { items: QueueItem[] }) {
  const [cost] = useHoldingCost();
  const [done, setDone] = useState<Set<string>>(new Set());

  useEffect(() => {
    try {
      setDone(new Set(JSON.parse(localStorage.getItem(DONE_KEY) ?? "[]") as string[]));
    } catch {
      // nothing saved yet
    }
  }, []);

  function toggle(id: string) {
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        localStorage.setItem(DONE_KEY, JSON.stringify([...next]));
      } catch {
        // storage blocked
      }
      return next;
    });
  }

  const rows: Row[] = items.map((i, n) => ({ ...i, id: `${i.vin}:${i.key}`, rank: n + 1 }));
  return (
    <DataTable<Row>
      caption="Today's fixes"
      fixed
      compact
      rows={rows}
      rowKey={(r) => r.id}
      rowClassName={(r) => (done.has(r.id) ? "text-ink-3" : "")}
      columns={[
        {
          key: "done",
          label: "",
          width: "40px",
          render: (r) => {
            const isDone = done.has(r.id);
            return (
              <button
                type="button"
                onClick={() => toggle(r.id)}
                aria-pressed={isDone}
                aria-label={isDone ? `Mark not done: ${r.title}` : `Mark done: ${r.title}`}
                className={`flex h-4 w-4 items-center justify-center rounded border ${
                  isDone ? "border-ok bg-ok text-surface-solid" : "border-line-strong hover:border-primary"
                }`}
              >
                {isDone ? <IconCheck className="h-3 w-3" /> : null}
              </button>
            );
          },
        },
        {
          key: "task",
          label: "Task",
          className: "max-w-0",
          render: (r) => (
            <span className={`block truncate ${done.has(r.id) ? "line-through" : ""}`} title={r.title}>
              {r.title}
            </span>
          ),
        },
        {
          key: "vehicle",
          label: "Vehicle",
          width: "164px",
          className: "max-w-0",
          render: (r) => (
            <Link href={`/vehicle/${r.vin}`} className="block truncate font-medium hover:text-primary-fg">
              {r.vehicle}
            </Link>
          ),
        },
        {
          key: "owner",
          label: "Owner",
          width: "132px",
          render: (r) => (
            <span className="text-ink-2" title={`Effort: ${EFFORT_LABEL[r.effort]}`}>
              {FIX_OWNER[r.key] ?? "Sales manager"}
            </span>
          ),
        },
        { key: "days", label: "Days saved", width: "92px", numeric: true, render: (r) => <span className="font-medium">{r.days_saved.toFixed(1)}</span> },
        {
          key: "cost",
          label: "Cost avoided",
          width: "100px",
          numeric: true,
          render: (r) => <span className="text-ok">{money(r.days_saved * cost.perDay, cost.currency)}</span>,
        },
      ]}
    />
  );
}
