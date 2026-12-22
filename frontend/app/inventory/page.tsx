"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";

import { Columns, Legend, Scatter } from "@/components/charts";
import { IconDownload, IconSearch } from "@/components/Icons";
import {
  Button,
  ColumnPicker,
  DataTable,
  EmptyState,
  ErrorBox,
  LoadingRows,
  PageHeader,
  Panel,
  RiskBadge,
  StatusDot,
  StoreSelect,
  Tabs,
} from "@/components/ui";
import { api } from "@/lib/api";
import { cached } from "@/lib/cache";
import { downloadCsv } from "@/lib/csv";
import { FACTOR_LABEL, STATUS_COLOR, STATUS_LABEL, rarity } from "@/lib/format";
import type { FactorName, Status, VehicleSummary } from "@/lib/types";
import { useApi } from "@/lib/useApi";

type Filter = "all" | Status | "at_risk";
const STATUS_RANK: Record<Status, number> = { aging: 2, watch: 1, on_track: 0 };
const OPTIONAL_COLUMNS = [
  { key: "store", label: "Store" },
  { key: "expected", label: "Expected" },
  { key: "gap", label: "Past expected" },
  { key: "unusual", label: "Rarity" },
  { key: "cause", label: "Cause" },
  { key: "recoverable", label: "Recoverable" },
];
const CAUSE_SHORT: Record<FactorName, string> = { photos: "Photos", listing: "Listing", price: "Price", store: "Store" };

