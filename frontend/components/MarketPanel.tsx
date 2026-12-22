"use client";

import { DataTable, ErrorBox, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";

const usd = (v: number | null | undefined) => (v == null ? "–" : `$${Math.round(v).toLocaleString("en-US")}`);
const num = (v: number | null | undefined) => (v == null ? "–" : Math.round(v).toLocaleString("en-US"));

/** Real Kaggle listings like this car: how long they had been listed and where its price sits. */
export function MarketPanel({
  makeModel,
  year,
  mileage,
  price,
}: {
  makeModel: string;
  year: number;
  mileage: number;
  price: number;
}) {
  const m = useApi(
    () => api.market({ make_model: makeModel, year, mileage, price }),
    `market-${makeModel}-${year}-${mileage}-${price}`,
  );
  if (m.loading) return <Skeleton className="m-4 h-40" />;
  if (m.error || !m.data)
    return (
      <div className="p-4">
        <ErrorBox message={m.error ?? "No market data."} />
      </div>
    );
  const d = m.data;
  const stats = [
    { label: "Similar real listings", value: num(d.comparables) },
    { label: "Days listed, typical", value: d.days_listed.median != null ? `${num(d.days_listed.median)} days` : "–", sub: `middle half ${num(d.days_listed.p25)}–${num(d.days_listed.p75)}` },
    { label: "Price position", value: d.price_position_pct != null ? `above ${Math.round(d.price_position_pct)}%` : "–", sub: "of similar listings" },
    { label: "Typical mileage", value: num(d.mileage_median) },
  ];
  return (
    <div>
      <div className="grid grid-cols-2 gap-px border-b border-line bg-line md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.label} className="bg-surface-solid px-4 py-3">
            <p className="text-xs text-ink-3">{s.label}</p>
            <p className="num text-lg font-semibold">{s.value}</p>
            {s.sub ? <p className="text-xs text-ink-3">{s.sub}</p> : null}
          </div>
        ))}
      </div>
      <DataTable
        caption="Similar real listings"
        rows={d.examples.slice(0, 6)}
        rowKey={(r) => `${r.title}-${r.dealer}-${r.mileage}-${r.days_listed}`}
        fixed
        columns={[
          { key: "title", label: "Vehicle", className: "max-w-0", render: (r) => <span className="block truncate font-medium">{r.title}</span> },
          { key: "dealer", label: "Dealer", width: "200px", className: "max-w-0", render: (r) => <span className="block truncate text-ink-2">{r.dealer} · {r.city}</span> },
          { key: "mileage", label: "Mileage", width: "92px", numeric: true, render: (r) => num(r.mileage) },
          { key: "price", label: "Listed at", width: "96px", numeric: true, render: (r) => usd(r.price) },
          { key: "days", label: "Days listed", width: "96px", numeric: true, render: (r) => r.days_listed },
        ]}
      />
      <p className="border-t border-line px-4 py-2 text-xs text-ink-3">
        {d.source}. {d.note}
      </p>
    </div>
  );
}
