"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { Columns } from "@/components/charts";
import { IconCamera, IconCheck, IconUpload } from "@/components/Icons";
import { Button, DataTable, EmptyState, ErrorBox, PageHeader, Panel, Skeleton, StatCard } from "@/components/ui";
import { api } from "@/lib/api";
import type { IdentifyMatch, IdentifyResult, MarketContext } from "@/lib/types";

const BODY: Record<string, string> = {
  suv: "SUV",
  sedan: "Sedan",
  truck: "Pickup truck",
  wagon: "Wagon",
  hatchback: "Hatchback",
  coupe: "Coupe",
  minivan: "Minivan",
  convertible: "Convertible",
  van: "Van",
  other: "Other",
};
const VIEW: Record<string, string> = {
  front: "Front",
  rear: "Rear",
  side: "Side",
  interior: "Interior",
  dashboard: "Dashboard",
  trunk: "Trunk",
};
const usd = (v: number | null | undefined) => (v == null ? "–" : `$${Math.round(v).toLocaleString("en-US")}`);
const num = (v: number | null | undefined) => (v == null ? "–" : Math.round(v).toLocaleString("en-US"));
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function ordinal(p: number): string {
  const n = Math.round(p);
  const s = n % 100 >= 11 && n % 100 <= 13 ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th";
  return `${n}${s}`;
}

