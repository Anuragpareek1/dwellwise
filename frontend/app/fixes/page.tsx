"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { IconCheck, IconDownload } from "@/components/Icons";
import {
  Button,
  DataTable,
  EmptyState,
  ErrorBox,
  LoadingRows,
  MetricStrip,
  PageHeader,
  Segmented,
  StatusDot,
  StoreSelect,
  Tabs,
} from "@/components/ui";
import { api } from "@/lib/api";
import { downloadCsv } from "@/lib/csv";
import { EFFORT_LABEL, FACTOR_LABEL } from "@/lib/format";
import type { Effort, FactorName, QueueItem } from "@/lib/types";
import { useApi } from "@/lib/useApi";

const DONE_KEY = "dw-fixes-done";
type FactorFilter = "all" | FactorName;
type EffortFilter = "all" | Effort;
type Row = QueueItem & { rank: number; id: string };
const EFFORT_RANK: Record<Effort, number> = { low: 0, medium: 1, high: 2 };

export default function FixQueuePage() {
  const [store, setStore] = useState("");
  const [factor, setFactor] = useState<FactorFilter>("all");
  const [effort, setEffort] = useState<EffortFilter>("all");
  const [done, setDone] = useState<Set<string>>(new Set());

  useEffect(() => {
    const p = new URLSearchParams(window.location.search);
    const f = p.get("factor");
    if (f === "photos" || f === "listing" || f === "store") setFactor(f);
    const e = p.get("effort");
    if (e === "low" || e === "medium" || e === "high") setEffort(e);
    setStore(p.get("store") ?? "");
    try {
      setDone(new Set(JSON.parse(localStorage.getItem(DONE_KEY) ?? "[]") as string[]));
    } catch {
      // nothing saved yet
    }
  }, []);

  const queue = useApi(() => api.fixes({ store: store || undefined, limit: "300" }), `q-${store}`);
  const ranked: Row[] = useMemo(
    () => (queue.data?.items ?? []).map((i, n) => ({ ...i, rank: n + 1, id: `${i.vin}:${i.key}` })),
    [queue.data],
  );
  const byEffort = useMemo(() => ranked.filter((i) => effort === "all" || i.effort === effort), [ranked, effort]);
  const items = useMemo(() => byEffort.filter((i) => factor === "all" || i.factor === factor), [byEffort, factor]);
  const factorCount = (f: FactorFilter) => byEffort.filter((i) => f === "all" || i.factor === f).length;

  const doneItems = items.filter((i) => done.has(i.id));
  const daysDone = doneItems.reduce((s, i) => s + i.days_saved, 0);
  const daysAll = items.reduce((s, i) => s + i.days_saved, 0);

  function toggle(key: string) {
    setDone((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      try {
        localStorage.setItem(DONE_KEY, JSON.stringify([...next]));
      } catch {
        // storage full or blocked: keep the state for this visit
      }
      return next;
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Fix queue"
        meta="Non-price fixes ranked by days saved for the effort · progress is saved in this browser"
        actions={
          <Button
            disabled={!items.length}
            onClick={() =>
              downloadCsv(
                "dwellwise-fix-plan.csv",
                items.map((i, n) => ({
                  rank: n + 1,
                  fix: i.title,
                  vehicle: i.vehicle,
                  vin: i.vin,
                  store: i.store_id,
                  cause: FACTOR_LABEL[i.factor],
                  effort: EFFORT_LABEL[i.effort],
                  days_saved: i.days_saved,
                  done: done.has(i.id),
                })),
              )
            }
          >
            <IconDownload className="h-4 w-4" /> Export CSV
          </Button>
        }
      />

      <MetricStrip
        items={[
          { label: "Fixes in view", value: items.length },
          { label: "Done", value: `${doneItems.length} / ${items.length}`, tone: doneItems.length ? "ok" : "default" },
          { label: "Days saved by done fixes", value: Math.round(daysDone).toLocaleString("en-US"), tone: daysDone ? "ok" : "default" },
          { label: "Days in view", value: Math.round(daysAll).toLocaleString("en-US"), sub: "Each fix counted on its own" },
        ]}
      />

      <section className="glass rounded-xl border border-line">
        <div className="flex items-end justify-between gap-4 px-4">
          <Tabs
            label="Cause"
            value={factor}
            onChange={setFactor}
            tabs={[
              { value: "all", label: "All", count: factorCount("all") },
              { value: "photos", label: "Photos", count: factorCount("photos") },
              { value: "listing", label: "Listing", count: factorCount("listing") },
              { value: "store", label: "Store", count: factorCount("store") },
            ]}
          />
          <div className="flex items-center gap-2 py-2">
            <Segmented
              label="Effort"
              value={effort}
              onChange={setEffort}
              options={[
                { value: "all", label: "Any effort" },
                { value: "low", label: "Quick" },
                { value: "medium", label: "Some work" },
                { value: "high", label: "Big move" },
              ]}
            />
            <StoreSelect value={store} onChange={setStore} />
          </div>
        </div>
        <div className="border-t border-line">
          {queue.error ? (
            <div className="p-4">
              <ErrorBox message={queue.error} />
            </div>
          ) : null}
          {queue.loading && !queue.data ? <LoadingRows /> : null}
          {queue.data ? (
            <DataTable<Row>
              caption="Fix queue"
              fixed
              rows={items}
              rowKey={(r) => r.id}
              pageSize={25}
              rowClassName={(r) => (done.has(r.id) ? "text-ink-3" : "")}
              empty={
                <EmptyState
                  title="No fixes match these filters"
                  hint="Every car fitting this cause, effort and store is already at best practice."
                  action={
                    <Button
                      size="sm"
                      onClick={() => {
                        setFactor("all");
                        setEffort("all");
                        setStore("");
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              }
              columns={[
                {
                  key: "done",
                  label: "",
                  width: "44px",
                  render: (r) => {
                    const isDone = done.has(r.id);
                    return (
                      <button
                        type="button"
                        onClick={() => toggle(r.id)}
                        aria-pressed={isDone}
                        aria-label={isDone ? `Mark not done: ${r.title}` : `Mark done: ${r.title}`}
                        className={`flex h-4 w-4 items-center justify-center rounded border ${
                          isDone ? "border-ok bg-ok text-surface" : "border-line-strong hover:border-primary"
                        }`}
                      >
                        {isDone ? <IconCheck className="h-3 w-3" /> : null}
                      </button>
                    );
                  },
                },
                { key: "rank", label: "#", numeric: true, width: "52px", sort: (r) => r.rank, render: (r) => <span className="text-ink-3">{r.rank}</span> },
                {
                  key: "fix",
                  label: "Fix",
                  sort: (r) => r.title,
                  className: "max-w-0",
                  render: (r) => (
                    <span className={`block truncate ${done.has(r.id) ? "line-through" : ""}`} title={r.title}>
                      {r.title}
                    </span>
                  ),
                },
                {
                  key: "vehicle",
                  width: "180px",
                  label: "Vehicle",
                  sort: (r) => r.vehicle,
                  render: (r) => (
                    <Link href={`/vehicle/${r.vin}`} className="block truncate font-medium hover:text-primary-fg" title={r.vehicle}>
                      {r.vehicle}
                    </Link>
                  ),
                },
                { key: "store", width: "60px", label: "Store", sort: (r) => r.store_id, render: (r) => <span className="text-ink-2">{r.store_id}</span> },
                { key: "lot", width: "80px", label: "On lot", numeric: true, sort: (r) => r.days_on_lot, render: (r) => r.days_on_lot },
                { key: "status", width: "100px", label: "Status", sort: (r) => r.status, render: (r) => <StatusDot status={r.status} /> },
                { key: "cause", width: "148px", label: "Cause", sort: (r) => r.factor, render: (r) => <span className="text-ink-2">{FACTOR_LABEL[r.factor]}</span> },
                { key: "effort", width: "92px", label: "Effort", sort: (r) => EFFORT_RANK[r.effort], render: (r) => <span className="text-ink-2">{EFFORT_LABEL[r.effort]}</span> },
                {
                  key: "saved",
                  width: "96px",
                  label: "Days saved",
                  numeric: true,
                  sort: (r) => r.days_saved,
                  render: (r) => <span className="font-medium">−{r.days_saved.toFixed(1)}</span>,
                },
              ]}
            />
          ) : null}
        </div>
        <p className="border-t border-line px-4 py-2 text-xs text-ink-3">
          Fixes on the same car overlap; open the car to see the combined effect.
        </p>
      </section>
    </div>
  );
}
