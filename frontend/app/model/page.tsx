"use client";

import { Columns, HBars, Lines } from "@/components/charts";
import { ErrorBox, LoadingPage, MetricStrip, PageHeader, Panel } from "@/components/ui";
import { api } from "@/lib/api";
import { FACTOR_LABEL, pct } from "@/lib/format";
import { useApi } from "@/lib/useApi";

const GROUP_LABEL: Record<string, string> = {
  photos: "Photo quality",
  listing: "Listing completeness",
  price: "Price position",
  store: "Store fit",
  vehicle: "Vehicle and demand",
  season: "Month listed",
};

export default function ModelPage() {
  const metrics = useApi(() => api.metrics(), "metrics");
  if (metrics.error) return <ErrorBox message={metrics.error} />;
  if (!metrics.data) return <LoadingPage />;
  const m = metrics.data;
  const f = m.fidelity;
  const labels = f.labels ?? [];
  const confusion = f.confusion ?? [];
  const maxCell = Math.max(1, ...confusion.flat());

  return (
    <div className="space-y-4">
      <PageHeader
        title="Model"
        meta={`${m.algorithm} · ${m.n_train.toLocaleString("en-US")} train / ${m.n_test.toLocaleString("en-US")} test listings · held-out by date`}
      />

      <MetricStrip
        items={[
          { label: "Better than baseline", value: pct(m.improvement_pct), tone: "ok", sub: `MAE ${m.mae_days} vs ${m.baseline_mae_days} days` },
          { label: "Median error", value: `${m.median_ae_days}d`, sub: `Baseline ${m.baseline_median_ae_days}d` },
          { label: "80% range coverage", value: pct(m.interval80_coverage * 100, 1), sub: "Test cars inside range" },
          { label: "R² (log days)", value: m.r2_log.toFixed(2), sub: `σ log ${m.sigma_log.toFixed(2)}` },
          {
            label: "Finds the true cause",
            value: f.available ? pct((f.top1_agreement ?? 0) * 100) : "n/a",
            sub: f.available ? `Top two ${pct((f.top2_agreement ?? 0) * 100)} of ${f.cars}` : "Needs synthetic ground truth",
          },
        ]}
      />

      <div className="grid gap-4 xl:grid-cols-2">
        <Panel title="Calibration" meta="Eight groups by prediction · dashed is perfect">
          <Lines
            height={220}
            diagonal
            dots
            xLabel="Predicted days (group mean)"
            yLabel="Actual days"
            series={[{ key: "cal", label: "Actual", color: "var(--chart-1)", values: m.calibration.map((c) => [c.predicted, c.actual]) }]}
          />
        </Panel>
        <Panel title="Prediction errors" meta="Actual minus predicted days · test listings">
          <Columns
            height={220}
            yLabel="Cars"
            bars={m.residual_histogram.map((r) => ({
              label: `${r.from}`,
              value: r.n,
              title: `${r.n} cars off by ${r.from} to ${r.to} days`,
              color: Math.abs(r.from + 2.5) <= 7.5 ? "var(--chart-1)" : "var(--chart-muted)",
            }))}
          />
        </Panel>

        <Panel title="Explanation fidelity" meta="Rows: true cause · columns: largest cause named" flush>
          {f.available && confusion.length ? (
            <div className="overflow-x-auto">
            <table className="dt">
              <caption className="sr-only">True cause against the cause DwellWise named</caption>
              <thead>
                <tr>
                  <th scope="col">True cause</th>
                  {labels.map((l) => (
                    <th key={l} scope="col" className="r">
                      {FACTOR_LABEL[l].split(" ")[0]}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {confusion.map((row, i) => (
                  <tr key={labels[i]}>
                    <td className="font-medium">{FACTOR_LABEL[labels[i]]}</td>
                    {row.map((n, j) => (
                      <td
                        key={j}
                        className={`r num ${i === j ? "font-semibold" : n ? "" : "text-ink-3"}`}
                        style={{
                          background: n
                            ? `color-mix(in srgb, ${i === j ? "var(--chart-1)" : "var(--aging)"} ${Math.round(4 + (n / maxCell) * 24)}%, transparent)`
                            : undefined,
                        }}
                      >
                        {n}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
            </div>
          ) : (
            <p className="px-4 py-3 text-sm text-ink-3">Only available on synthetic data, where the true cause is known.</p>
          )}
        </Panel>

        <Panel title="Feature importance" meta="Share of split gain by group">
          <HBars
            labelWidth={150}
            rows={Object.entries(m.importance_by_group_pct)
              .sort((a, b) => b[1] - a[1])
              .map(([k, v]) => ({ key: k, label: GROUP_LABEL[k] ?? k, value: v }))}
            format={(v) => `${v}%`}
          />
          <p className="mb-2 mt-4 text-xs font-medium text-ink-3">Mean error by body type (days)</p>
          <HBars
            labelWidth={150}
            rows={Object.entries(m.mae_by_body_type).map(([k, v]) => ({ key: k, label: k[0].toUpperCase() + k.slice(1), value: v }))}
            format={(v) => String(v)}
            color="var(--chart-muted)"
          />
        </Panel>
      </div>

      <Panel title="Training" flush>
        <table className="dt compact">
          <caption className="sr-only">How the model was trained</caption>
          <tbody>
            {[
              ["Algorithm", `${m.algorithm}, ${m.boosting_rounds} rounds`],
              ["Target", m.target],
              ["Training listings", `${m.n_train} (${m.train_period[0]} to ${m.train_period[1]})`],
              ["Test listings", `${m.n_test} (${m.test_period[0]} to ${m.test_period[1]}), newest 20% by date`],
              ["Censoring", `${m.listings_recent_excluded} listings newer than ${m.maturity_days} days left out`],
              ["Baseline", m.baseline],
              [
                "Status rules",
                `Aging > ${m.thresholds.aging_ratio}x expected and ${m.thresholds.aging_min_gap_days}+ days over; Watch at ${m.thresholds.watch_ratio}x`,
              ],
              ["Data", m.synthetic_data ? "Synthetic, from documented rules plus noise" : "Dealer data"],
            ].map(([k, v]) => (
              <tr key={k}>
                <td className="w-48 text-ink-3">{k}</td>
                <td className="whitespace-normal">{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Panel>
    </div>
  );
}
