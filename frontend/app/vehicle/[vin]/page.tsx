"use client";

import { useParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";

import { EvidenceDrawer } from "@/components/EvidenceDrawer";
import { FactorBars } from "@/components/FactorBars";
import { FixChecklist } from "@/components/FixChecklist";
import { MarketPanel } from "@/components/MarketPanel";
import { IconCheck } from "@/components/Icons";
import { PhotoChecker } from "@/components/PhotoChecker";
import { RewritePanel } from "@/components/RewritePanel";
import { ShapChart } from "@/components/ShapChart";
import { Button, ErrorBox, LoadingPage, MetricStrip, PageHeader, Panel, RiskBadge, Skeleton, StatusDot } from "@/components/ui";
import { DayWaterfall, LotTimeline, PeerPanel, SellCurveChart } from "@/components/VehicleStory";
import { WhatIfPanel } from "@/components/WhatIfPanel";
import { api } from "@/lib/api";
import { miles, pct, pricePosition, rarity } from "@/lib/format";
import type { WhatIfRequest } from "@/lib/types";
import { useApi } from "@/lib/useApi";
import { ANGLES, fixPatch, merge } from "@/lib/whatif";

function Score({ label, value }: { label: string; value: number }) {
  return (
    <div className="grid grid-cols-[96px_1fr_32px] items-center gap-3 text-sm">
      <span className="text-ink-2">{label}</span>
      <span className="h-1.5 rounded-sm bg-surface-3">
        <span className="block h-full rounded-sm" style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: "var(--chart-1)" }} />
      </span>
      <span className="num text-right font-medium">{Math.round(value)}</span>
    </div>
  );
}

