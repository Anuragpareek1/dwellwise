"use client";

import { FACTOR_COLOR, FACTOR_LABEL, days } from "@/lib/format";
import type { Explanation, PeerStory, SellCurve, VehicleDetail } from "@/lib/types";

import { Legend, Lines, Waterfall, type WaterfallStep } from "./charts";

// Listed -> expected -> aging line -> today, on one track.
export function LotTimeline({ car, line }: { car: VehicleDetail; line: number }) {
  const end = Math.max(car.days_on_lot, line, car.as_listed_days) * 1.08;
  const at = (d: number) => `${Math.max(0, Math.min(100, (100 * d) / end))}%`;
  const marks = [
    {
      d: car.expected_days,
      label: `Expected ${Math.round(car.expected_days)}d`,
      color: "var(--ink-3)",
    },
    {
      d: car.as_listed_days,
      label: `As listed ${Math.round(car.as_listed_days)}d`,
      color: "var(--ink-3)",
    },
    {
      d: line,
      label: `Aging line ${Math.round(line)}d`,
      color: "var(--aging)",
    },
  ].sort((a, b) => a.d - b.d);
  // Marks bunched together (a car listed far longer than expected) or on top of the "Listed"
  // label cannot be labelled in place; list them on one line instead.
  const crowded = marks[0].d / end < 0.22 || marks.some((m, i) => i > 0 && (m.d - marks[i - 1].d) / end < 0.14);
  const fill = car.status === "aging" ? "var(--aging)" : car.status === "watch" ? "var(--watch)" : "var(--ok)";
  return (
    <div
      aria-label={`Listed ${car.days_on_lot} days ago. Expected ${Math.round(car.expected_days)} days, aging after ${Math.round(line)} days.`}
    >
      <div className="relative h-4 text-xs">
        <span className="absolute -translate-x-1/2 whitespace-nowrap font-medium text-ink" style={{ left: at(car.days_on_lot) }}>
          Today · day {car.days_on_lot}
        </span>
      </div>
      <div className="relative mt-1 h-1.5 rounded-sm bg-surface-3">
        <div className="absolute inset-y-0 left-0 rounded-sm" style={{ width: at(car.days_on_lot), background: fill }} />
        {marks.map((m) => (
          <span key={m.label} className="absolute -top-1 h-3.5 w-px" style={{ left: at(m.d), background: m.color }} title={m.label} />
        ))}
      </div>
      {crowded ? (
        <p className="mt-1.5 text-xs text-ink-3">
          Listed {car.date_listed}
          {marks.map((m) => (
            <span key={m.label} style={{ color: m.color }}>
              {" · "}
              {m.label}
            </span>
          ))}
        </p>
      ) : (
        <div className="relative mt-1.5 h-4 text-xs">
          <span className="absolute left-0 text-ink-3">Listed {car.date_listed}</span>
          {marks.map((m, i) => (
            <span
              key={m.label}
              className="absolute whitespace-nowrap"
              style={{
                left: at(m.d),
                color: m.color,
                transform: i === marks.length - 1 ? "translateX(-100%)" : "translateX(-50%)",
                top: i === 1 ? 16 : 0,
              }}
            >
              {m.label}
            </span>
          ))}
        </div>
      )}
      {crowded ? null : <div className="h-4" />}
    </div>
  );
}

export function breakdownSteps(e: Explanation): WaterfallStep[] {
  const steps: WaterfallStep[] = [
    {
      label: "Expected",
      value: e.expected_days,
      color: FACTOR_COLOR.expected,
      total: true,
    },
  ];
  for (const f of e.factors) {
    if (Math.abs(f.days) >= 0.5)
      steps.push({
        label: FACTOR_LABEL[f.factor],
        value: f.days,
        color: f.days < 0 ? "var(--ok)" : FACTOR_COLOR[f.factor],
      });
  }
  steps.push({
    label: "Predicted as listed",
    value: e.as_listed_days,
    color: "var(--chart-total)",
    total: true,
  });
  if (Math.abs(e.unexplained_days) >= 0.5)
    steps.push({
      label: "Not explained",
      value: e.unexplained_days,
      color: FACTOR_COLOR.unexplained,
    });
  steps.push({
    label: "On the lot",
    value: e.days_on_lot,
    color: e.status === "aging" ? "var(--aging)" : e.status === "watch" ? "var(--watch)" : "var(--ink-2)",
    total: true,
  });
  return steps;
}

export function DayWaterfall({ e }: { e: Explanation }) {
  return <Waterfall steps={breakdownSteps(e)} height={220} />;
}