export default function CheckPage() {
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [drag, setDrag] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<IdentifyResult | null>(null);
  const [choice, setChoice] = useState<IdentifyMatch | null>(null);
  const [year, setYear] = useState("");
  const [mileage, setMileage] = useState("");
  const [price, setPrice] = useState("");
  const [market, setMarket] = useState<MarketContext | null>(null);
  const [marketBusy, setMarketBusy] = useState(false);
  const [marketError, setMarketError] = useState<string | null>(null);

  useEffect(() => () => {
    if (preview) URL.revokeObjectURL(preview);
  }, [preview]);

  async function pick(f: File | undefined) {
    if (!f) return;
    setFile(f);
    setPreview(URL.createObjectURL(f));
    setResult(null);
    setChoice(null);
    setMarket(null);
    setError(null);
    setBusy(true);
    try {
      const r = await api.identify(f);
      setResult(r);
      setChoice(r.matches[0] ?? null);
      setYear("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function analyse() {
    if (!choice) return;
    if (!choice.in_market_data) {
      setMarket(null);
      setMarketError(null);
      return;
    }
    setMarketBusy(true);
    setMarketError(null);
    try {
      setMarket(
        await api.market({
          make_model: choice.make_model,
          year: year ? Number(year) : undefined,
          mileage: mileage ? Number(mileage) : undefined,
          price: price ? Number(price) : undefined,
        }),
      );
    } catch (e) {
      setMarketError(e instanceof Error ? e.message : String(e));
    } finally {
      setMarketBusy(false);
    }
  }

  // Analyse automatically once the car is identified; the form refines it.
  useEffect(() => {
    if (choice) void analyse();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [choice]);

  const top = result?.matches[0];
  const tips: string[] = [];
  if (result?.quality.is_dark) tips.push("This photo is dark. Reshoot in daylight or open shade.");
  if (result?.quality.is_blurry) tips.push("This photo is blurry. Hold the camera steady or use a tripod.");
  // Only habits that the quickest listings really show more than the slowest.
  if (market?.quick_listings && market.slow_listings) {
    const q = market.quick_listings;
    const s = market.slow_listings;
    if (q.description_length > s.description_length * 1.1)
      tips.push(`Write a fuller description: quick listings run about ${num(q.description_length)} characters, slow ones ${num(s.description_length)}.`);
    if (q.options_count >= 3 && q.options_count > s.options_count)
      tips.push(`List the options and features: quick listings name about ${num(q.options_count)}, slow ones ${num(s.options_count)}.`);
    if (q.share_with_trim > s.share_with_trim + 0.05)
      tips.push(`State the trim: ${Math.round(100 * q.share_with_trim)}% of quick listings do, against ${Math.round(100 * s.share_with_trim)}% of slow ones.`);
  }
  tips.push("Show at least 25 photos covering front, rear, both sides, interior, dashboard and trunk.");

  return (
    <div className="space-y-4">
      <PageHeader
        title="Check a car"
        meta="Start with a photo of any car. DwellWise recognises it, checks the photo, and compares it with real listings."
      />

      <div className="grid gap-4 xl:grid-cols-5">
        <section
          className={`glass relative flex min-h-[320px] flex-col items-center justify-center overflow-hidden rounded-xl border-2 border-dashed p-6 text-center xl:col-span-2 ${
            drag ? "border-primary" : "border-line"
          }`}
          onDragOver={(e) => {
            e.preventDefault();
            setDrag(true);
          }}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            void pick(e.dataTransfer.files?.[0]);
          }}
        >
          <input
            ref={input}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            aria-label="Car photo"
            onChange={(e) => void pick(e.target.files?.[0])}
          />
          {preview ? (
            <>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={preview} alt="Uploaded car" className="max-h-[300px] w-full rounded-lg object-contain" />
              <div className="mt-4 flex items-center gap-2">
                <span className="max-w-[220px] truncate text-sm text-ink-2">{file?.name}</span>
                <Button size="sm" onClick={() => input.current?.click()}>
                  Use another photo
                </Button>
              </div>
            </>
          ) : (
            <>
              <span className="flex h-14 w-14 items-center justify-center rounded-full border border-line bg-surface-2 text-ink-2">
                <IconCamera className="h-6 w-6" />
              </span>
              <p className="mt-4 text-base font-semibold">Upload a photo of a car</p>
              <p className="mt-1 max-w-sm text-sm text-ink-3">
                Drop a JPEG or PNG here. Any make and model, on your lot or not. The photo stays on this computer.
              </p>
              <div className="mt-5">
                <Button variant="primary" onClick={() => input.current?.click()}>
                  <IconUpload className="h-4 w-4" /> Choose photo
                </Button>
              </div>
            </>
          )}
        </section>

        <Panel title="What the photo shows" className="xl:col-span-3" meta={result ? result.model : undefined}>
          {busy ? (
            <div className="space-y-3">
              <Skeleton className="h-10 w-2/3" />
              <Skeleton className="h-24 w-full" />
              <p className="text-sm text-ink-3">Recognising the car…</p>
            </div>
          ) : error ? (
            <ErrorBox message={error} />
          ) : !result || !top ? (
            <EmptyState
              icon={<IconCamera className="h-5 w-5" />}
              title="No photo yet"
              hint="Upload a photo on the left. You will see the make and model, the body type, colour and angle, and a photo quality check."
            />
          ) : (
            <div className="space-y-4">
              {!result.is_car ? (
                <p className="rounded-md border border-watch px-3 py-2 text-sm text-watch">
                  This may not be a photo of a car ({Math.round(100 * result.car_confidence)}% sure it is). The matches below are a guess.
                </p>
              ) : null}
              <div>
                <p className="text-xs text-ink-3">{result.unsure ? "Not sure. Best guess" : "Most likely"}</p>
                <p className="text-[28px] font-semibold leading-9 tracking-[-0.02em]">{choice?.make_model ?? top.make_model}</p>
                <p className="mt-1 text-sm text-ink-2">
                  {Math.round(100 * (choice?.confidence ?? top.confidence))}% confidence · {BODY[choice?.body_type ?? top.body_type] ?? "Other"} ·{" "}
                  {cap(result.colour)} · {VIEW[result.view] ?? result.view} view
                </p>
                {result.unsure ? (
                  <p className="mt-2 text-sm text-ink-3">
                    The photo is not clear enough to be sure. Pick the right model below, or try a photo with the whole car in frame.
                  </p>
                ) : null}
              </div>
              <div>
                <p className="mb-2 text-xs text-ink-3">Not right? Pick the correct one</p>
                <div className="flex flex-wrap gap-2">
                  {result.matches.map((m) => {
                    const on = choice?.make_model === m.make_model;
                    return (
                      <button
                        key={m.make_model}
                        type="button"
                        onClick={() => setChoice(m)}
                        aria-pressed={on}
                        className={`inline-flex h-8 items-center gap-2 rounded-md border px-3 text-sm ${
                          on ? "border-primary bg-primary-soft text-primary-fg" : "border-line bg-surface-solid text-ink-2 hover:border-line-strong"
                        }`}
                      >
                        {on ? <IconCheck className="h-3.5 w-3.5" /> : null}
                        {m.make_model}
                        <span className="num text-xs text-ink-3">{Math.round(100 * m.confidence)}%</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-px overflow-hidden rounded-md border border-line bg-line text-sm">
                {[
                  { label: "Brightness", value: result.quality.is_dark ? "Too dark" : "Good", bad: result.quality.is_dark },
                  { label: "Sharpness", value: result.quality.is_blurry ? "Blurry" : "Sharp", bad: result.quality.is_blurry },
                  { label: "Angle", value: VIEW[result.view] ?? result.view, bad: false },
                ].map((q) => (
                  <div key={q.label} className="bg-surface-solid px-3 py-2">
                    <p className="text-xs text-ink-3">{q.label}</p>
                    <p className={`font-medium ${q.bad ? "text-aging" : ""}`}>{q.value}</p>
                  </div>
                ))}
              </div>
              <form
                className="grid grid-cols-2 gap-3 md:grid-cols-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  void analyse();
                }}
              >
                <label className="text-xs text-ink-3">
                  Year
                  <input
                    value={year}
                    onChange={(e) => setYear(e.target.value)}
                    inputMode="numeric"
                    placeholder={choice?.years ? `${choice.years[0]}–${choice.years[1]}` : "e.g. 2018"}
                    className="field num mt-1 w-full"
                  />
                </label>
                <label className="text-xs text-ink-3">
                  Mileage
                  <input value={mileage} onChange={(e) => setMileage(e.target.value)} inputMode="numeric" placeholder="e.g. 42000" className="field num mt-1 w-full" />
                </label>
                <label className="text-xs text-ink-3">
                  Asking price (optional)
                  <input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" placeholder="for position only" className="field num mt-1 w-full" />
                </label>
                <div className="flex items-end">
                  <Button variant="primary" type="submit" disabled={marketBusy}>
                    {marketBusy ? "Comparing…" : "Compare"}
                  </Button>
                </div>
              </form>
            </div>
          )}
        </Panel>
      </div>

      {marketError ? <ErrorBox message={marketError} /> : null}

      {choice && !choice.in_market_data ? (
        <Panel title="No market data for this model">
          <p className="text-sm text-ink-2">
            {choice.make_model} is not sold in the US, and the real-listing data covers US listings only
            (Kaggle US Used Cars, 2020). The photo check above still applies; similar listings, days listed and
            price position are not available for it.
          </p>
        </Panel>
      ) : null}

      {market ? (
        <>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard
              label="Similar real listings"
              value={num(market.comparables)}
              sub={`${num(market.found)} ${market.make_model} listings in the data`}
            />
            <StatCard
              label="Days listed, typical"
              value={market.days_listed.median != null ? `${num(market.days_listed.median)} days` : "–"}
              sub={`Middle half ${num(market.days_listed.p25)}–${num(market.days_listed.p75)} days, so far`}
            />
            <StatCard
              label="Price position"
              value={market.price_position_pct != null ? `${ordinal(market.price_position_pct)} pct` : "–"}
              badge={market.price_position_pct != null ? "position only" : undefined}
              sub={
                market.price_position_pct != null
                  ? `Priced above ${Math.round(market.price_position_pct)}% of similar listings`
                  : "Enter an asking price to see where it sits"
              }
              progress={market.price_position_pct != null ? { value: market.price_position_pct / 100, label: "Price percentile among similar listings" } : undefined}
            />
            <StatCard label="Typical mileage" value={num(market.mileage_median)} sub={`Range of listed prices ${usd(market.price_range.p10)}–${usd(market.price_range.p90)}`} />
          </div>

          <div className="grid gap-4 xl:grid-cols-3">
            <Panel title="How long similar cars have been listed" meta="Days listed so far, on the snapshot date" className="xl:col-span-2">
              <Columns
                height={220}
                yLabel="Similar listings by days listed"
                bars={market.days_listed.histogram.map((h) => ({ label: h.label, value: h.count, color: "var(--chart-1)", title: `${h.count} listings listed ${h.label} days` }))}
              />
            </Panel>
            <Panel title="To list it well" meta="From this photo and the quickest similar listings">
              <ol className="space-y-2 text-sm">
                {tips.map((t, i) => (
                  <li key={t} className="flex gap-3">
                    <span className="num flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-surface-3 text-xs font-medium">{i + 1}</span>
                    <span>{t}</span>
                  </li>
                ))}
              </ol>
            </Panel>
          </div>

          {market.quick_listings && market.slow_listings ? (
            <Panel title="Quickest vs slowest quarter of similar listings" flush>
              <DataTable
                caption="Listing habits of quick and slow similar listings"
                rows={[
                  { k: "Days listed (median)", q: num(market.quick_listings.days_listed_median), s: num(market.slow_listings.days_listed_median) },
                  { k: "Description length (characters)", q: num(market.quick_listings.description_length), s: num(market.slow_listings.description_length) },
                  { k: "Options listed", q: num(market.quick_listings.options_count), s: num(market.slow_listings.options_count) },
                  { k: "Trim stated", q: `${Math.round(100 * market.quick_listings.share_with_trim)}%`, s: `${Math.round(100 * market.slow_listings.share_with_trim)}%` },
                ]}
                rowKey={(r) => r.k}
                columns={[
                  { key: "k", label: "Measure", render: (r) => r.k },
                  { key: "q", label: "Quickest quarter", numeric: true, render: (r) => <span className="font-medium text-ok">{r.q}</span> },
                  { key: "s", label: "Slowest quarter", numeric: true, render: (r) => r.s },
                ]}
              />
            </Panel>
          ) : null}

          <Panel title="Similar listings" meta="Shortest time listed first" flush>
            <DataTable
              caption="Example similar listings"
              rows={market.examples}
              rowKey={(r) => `${r.title}-${r.dealer}-${r.mileage}-${r.days_listed}`}
              fixed
              columns={[
                { key: "title", label: "Vehicle", className: "max-w-0", render: (r) => <span className="block truncate font-medium">{r.title}</span> },
                { key: "dealer", label: "Dealer", width: "220px", className: "max-w-0", render: (r) => <span className="block truncate text-ink-2">{r.dealer}</span> },
                { key: "city", label: "City", width: "140px", className: "max-w-0", render: (r) => <span className="block truncate text-ink-2">{r.city}</span> },
                { key: "mileage", label: "Mileage", width: "96px", numeric: true, render: (r) => num(r.mileage) },
                { key: "price", label: "Listed at", width: "104px", numeric: true, render: (r) => usd(r.price) },
                { key: "days", label: "Days listed", width: "104px", numeric: true, render: (r) => r.days_listed },
              ]}
            />
            <p className="border-t border-line px-4 py-2 text-xs text-ink-3">
              {market.source}. {market.note}{" "}
              <Link href={`/inventory?q=${encodeURIComponent(market.make_model.split(" ").slice(1).join(" "))}`} className="link">
                Find this model on your lot
              </Link>
            </p>
          </Panel>
        </>
      ) : marketBusy ? (
        <Skeleton className="h-40 w-full rounded-xl" />
      ) : null}
    </div>
  );
}