export default function VehiclePage() {
  const { vin } = useParams<{ vin: string }>();
  const car = useApi(() => api.vehicle(vin), `car-${vin}`);
  const why = useApi(() => api.explain(vin), `why-${vin}`);
  const curve = useApi(() => api.curve(vin), `curve-${vin}`);
  const peers = useApi(() => api.peers(vin), `peers-${vin}`);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [evidence, setEvidence] = useState(false);
  const closeEvidence = useCallback(() => setEvidence(false), []);

  const fromFixes: WhatIfRequest = useMemo(() => {
    if (!car.data || !why.data) return {};
    let req: WhatIfRequest = {};
    for (const key of checked) req = merge(req, fixPatch(key, car.data, why.data.best_store));
    return req;
  }, [checked, car.data, why.data]);

  if (car.error || why.error) return <ErrorBox message={car.error ?? why.error ?? ""} />;
  if (!car.data || !why.data) return <LoadingPage />;
  const c = car.data;
  const e = why.data;
  const line = c.days_on_lot + c.days_to_aging;
  const quickKeys = e.fixes.filter((f) => f.effort !== "high").map((f) => f.key);

  const toggle = (key: string) =>
    setChecked((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  return (
    <div>
      <PageHeader
        title={
          <span className="flex items-center gap-3">
            {c.title}
            <StatusDot status={c.status} />
            {c.at_risk ? <RiskBadge pct={c.aging_risk_pct} /> : null}
          </span>
        }
        meta={
          c.dealer
            ? `Real listing · ${c.dealer}, ${c.city} (${c.store_name} store)${c.trim ? ` · ${c.trim}` : ""} · ${miles(c.mileage)} · listed ${c.date_listed}`
            : `${c.store_name} · ${miles(c.mileage)} · listed ${c.date_listed} · ${c.body_type}`
        }
        actions={
          <>
            <Button onClick={() => setEvidence(true)}>Comparables ({c.comps_count})</Button>
            <Button
              variant="primary"
              disabled={!quickKeys.length}
              onClick={() => {
                setChecked(new Set(quickKeys));
                document.getElementById("simulator")?.scrollIntoView({ behavior: "smooth", block: "start" });
              }}
            >
              Simulate quick fixes
            </Button>
          </>
        }
      />

      <MetricStrip
        className="mb-4"
        items={[
          { label: "On lot", value: `${c.days_on_lot}d`, tone: c.status === "aging" ? "aging" : c.status === "watch" ? "watch" : "default" },
          { label: "Expected", value: `${Math.round(c.expected_days)}d`, sub: "Best-practice listing" },
          {
            label: "Predicted as listed",
            value: `${Math.round(c.as_listed_days)}d`,
            sub: `80% range ${Math.round(c.interval80_days[0])}–${Math.round(c.interval80_days[1])}d`,
          },
          { label: "Aging line", value: `${Math.round(line)}d`, sub: c.days_to_aging > 0 ? `in ${Math.round(c.days_to_aging)} days` : "passed" },
          { label: "Unsold this long", value: c.status === "on_track" ? "Normal" : `${Math.round(c.exceedance_pct)}%`, sub: c.status === "on_track" ? undefined : rarity(c.exceedance_pct) },
          { label: "Recoverable", value: `${Math.round(c.days_recoverable)}d`, sub: "Photo and listing fixes" },
        ]}
      />

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 space-y-4">
          <div className="grid gap-4 xl:grid-cols-2">
            <Panel
              title="Check this car's photos"
              meta={c.photos_in_data ? "Upload first: brightness, blur and angles" : "Not in the Kaggle data: upload to check"}
            >
              <PhotoChecker />
            </Panel>
            <Panel title="Description draft">
              <RewritePanel vin={c.vin} />
            </Panel>
          </div>

          <Panel title="Summary">
            <p className="mb-3 text-sm text-ink-2">{e.summary}</p>
            <LotTimeline car={c} line={line} />
          </Panel>

          <Panel title="Where the days come from" meta="Shapley contributions add up exactly">
            <DayWaterfall e={e} />
            <div className="mt-4 border-t border-line pt-3">
              <FactorBars factors={e.factors} onEvidence={() => setEvidence(true)} />
            </div>
          </Panel>

          <div className="grid gap-4 xl:grid-cols-2">
            <Panel title="Chance still unsold">
              {curve.data ? <SellCurveChart curve={curve.data} /> : <Skeleton className="h-60 w-full" />}
            </Panel>
            <Panel title="Model drivers" meta="SHAP vs an average car">
              <ShapChart groups={e.shap_groups} />
            </Panel>
          </div>

          <Panel title="Real market: similar Kaggle listings" meta="US listings on 9 Sep 2020" flush>
            <MarketPanel makeModel={`${c.make} ${c.model}`} year={c.year} mileage={c.mileage} price={c.list_price} />
          </Panel>

          <Panel
            title={c.source === "kaggle" ? "Sold comparables (sample history)" : "Comparables"}
            meta={peers.data?.available ? `${peers.data.count} ${peers.data.label}, sold in the last year` : undefined}
            flush
          >
            {peers.data ? <PeerPanel peers={peers.data} /> : <Skeleton className="m-4 h-40" />}
          </Panel>

        </div>

        <aside className="min-w-0 space-y-4">
          <Panel
            title="Actions"
            flush
            actions={
              quickKeys.length ? (
                <Button size="sm" variant="ghost" onClick={() => setChecked(new Set(quickKeys))}>
                  Select quick
                </Button>
              ) : null
            }
          >
            <FixChecklist fixes={e.fixes} checked={checked} onToggle={toggle} priceNote={e.price_note} />
          </Panel>

          <Panel id="simulator" title="Simulator" meta="Listing levers only" flush className="scroll-mt-16">
            <WhatIfPanel car={c} fromFixes={fromFixes} />
          </Panel>

          <Panel title="Listing quality">
            <div className="space-y-2">
              {c.photos_in_data ? (
                <Score label="Photo score" value={c.photo_score} />
              ) : (
                <div className="grid grid-cols-[96px_1fr] items-center gap-3 text-sm">
                  <span className="text-ink-2">Photo score</span>
                  <span className="text-ink-3">Not in data. Counted as meeting the standard.</span>
                </div>
              )}
              <Score label="Completeness" value={c.completeness_score} />
            </div>
            <p className="mt-2 text-xs text-ink-3">
              {c.photo_count} photos · {pct(c.share_dark * 100)} dark · {pct(c.share_blurry * 100)} blurry · {c.description_length} chars
            </p>
            <ul className="mt-3 grid grid-cols-3 gap-x-3 gap-y-1 text-xs">
              {ANGLES.map((a) => (
                <li key={a} className={`flex items-center gap-1 capitalize ${c.angles[a] ? "text-ink-2" : "text-aging"}`}>
                  {c.angles[a] ? <IconCheck className="h-3.5 w-3.5 text-ok" /> : <span className="w-3.5 text-center">–</span>}
                  {a}
                  <span className="sr-only">{c.angles[a] ? " photographed" : " missing"}</span>
                </li>
              ))}
            </ul>
            <ul className="mt-3 divide-y divide-line border-t border-line text-sm">
              {c.listing_checklist.map((row) => (
                <li key={row.label} className="flex h-8 items-center justify-between gap-2">
                  <span className={`flex min-w-0 items-center gap-2 ${row.done ? "text-ink-2" : "text-ink"}`}>
                    {row.done ? <IconCheck className="h-3.5 w-3.5 shrink-0 text-ok" /> : <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-aging" />}
                    <span className="truncate">{row.label}</span>
                    <span className="sr-only">{row.done ? " (done)" : " (missing)"}</span>
                  </span>
                  <span className="num shrink-0 text-xs text-ink-3">{row.weight} pts</span>
                </li>
              ))}
            </ul>
          </Panel>

          <Panel title="Price position" meta="Percentile, not advice">
            <div className="relative h-1.5 rounded-sm bg-surface-3">
              <span className="absolute inset-y-0 left-1/2 w-px bg-line-strong" aria-hidden="true" />
              <span
                className="absolute -top-1 h-3.5 w-0.5 -translate-x-1/2 rounded-sm bg-ink"
                style={{ left: `${Math.max(1, Math.min(99, c.price_percentile))}%` }}
                aria-hidden="true"
              />
            </div>
            <div className="mt-1.5 flex justify-between text-xs text-ink-3">
              <span>Lowest</span>
              <span>Middle</span>
              <span>Highest</span>
            </div>
            <p className="mt-3 text-sm font-medium">{pricePosition(c.price_percentile, c.comps_count)}</p>
            <p className="mt-0.5 text-xs text-ink-3">Mileage and age allowed for · {c.comps_level} · listed within 90 days</p>
            <button type="button" onClick={() => setEvidence(true)} className="link mt-2 text-sm">
              View {c.comps_count} comparables
            </button>
          </Panel>
        </aside>
      </div>

      {evidence ? <EvidenceDrawer vin={c.vin} ownPrice={c.list_price} likeForLike={c.price_percentile} onClose={closeEvidence} /> : null}
    </div>
  );
}
