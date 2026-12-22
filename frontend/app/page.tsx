"use client";

import { useRouter } from "next/navigation";
import { useMemo } from "react";

import { AskBox } from "@/components/AskBox";
import { Area, HBars, Legend, StackedBar } from "@/components/charts";
import { HoldingCostControl } from "@/components/HoldingCost";
import { InsightList } from "@/components/InsightList";
import { TodayTodo } from "@/components/TodayTodo";
import {
  Button,
  DataTable,
  ErrorBox,
  PageHeader,
  Panel,
  Skeleton,
  StatCard,
} from "@/components/ui";
import { api } from "@/lib/api";
import { cached } from "@/lib/cache";
import { STATUS_COLOR, shortDate } from "@/lib/format";
import { money, useHoldingCost } from "@/lib/settings";
import type { StoreSummary } from "@/lib/types";
import { useApi } from "@/lib/useApi";


export default function OverviewPage() {
  const router = useRouter();
  const [cost] = useHoldingCost();
  const summary = useApi(() => cached("summary", () => api.summary()), "summary");
  const vehicles = useApi(() => cached("vehicles-all", () => api.vehicles({})), "vehicles");
  const insights = useApi(() => api.insights(), "insights");
  const queue = useApi(() => api.fixes({ limit: "10" }), "queue10");
  const stores = useApi(() => api.stores(), "stores");
  const curve = useApi(() => api.outlook(30), "outlook30");

  const s = summary.data;
  const cars = useMemo(() => vehicles.data?.vehicles ?? [], [vehicles.data]);
  const outlook14 = s?.outlook.find((o) => o.horizon_days === 14);
  const causeTotal = (s?.cause_mix ?? []).reduce((a, c) => a + c.days, 0) || 1;
  const daysPastExpected = useMemo(() => cars.reduce((a, c) => a + Math.max(0, c.gap_days), 0), [cars]);
  const todayDays = (queue.data?.items ?? []).reduce((a, i) => a + i.days_saved, 0);

  return (
    <div className="space-y-4">
      <PageHeader
        title="Overview"
        meta={s ? `${s.on_lot} vehicles · avg ${Math.round(s.avg_days_on_lot)} days on lot · ${s.at_risk} at risk · as of ${shortDate(s.as_of_date)}${s.lot_source === "kaggle" ? " · real Kaggle listings, 4 Dallas-area dealers" : s.synthetic ? " · synthetic sample data" : ""}` : "Loading…"}
        actions={
          <>
            <HoldingCostControl />
            <Button href="/fixes">Open fix queue</Button>
            <Button href="/check" variant="primary">
              Check a car from a photo
            </Button>
          </>
        }
      />

      {summary.error ? <ErrorBox message={summary.error} /> : null}
      {s && cars.length ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <StatCard
            label="Aging now"
            value={`${s.aging} cars`}
            tone="aging"
            badge={outlook14 ? `+${Math.round(outlook14.expected_new_aging)} in 14d` : undefined}
            badgeTone="aging"
            sub={`${money(s.aging * cost.perDay, cost.currency)} a day to hold`}
            href="/inventory"
          />
          <StatCard
            label="Holding cost past expected"
            value={money(daysPastExpected * cost.perDay, cost.currency)}
            badge={`${Math.round(daysPastExpected).toLocaleString("en-US")} car-days`}
            sub="Days beyond each car's expected sell time"
          />
          <StatCard
            label="Avoidable with quick fixes"
            value={money(s.days_recoverable * cost.perDay, cost.currency)}
            tone="ok"
            badge={`${s.days_recoverable.toLocaleString("en-US")} days`}
            badgeTone="ok"
            sub="Photo, listing and store fixes"
            href="/fixes"
          />
          <StatCard
            label="Turning aging in 14 days"
            value={outlook14 ? Math.round(outlook14.expected_new_aging) : "–"}
            tone="watch"
            badge={outlook14 ? `${Math.round(outlook14.expected_new_aging_with_fixes - outlook14.expected_new_aging)} with fixes` : undefined}
            badgeTone="ok"
            progress={
              outlook14 && outlook14.expected_new_aging > 0
                ? {
                    value: outlook14.expected_new_aging_with_fixes / outlook14.expected_new_aging,
                    color: "var(--watch)",
                    label: "Share still turning aging after quick fixes",
                  }
                : undefined
            }
            sub={outlook14 ? `${Math.round(outlook14.expected_new_aging_with_fixes)} if the quick fixes are done` : undefined}
          />
        </div>
      ) : !summary.error ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-[132px] w-full rounded-xl" />
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          title="Today's to-do"
          meta={
            queue.data
              ? `Top 10 fixes · ${Math.round(todayDays)} days · ${money(todayDays * cost.perDay, cost.currency)} holding cost avoided`
              : undefined
          }
          actions={
            <Button href="/fixes" size="sm" variant="ghost">
              All fixes
            </Button>
          }
          className="xl:col-span-2"
          flush
        >
          {queue.data ? <TodayTodo items={queue.data.items} /> : <Skeleton className="m-4 h-72" />}
        </Panel>

        <div className="flex min-w-0 flex-col gap-4">
          <Panel title="Causes of extra days" meta="Watch and Aging cars">
            {s ? (
              <HBars
                labelWidth={164}
                rows={s.cause_mix.map((c) => ({ key: c.factor, label: c.label, value: c.days }))}
                format={(v) => `${Math.round((100 * v) / causeTotal)}%`}
              />
            ) : (
              <Skeleton className="h-24 w-full" />
            )}
          </Panel>
          <AskBox />
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel
          title="Aging cars, next 30 days"
          meta={curve.data ? `Expected count if nothing changes vs with the quick fixes · from ${shortDate(curve.data.as_of_date)}` : undefined}
          className="xl:col-span-3"
          actions={
            <Legend
              items={[
                { label: "If unchanged", color: "var(--aging)" },
                { label: "With quick fixes", color: "var(--chart-1)" },
              ]}
            />
          }
        >
          {curve.data ? (
            <Area
              height={260}
              xLabels={curve.data.points.map((p) => (p.day === 0 ? "Today" : `+${p.day}d`))}
              tooltipTitle={(i) => (i === 0 ? "Today" : `In ${i} day${i === 1 ? "" : "s"}`)}
              format={(v) => String(Math.round(v))}
              series={[
                { key: "unchanged", label: "If unchanged", color: "var(--aging)", values: curve.data.points.map((p) => p.as_listed) },
                { key: "fixed", label: "With quick fixes", color: "var(--chart-1)", values: curve.data.points.map((p) => p.with_fixes) },
              ]}
            />
          ) : (
            <Skeleton className="h-[260px] w-full" />
          )}
        </Panel>
      </div>

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Stores" actions={<Button href="/stores" size="sm" variant="ghost">View all</Button>} flush>
          {stores.data ? (
            <DataTable<StoreSummary>
              caption="Status by store"
              fixed
              rows={stores.data}
              rowKey={(r) => r.store_id}
              onRowClick={() => router.push("/stores")}
              columns={[
                { key: "name", label: "Store", sort: (r) => r.name, render: (r) => <span className="font-medium">{r.name}</span> },
                { key: "on_lot", label: "On lot", width: "68px", numeric: true, sort: (r) => r.on_lot, render: (r) => r.on_lot },
                { key: "aging", label: "Aging", width: "60px", numeric: true, sort: (r) => r.aging, render: (r) => r.aging },
                {
                  key: "cost",
                  label: "Cost / day",
                  width: "88px",
                  numeric: true,
                  sort: (r) => r.aging,
                  render: (r) => money(r.aging * cost.perDay, cost.currency),
                },
                {
                  key: "mix",
                  label: "Status mix",
                  width: "96px",
                  render: (r) => (
                    <StackedBar
                      height={6}
                      segments={[
                        { key: "on_track", label: "On track", value: r.on_lot - r.aging - r.watch, color: STATUS_COLOR.on_track },
                        { key: "watch", label: "Watch", value: r.watch, color: STATUS_COLOR.watch },
                        { key: "aging", label: "Aging", value: r.aging, color: STATUS_COLOR.aging },
                      ]}
                    />
                  ),
                },
                { key: "cause", label: "Top cause", width: "112px", className: "max-w-0", render: (r) => <span className="block truncate text-ink-2">{r.top_cause_label ?? "–"}</span> },
              ]}
            />
          ) : (
            <Skeleton className="m-4 h-40" />
          )}
        </Panel>
        <Panel title="Insights" flush>
          {insights.data ? <InsightList items={insights.data} /> : <Skeleton className="m-4 h-40" />}
        </Panel>
      </div>
    </div>
  );
}
