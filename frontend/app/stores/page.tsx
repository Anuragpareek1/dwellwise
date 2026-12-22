"use client";

import { useMemo } from "react";

import { HBars, Legend, StackedBar } from "@/components/charts";
import { DataTable, ErrorBox, LoadingPage, MetricStrip, PageHeader, Panel, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { cached } from "@/lib/cache";
import { FACTOR_LABEL, STATUS_COLOR, STATUS_LABEL } from "@/lib/format";
import type { FactorName, StoreSummary } from "@/lib/types";
import { useApi } from "@/lib/useApi";

const FACTORS: FactorName[] = ["photos", "listing", "price", "store"];
const BODIES = ["sedan", "suv", "truck", "wagon"];
const BODY_LABEL: Record<string, string> = { sedan: "Sedans", suv: "SUVs", truck: "Trucks", wagon: "Wagons" };

export default function StoresPage() {
  const stores = useApi(() => api.stores(), "stores");
  const vehicles = useApi(() => cached("vehicles-all", () => api.vehicles({})), "vehicles");

  const heat = useMemo(() => {
    const cars = vehicles.data?.vehicles ?? [];
    const cell = new Map<string, { n: number; gap: number; aging: number }>();
    for (const v of cars) {
      const k = `${v.store_id}:${v.body_type}`;
      const c = cell.get(k) ?? { n: 0, gap: 0, aging: 0 };
      c.n += 1;
      c.gap += Math.max(0, v.gap_days);
      c.aging += v.status === "aging" ? 1 : 0;
      cell.set(k, c);
    }
    return cell;
  }, [vehicles.data]);
  const maxGap = Math.max(1, ...[...heat.values()].map((c) => (c.n ? c.gap / c.n : 0)));

  if (stores.error) return <ErrorBox message={stores.error} />;
  if (!stores.data) return <LoadingPage />;
  const all = stores.data;
  const total = all.reduce((a, s) => a + s.on_lot, 0);
  const aging = all.reduce((a, s) => a + s.aging, 0);
  const worst = [...all].sort((a, b) => b.aging / Math.max(1, b.on_lot) - a.aging / Math.max(1, a.on_lot))[0];
  const groupCause = FACTORS.map((f) => ({ key: f, label: FACTOR_LABEL[f], value: all.reduce((sum, s) => sum + s.cause_days[f], 0) }));
  const causeTotal = groupCause.reduce((a, c) => a + c.value, 0) || 1;

  return (
    <div className="space-y-4">
      <PageHeader title="Stores" meta="Where cars age, why, and which stores suit which body types" />

      <MetricStrip
        items={[
          { label: "Stores", value: all.length },
          { label: "Vehicles on lot", value: total },
          { label: "Aging", value: aging, tone: "aging", sub: `${Math.round((100 * aging) / Math.max(1, total))}% of all lots` },
          { label: "Highest aging share", value: worst.name, sub: `${Math.round((100 * worst.aging) / Math.max(1, worst.on_lot))}% aging` },
        ]}
      />

      <Panel
        title="Stores"
        flush
        actions={<Legend items={(["on_track", "watch", "aging"] as const).map((s) => ({ label: STATUS_LABEL[s], color: STATUS_COLOR[s] }))} />}
      >
        <DataTable<StoreSummary>
          caption="Stores"
          rows={all}
          rowKey={(s) => s.store_id}
          initialSort={{ key: "share", dir: "desc" }}
          columns={[
            {
              key: "name",
              label: "Store",
              sort: (s) => s.name,
              render: (s) => (
                <span>
                  <span className="font-medium">{s.name}</span> <span className="ml-1 text-xs text-ink-3">{s.store_id}</span>
                </span>
              ),
            },
            { key: "on_lot", label: "On lot", numeric: true, sort: (s) => s.on_lot, render: (s) => s.on_lot },
            { key: "aging", label: "Aging", numeric: true, sort: (s) => s.aging, render: (s) => s.aging },
            {
              key: "share",
              label: "Aging %",
              numeric: true,
              sort: (s) => s.aging / Math.max(1, s.on_lot),
              render: (s) => <span className="font-medium">{Math.round((100 * s.aging) / Math.max(1, s.on_lot))}%</span>,
            },
            { key: "watch", label: "Watch", numeric: true, sort: (s) => s.watch, render: (s) => s.watch },
            { key: "risk", label: "At risk", numeric: true, sort: (s) => s.at_risk, render: (s) => s.at_risk },
            {
              key: "gap",
              label: "Avg past expected",
              numeric: true,
              sort: (s) => s.avg_gap_days,
              render: (s) => `${s.avg_gap_days.toFixed(1)}d`,
            },
            {
              key: "mix",
              label: "Status mix",
              width: "160px",
              render: (s) => (
                <StackedBar
                  height={6}
                  segments={[
                    { key: "on_track", label: "On track", value: s.on_lot - s.aging - s.watch, color: STATUS_COLOR.on_track },
                    { key: "watch", label: "Watch", value: s.watch, color: STATUS_COLOR.watch },
                    { key: "aging", label: "Aging", value: s.aging, color: STATUS_COLOR.aging },
                  ]}
                />
              ),
            },
            { key: "cause", label: "Top cause", sort: (s) => s.top_cause_label ?? "", render: (s) => <span className="text-ink-2">{s.top_cause_label ?? "–"}</span> },
            ...FACTORS.map((f) => ({
              key: `c-${f}`,
              label: FACTOR_LABEL[f].split(" ")[0],
              numeric: true,
              sort: (s: StoreSummary) => s.cause_days[f],
              render: (s: StoreSummary) => <span className="text-ink-2">{Math.round(s.cause_days[f])}</span>,
            })),
          ]}
        />
        <p className="border-t border-line px-4 py-2 text-xs text-ink-3">Photo, Listing, Price and Store columns are extra days on Watch and Aging cars by cause.</p>
      </Panel>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel title="Store fit by body type" meta="Avg days past expected · count" className="xl:col-span-3" flush>
          {vehicles.data ? (
            <div className="overflow-x-auto">
            <table className="dt">
              <caption className="sr-only">Average days past expected by store and body type</caption>
              <thead>
                <tr>
                  <th scope="col">Store</th>
                  {BODIES.map((b) => (
                    <th key={b} scope="col" className="r">
                      {BODY_LABEL[b]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {all.map((s) => (
                  <tr key={s.store_id}>
                    <td className="font-medium">{s.name}</td>
                    {BODIES.map((b) => {
                      const c = heat.get(`${s.store_id}:${b}`);
                      const avg = c && c.n ? c.gap / c.n : 0;
                      const alpha = Math.round((avg / maxGap) * 28);
                      return (
                        <td
                          key={b}
                          className="r num"
                          style={{ background: c ? `color-mix(in srgb, var(--aging) ${alpha}%, transparent)` : undefined }}
                          title={c ? `${c.n} cars, ${c.aging} aging` : "No cars"}
                        >
                          {c ? (
                            <>
                              <span className="font-medium">+{Math.round(avg)}d</span>
                              <span className="ml-1.5 text-xs text-ink-3">{c.n}</span>
                            </>
                          ) : (
                            <span className="text-ink-3">–</span>
                          )}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          ) : (
            <Skeleton className="m-4 h-40" />
          )}
        </Panel>
        <Panel title="Group cause mix" meta="All stores" className="xl:col-span-2">
          <HBars
            labelWidth={164}
            rows={groupCause}
            format={(v) => `${Math.round(v).toLocaleString("en-US")}d`}
          />
          <p className="mt-3 text-xs text-ink-3">
            {groupCause.map((c) => `${c.label} ${Math.round((100 * c.value) / causeTotal)}%`).join(" · ")}
          </p>
        </Panel>
      </div>
    </div>
  );
}
