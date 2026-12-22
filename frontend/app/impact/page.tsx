"use client";

import { Legend } from "@/components/charts";
import { HoldingCostControl } from "@/components/HoldingCost";
import { DataTable, ErrorBox, InlineBar, LoadingPage, MetricStrip, PageHeader, Panel } from "@/components/ui";
import { STORE_OPTIONS } from "@/components/ui";
import { api } from "@/lib/api";
import { money, useHoldingCost } from "@/lib/settings";
import type { ImpactGroup } from "@/lib/types";
import { useApi } from "@/lib/useApi";

const STORE_NAME = Object.fromEntries(STORE_OPTIONS.map((s) => [s.id, s.name]));
const BODY = (b: string) => (b === "suv" ? "SUV" : b[0].toUpperCase() + b.slice(1));
const d = (v: number | null) => (v == null ? "–" : v.toFixed(1));

function groupColumns<T extends ImpactGroup>(first: { key: string; label: string; render: (r: T) => React.ReactNode }) {
  return [
    { ...first, sort: undefined },
    { key: "met", label: "Met", numeric: true, sort: (r: T) => r.met_count, render: (r: T) => r.met_count.toLocaleString("en-US") },
    { key: "not", label: "Not met", numeric: true, sort: (r: T) => r.not_met_count, render: (r: T) => r.not_met_count.toLocaleString("en-US") },
    { key: "mm", label: "Median met", numeric: true, sort: (r: T) => r.met_median_days ?? 0, render: (r: T) => `${d(r.met_median_days)}d` },
    { key: "nm", label: "Median not", numeric: true, sort: (r: T) => r.not_met_median_days ?? 0, render: (r: T) => `${d(r.not_met_median_days)}d` },
    {
      key: "faster",
      label: "Faster",
      numeric: true,
      sort: (r: T) => r.matched_days_faster ?? -999,
      render: (r: T) =>
        r.matched_days_faster == null ? (
          <span className="text-ink-3">Too few to compare</span>
        ) : (
          <span className={`font-medium ${r.matched_days_faster > 0 ? "text-ok" : ""}`}>
            {r.matched_days_faster > 0 ? "−" : "+"}
            {Math.abs(r.matched_days_faster).toFixed(1)}d
            <span className="ml-1.5 text-xs text-ink-3">{r.matched_pct_faster != null ? `${Math.abs(r.matched_pct_faster).toFixed(0)}%` : ""}</span>
          </span>
        ),
    },
  ];
}