export function SellCurveChart({ curve }: { curve: SellCurve }) {
  const pct = (v: number) => Math.round(v * 100);
  return (
    <div className="space-y-2">
      <Legend
        items={[
          {
            label: `As listed · 50% by day ${Math.round(curve.as_listed_days)}`,
            color: "var(--ink-2)",
            shape: "line",
          },
          {
            label: `With quick fixes · day ${Math.round(curve.fixed_days)}`,
            color: "var(--chart-1)",
            shape: "line",
          },
          {
            label: `Benchmark · day ${Math.round(curve.expected_days)}`,
            color: "var(--ink-3)",
            shape: "line",
            dashed: true,
          },
        ]}
      />
      <Lines
        height={210}
        xLabel="Days since listed"
        yLabel="Chance still unsold"
        yMax={100}
        yFormat={(v) => `${v}%`}
        series={[
          {
            key: "as_listed",
            label: "As listed",
            color: "var(--ink-2)",
            values: curve.points.map((p) => [p.day, pct(p.as_listed)]),
          },
          {
            key: "with_fixes",
            label: "With quick fixes",
            color: "var(--chart-1)",
            values: curve.points.map((p) => [p.day, pct(p.with_fixes)]),
          },
          {
            key: "benchmark",
            label: "Best-practice benchmark",
            color: "var(--ink-3)",
            dashed: true,
            width: 1.5,
            values: curve.points.map((p) => [p.day, pct(p.benchmark)]),
          },
        ]}
        markers={[
          { x: curve.days_on_lot, label: "Today", color: "var(--ink-2)" },
          {
            x: curve.aging_line_days,
            label: "Aging line",
            color: "var(--aging)",
          },
        ]}
      />
    </div>
  );
}

function Compare({
  label,
  mine,
  fast,
  slow,
  unit = "",
  better = "higher",
}: {
  label: string;
  mine: number;
  fast: number;
  slow: number;
  unit?: string;
  better?: "higher" | "lower";
}) {
  const behind = better === "higher" ? mine < fast - 0.5 : mine > fast + 0.5;
  return (
    <tr>
      <td className="text-ink-2">{label}</td>
      <td className={`r num font-medium ${behind ? "text-aging" : "text-ink"}`}>
        {Math.round(mine)}
        {unit}
      </td>
      <td className="r num">
        {Math.round(fast)}
        {unit}
      </td>
      <td className="r num text-ink-3">
        {Math.round(slow)}
        {unit}
      </td>
    </tr>
  );
}

export function PeerPanel({ peers }: { peers: PeerStory }) {
  if (!peers.available || !peers.fast || !peers.slow || !peers.this)
    return <p className="px-4 py-3 text-sm text-ink-3">Not enough similar sold cars to compare with.</p>;
  return (
    <div>
      <table className="dt compact">
        <caption className="sr-only">This car against fast and slow sellers</caption>
        <thead>
          <tr>
            <th scope="col">Measure</th>
            <th scope="col" className="r">
              This car
            </th>
            <th scope="col" className="r">
              Fast sellers
            </th>
            <th scope="col" className="r">
              Slow sellers
            </th>
          </tr>
        </thead>
        <tbody>
          <Compare label="Photos" mine={peers.this.photo_count} fast={peers.fast.photo_count} slow={peers.slow.photo_count} />
          <Compare label="Photo score" mine={peers.this.photo_score} fast={peers.fast.photo_score} slow={peers.slow.photo_score} />
          <Compare
            label="Listing completeness"
            mine={peers.this.completeness_score}
            fast={peers.fast.completeness_score}
            slow={peers.slow.completeness_score}
          />
          <Compare
            label="Service history listed"
            mine={peers.this.service_history_pct}
            fast={peers.fast.service_history_pct}
            slow={peers.slow.service_history_pct}
            unit="%"
          />
          <Compare label="Days (sold, or on lot)" mine={peers.this.days} fast={peers.fast.days} slow={peers.slow.days} better="lower" />
        </tbody>
      </table>
      {peers.story?.length ? (
        <ul className="space-y-1 border-t border-line px-4 py-3 text-sm text-ink-2">
          {peers.story.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
      {peers.examples?.length ? (
        <div className="border-t border-line">
          <p className="px-4 pt-3 text-xs font-medium text-ink-3">Fastest similar sales</p>
          <table className="dt compact">
            <caption className="sr-only">Fastest similar sales</caption>
            <thead>
              <tr>
                <th scope="col">Vehicle</th>
                <th scope="col">Store</th>
                <th scope="col" className="r">
                  Sold in
                </th>
                <th scope="col" className="r">
                  Photos
                </th>
                <th scope="col" className="r">
                  Listing
                </th>
              </tr>
            </thead>
            <tbody>
              {peers.examples.map((x) => (
                <tr key={x.vin}>
                  <td className="font-medium">{x.title}</td>
                  <td className="text-ink-2">{x.store}</td>
                  <td className="r num">{days(x.days)}</td>
                  <td className="r num">{x.photo_count}</td>
                  <td className="r num">{Math.round(x.completeness_score)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
    </div>
  );
}