export default function InventoryPage() {
  const router = useRouter();
  const [filter, setFilter] = useState<Filter>("all");
  const [store, setStore] = useState("");
  const [q, setQ] = useState("");
  const [hidden, setHidden] = useState<Set<string>>(new Set());

  // Links from insights can carry ?filter=, ?store= or ?q=.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const f = params.get("filter");
    if (f === "aging" || f === "watch" || f === "on_track" || f === "at_risk") setFilter(f);
    setStore(params.get("store") ?? "");
    setQ(params.get("q") ?? "");
  }, []);

  const list = useApi(() => cached("vehicles-all", () => api.vehicles({})), "vehicles");
  const all = useMemo(() => list.data?.vehicles ?? [], [list.data]);
  const inStore = useMemo(() => all.filter((v) => !store || v.store_id === store), [all, store]);

  const rows = useMemo(() => {
    const term = q.trim().toLowerCase();
    return inStore
      .filter((v) => (filter === "all" ? true : filter === "at_risk" ? v.at_risk : v.status === filter))
      .filter((v) => !term || `${v.title} ${v.vin} ${v.store_name}`.toLowerCase().includes(term));
  }, [inStore, filter, q]);

  const count = (f: Filter) => inStore.filter((v) => (f === "all" ? true : f === "at_risk" ? v.at_risk : v.status === f)).length;

  const buckets = useMemo(() => {
    const edges = [0, 10, 20, 30, 40, 50, 60, 75, 90, 120, 999];
    return edges.slice(0, -1).map((lo, i) => {
      const hi = edges[i + 1];
      const inBucket = inStore.filter((v) => v.days_on_lot >= lo && v.days_on_lot < hi);
      const aging = inBucket.filter((v) => v.status === "aging").length;
      return {
        label: hi === 999 ? `${lo}+` : `${lo}–${hi}`,
        value: inBucket.length,
        color: aging > inBucket.length / 2 ? STATUS_COLOR.aging : "var(--chart-1)",
        title: `${inBucket.length} cars on the lot ${lo} to ${hi === 999 ? "more" : hi} days, ${aging} aging`,
      };
    });
  }, [inStore]);

  function exportCsv() {
    downloadCsv(
      "dwellwise-inventory.csv",
      rows.map((v) => ({
        vin: v.vin,
        vehicle: v.title,
        store: v.store_name,
        mileage: v.mileage,
        days_on_lot: v.days_on_lot,
        expected_days: Math.round(v.expected_days),
        days_past_expected: Math.round(v.gap_days),
        status: STATUS_LABEL[v.status],
        at_risk: v.at_risk,
        main_cause: v.top_cause ? FACTOR_LABEL[v.top_cause] : "",
        days_to_win_back: Math.round(v.days_recoverable),
      })),
    );
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Inventory"
        meta={list.data ? `${all.length} vehicles · ranked by days past expected` : "Loading…"}
        actions={
          <Button onClick={exportCsv} disabled={!rows.length}>
            <IconDownload className="h-4 w-4" /> Export CSV
          </Button>
        }
      />

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          title="Days on lot vs expected"
          meta="Click a point to open the vehicle"
          className="xl:col-span-2"
          actions={<Legend items={(["aging", "watch", "on_track"] as Status[]).map((st) => ({ label: STATUS_LABEL[st], color: STATUS_COLOR[st] }))} />}
        >
          {inStore.length ? (
            <Scatter
              points={inStore.map((c) => ({
                id: c.vin,
                x: c.expected_days,
                y: c.days_on_lot,
                color: STATUS_COLOR[c.status],
                label: `${c.title} · ${c.days_on_lot}d on lot · ${Math.round(c.expected_days)}d expected · ${STATUS_LABEL[c.status]}`,
              }))}
              xLabel="Expected days"
              yLabel="Days on lot"
              guides={[
                { slope: 1, label: "1x", color: "var(--ink-3)" },
                { slope: 1.5, label: "1.5x", color: "var(--aging)" },
              ]}
              onSelect={(vin) => router.push(`/vehicle/${vin}`)}
              height={240}
            />
          ) : (
            <div className="skeleton h-[240px]" />
          )}
        </Panel>
        <Panel title="Days on lot" meta="Vehicles per age band">
          {all.length ? <Columns bars={buckets} height={240} yLabel="Vehicles by days on lot" /> : <div className="skeleton h-[240px]" />}
        </Panel>
      </div>

      <section className="glass rounded-xl border border-line">
        <div className="flex items-end justify-between gap-4 px-4">
          <Tabs
            label="Status"
            value={filter}
            onChange={setFilter}
            tabs={[
              { value: "all", label: "All", count: count("all") },
              { value: "aging", label: "Aging", count: count("aging") },
              { value: "watch", label: "Watch", count: count("watch") },
              { value: "on_track", label: "On track", count: count("on_track") },
              { value: "at_risk", label: "At risk", count: count("at_risk") },
            ]}
          />
          <div className="flex items-center gap-2 py-2">
            <label className="flex h-8 w-64 items-center gap-2 rounded-md border border-line px-2 focus-within:border-primary">
              <IconSearch className="h-4 w-4 shrink-0 text-ink-3" />
              <span className="sr-only">Filter by model, year or VIN</span>
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Filter model, year, VIN"
                className="h-full w-full bg-transparent text-sm outline-none"
              />
            </label>
            <StoreSelect value={store} onChange={setStore} />
            <ColumnPicker id="inventory" columns={OPTIONAL_COLUMNS} hidden={hidden} onChange={setHidden} />
          </div>
        </div>
        <div className="border-t border-line">
          {list.error ? (
            <div className="p-4">
              <ErrorBox message={list.error} />
            </div>
          ) : null}
          {list.loading && !list.data ? <LoadingRows /> : null}
          {list.data ? (
            <DataTable<VehicleSummary>
              caption="Vehicles on the lot"
              fixed
              rows={rows}
              rowKey={(v) => v.vin}
              onRowClick={(v) => router.push(`/vehicle/${v.vin}`)}
              initialSort={{ key: "gap", dir: "desc" }}
              pageSize={25}
              hidden={hidden}
              empty={
                <EmptyState
                  title="No vehicles match"
                  hint="Nothing on the lot fits this status, store and search."
                  action={
                    <Button
                      size="sm"
                      onClick={() => {
                        setFilter("all");
                        setStore("");
                        setQ("");
                      }}
                    >
                      Clear filters
                    </Button>
                  }
                />
              }
              columns={[
                {
                  key: "title",
                  label: "Vehicle",
                  sort: (v) => v.title,
                  render: (v) => (
                    <span className="flex min-w-0 items-center gap-2">
                      <Link
                        href={`/vehicle/${v.vin}`}
                        className="truncate font-medium hover:text-primary-fg"
                        onClick={(e) => e.stopPropagation()}
                      >
                        {v.title}
                      </Link>
                      {v.dealer ? <span className="hidden truncate text-xs text-ink-3 xl:inline">{v.dealer}</span> : null}
                      <span className="hidden shrink-0 font-mono text-xs text-ink-3 group-hover:inline">
                        {v.vin}
                      </span>
                    </span>
                  ),
                },
                { key: "store", label: "Store", width: "112px", sort: (v) => v.store_name, render: (v) => <span className="text-ink-2">{v.store_name}</span> },
                { key: "days", label: "On lot", width: "76px", numeric: true, sort: (v) => v.days_on_lot, render: (v) => <span className="font-medium">{v.days_on_lot}</span> },
                {
                  key: "expected",
                  label: "Expected",
                  width: "88px",
                  numeric: true,
                  sort: (v) => v.expected_days,
                  render: (v) => <span className="text-ink-2">{Math.round(v.expected_days)}</span>,
                },
                {
                  key: "gap",
                  label: "Past expected",
                  width: "116px",
                  numeric: true,
                  sort: (v) => v.gap_days,
                  render: (v) => (v.gap_days > 0 ? `+${Math.round(v.gap_days)}` : <span className="text-ink-3">–</span>),
                },
                {
                  key: "unusual",
                  label: "Rarity",
                  width: "76px",
                  numeric: true,
                  sort: (v) => -v.exceedance_pct,
                  render: (v) =>
                    v.status === "on_track" ? (
                      <span className="text-ink-3">–</span>
                    ) : (
                      <span className="text-ink-2" title={`Still unsold this long: ${rarity(v.exceedance_pct)}`}>
                        {Math.round(v.exceedance_pct)}%
                      </span>
                    ),
                },
                {
                  key: "status",
                  label: "Status",
                  width: "152px",
                  sort: (v) => STATUS_RANK[v.status] * 1000 + v.aging_risk_pct,
                  render: (v) => (
                    <span className="flex items-center gap-2">
                      <StatusDot status={v.status} />
                      {v.at_risk ? <RiskBadge pct={v.aging_risk_pct} /> : null}
                    </span>
                  ),
                },
                {
                  key: "cause",
                  label: "Cause",
                  width: "96px",
                  sort: (v) => (v.top_cause ? FACTOR_LABEL[v.top_cause] : "~"),
                  render: (v) => (
                    <span className="text-ink-2" title={v.top_cause ? FACTOR_LABEL[v.top_cause] : undefined}>
                      {v.top_cause ? CAUSE_SHORT[v.top_cause] : "–"}
                    </span>
                  ),
                },
                {
                  key: "recoverable",
                  label: "Recoverable",
                  width: "112px",
                  numeric: true,
                  sort: (v) => v.days_recoverable,
                  render: (v) => (v.days_recoverable >= 1 ? `${Math.round(v.days_recoverable)}d` : <span className="text-ink-3">–</span>),
                },
              ]}
            />
          ) : null}
        </div>
        {list.data ? (
          <p className="border-t border-line px-4 py-2 text-xs text-ink-3">
            {rows.length} of {all.length} · Recoverable counts photo and listing fixes only
          </p>
        ) : null}
      </section>
    </div>
  );
}