export default function ImpactPage() {
  const res = useApi(() => api.impact(), "impact");
  const [cost] = useHoldingCost();
  if (res.error) return <ErrorBox message={res.error} />;
  if (!res.data) return <LoadingPage />;
  const m = res.data;
  const o = m.overall;
  const faster = o.matched_days_faster ?? 0;

  const levers: (ImpactGroup & { name: string })[] = [
    { name: "Photos and listing both", ...m.overall },
    { name: `Photos only (score ≥ ${m.standard.photo_score})`, ...m.photos_only },
    { name: `Listing only (completeness ≥ ${m.standard.completeness_score})`, ...m.listing_only },
  ];
  const maxBand = Math.max(1, ...m.distribution.flatMap((b) => [b.met_pct, b.not_met_pct]));

  return (
    <div className="space-y-4">
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            Impact
            {m.synthetic ? (
              <span className="inline-flex h-5 items-center rounded border border-watch px-1.5 text-xs font-medium text-watch">Synthetic data</span>
            ) : null}
          </span>
        }
        meta={`${m.sold_cars.toLocaleString("en-US")} sold cars listed ${m.period[0]} to ${m.period[1]} · listings that met the standard vs those that did not`}
        actions={<HoldingCostControl />}
      />

      <MetricStrip
        items={[
          {
            label: "Sold faster when the standard was met",
            value: `${faster.toFixed(1)} days`,
            tone: faster > 0 ? "ok" : "default",
            sub: o.matched_pct_faster != null ? `${o.matched_pct_faster.toFixed(0)}% faster · same model, same store` : undefined,
          },
          { label: "Median days to sell", value: `${d(o.met_median_days)} vs ${d(o.not_met_median_days)}`, sub: "Met vs not met, all cars" },
          {
            label: "Holding cost saved per car",
            value: money(Math.max(0, faster) * cost.perDay, cost.currency),
            tone: "ok",
            sub: `At ${money(cost.perDay, cost.currency)} per car per day`,
          },
          {
            label: "Cars compared",
            value: m.sold_cars.toLocaleString("en-US"),
            sub: `${o.met_count.toLocaleString("en-US")} met · ${o.not_met_count.toLocaleString("en-US")} not · ${o.matched_groups} model×store groups`,
          },
        ]}
      />

      <Panel title="Which part of the standard matters" meta="Faster = like for like, same model and store · price is not part of the standard" flush>
        <DataTable<ImpactGroup & { name: string }>
          caption="Effect of each part of the listing standard"
          rows={levers}
          rowKey={(r) => r.name}
          columns={groupColumns<ImpactGroup & { name: string }>({
            key: "name",
            label: "Standard",
            render: (r) => <span className="font-medium">{r.name}</span>,
          })}
        />
      </Panel>

      <div className="grid gap-4 xl:grid-cols-5">
        <Panel
          title="Days to sell"
          meta="Share of each group"
          className="xl:col-span-2"
          actions={
            <Legend
              items={[
                { label: "Met", color: "var(--chart-1)" },
                { label: "Not met", color: "var(--chart-muted)" },
              ]}
            />
          }
        >
          <table className="w-full text-sm">
            <caption className="sr-only">Days to sell distribution for cars that met and did not meet the standard</caption>
            <thead>
              <tr className="text-xs text-ink-3">
                <th scope="col" className="pb-1 text-left font-medium">Days</th>
                <th scope="col" className="pb-1 text-left font-medium">Met / not met</th>
                <th scope="col" className="pb-1 text-right font-medium">Met</th>
                <th scope="col" className="pb-1 text-right font-medium">Not</th>
              </tr>
            </thead>
            <tbody>
              {m.distribution.map((b) => (
                <tr key={b.label}>
                  <td className="num w-16 py-1 text-ink-2">{b.label}</td>
                  <td className="py-1">
                    <span className="flex flex-col gap-0.5">
                      <InlineBar value={b.met_pct} max={maxBand} width={180} />
                      <InlineBar value={b.not_met_pct} max={maxBand} color="var(--chart-muted)" width={180} />
                    </span>
                  </td>
                  <td className="num w-14 py-1 text-right">{b.met_pct.toFixed(0)}%</td>
                  <td className="num w-14 py-1 text-right text-ink-3">{b.not_met_pct.toFixed(0)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Panel>

        <Panel title="By store" className="xl:col-span-3" flush>
          <DataTable
            caption="Effect by store"
            rows={m.by_store}
            rowKey={(r) => r.store_id}
            columns={groupColumns<ImpactGroup & { store_id: string }>({ key: "store", label: "Store", render: (r) => <span className="font-medium">{STORE_NAME[r.store_id] ?? r.store_id}</span> })}
          />
        </Panel>
      </div>

      <Panel title="By body type" flush>
        <DataTable
          caption="Effect by body type"
          rows={m.by_body}
          rowKey={(r) => r.body_type}
          columns={groupColumns<ImpactGroup & { body_type: string }>({ key: "body", label: "Body type", render: (r) => <span className="font-medium">{BODY(r.body_type)}</span> })}
        />
        <p className="border-t border-line px-4 py-2 text-xs text-ink-3">
          {m.note} Standard: photo score ≥ {m.standard.photo_score} and listing completeness ≥ {m.standard.completeness_score}.
          {m.synthetic ? " Figures come from the synthetic sample data until you import your own inventory." : ""}
        </p>
      </Panel>
    </div>
  );
}
