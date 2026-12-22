"use client";

import { useRef, useState } from "react";

import { IconDownload, IconUpload } from "@/components/Icons";
import { Button, ErrorBox, MetricStrip, PageHeader, Panel, Skeleton } from "@/components/ui";
import { api } from "@/lib/api";
import { clearCache } from "@/lib/cache";
import type { Dataset, ImportResult } from "@/lib/types";
import { useApi } from "@/lib/useApi";

const COLUMNS: [string, string][] = [
  ["vin, store_id", "Vehicle ID and store (S1–S4)"],
  ["make, model, body_type, year, mileage", "The vehicle"],
  ["list_price, date_listed", "Listing basics (price is used for position only)"],
  ["photo_count, share_dark, share_blurry, angle_*", "Photos"],
  ["description_length, features_count, has_*", "Listing completeness"],
  ["segment_popularity", "Demand for the model, 0 to 1"],
  ["days_on_lot, sold, days_to_sell", "Outcome: sold rows train the model"],
];

export default function DataPage() {
  const [version, setVersion] = useState(0);
  const current = useApi(() => api.dataset(), `dataset-${version}`);
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [check, setCheck] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState<"" | "check" | "apply" | "reset">("");
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Dataset | null>(null);

  async function run(kind: "check" | "apply") {
    if (!file) return;
    setBusy(kind);
    setError(null);
    try {
      const r = await api.importCsv(file, kind === "check");
      setCheck(r);
      if (r.applied && r.dataset) {
        clearCache();
        setDone(r.dataset);
        setVersion((v) => v + 1);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  async function reset() {
    setBusy("reset");
    setError(null);
    try {
      await api.resetData();
      clearCache();
      setDone(null);
      setCheck(null);
      setFile(null);
      setVersion((v) => v + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy("");
    }
  }

  const d = current.data;
  return (
    <div className="space-y-4">
      <PageHeader
        title="Data"
        meta="Load your own inventory export. Everything is processed on this server; nothing leaves it."
        actions={
          <>
            <Button href={api.templateUrl}>
              <IconDownload className="h-4 w-4" /> Download template
            </Button>
            <Button onClick={reset} disabled={busy !== "" || d?.source === "sample"}>
              {busy === "reset" ? "Restoring…" : "Use sample data"}
            </Button>
          </>
        }
      />

      {current.error ? <ErrorBox message={current.error} /> : null}
      {d ? (
        <MetricStrip
          items={[
            {
              label: "Current data",
              value: d.lot_source === "kaggle" ? "Real Kaggle lot" : d.source === "upload" ? "Your inventory" : "Sample data",
              sub: d.lot_source === "kaggle" ? `Snapshot ${d.as_of_date}; sold history is sample data` : d.synthetic ? "Synthetic" : d.file,
            },
            { label: "Rows", value: d.rows.toLocaleString("en-US") },
            { label: "Sold (training history)", value: d.sold.toLocaleString("en-US") },
            { label: "On lot now", value: d.on_lot.toLocaleString("en-US") },
            { label: "Stores", value: d.stores.length, sub: d.stores.join(", ") },
          ]}
        />
      ) : !current.error ? (
        <Skeleton className="h-[78px] w-full rounded-lg" />
      ) : null}

      <div className="grid gap-4 xl:grid-cols-3">
        <Panel title="Import inventory" meta="CSV in the template format, up to 25 MB" className="xl:col-span-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={() => input.current?.click()}>
              <IconUpload className="h-4 w-4" /> Choose CSV
            </Button>
            <input
              ref={input}
              type="file"
              accept=".csv,text/csv"
              className="sr-only"
              aria-label="Inventory CSV"
              onChange={(e) => {
                setFile(e.target.files?.[0] ?? null);
                setCheck(null);
                setDone(null);
                setError(null);
              }}
            />
            <span className="min-w-0 flex-1 truncate text-sm text-ink-2">
              {file ? `${file.name} · ${(file.size / 1024).toFixed(0)} KB` : "No file chosen"}
            </span>
            <Button onClick={() => run("check")} disabled={!file || busy !== ""}>
              {busy === "check" ? "Checking…" : "Validate"}
            </Button>
            <Button variant="primary" onClick={() => run("apply")} disabled={!file || busy !== "" || (check !== null && !check.ok)}>
              {busy === "apply" ? "Importing and retraining…" : "Import"}
            </Button>
          </div>

          {error ? <p className="mt-3 text-sm text-aging">{error}</p> : null}

          {check ? (
            <div className="mt-4 rounded-md border border-line bg-surface-solid">
              <div className="flex h-10 items-center gap-2 border-b border-line px-4 text-sm font-medium">
                <span aria-hidden="true" className={`h-2 w-2 rounded-full ${check.ok ? "bg-ok" : "bg-aging"}`} />
                {check.ok
                  ? check.applied
                    ? "Imported. Every page now uses this inventory."
                    : "Valid. Ready to import."
                  : `${check.errors.length} problem${check.errors.length === 1 ? "" : "s"} to fix before importing`}
                {check.rows ? (
                  <span className="ml-auto text-xs font-normal text-ink-3">
                    {check.rows.total.toLocaleString("en-US")} rows · {check.rows.sold.toLocaleString("en-US")} sold ·{" "}
                    {check.rows.on_lot.toLocaleString("en-US")} on lot
                  </span>
                ) : null}
              </div>
              {check.errors.length ? (
                <ul className="divide-y divide-line">
                  {check.errors.map((e) => (
                    <li key={e} className="flex gap-3 px-4 py-2 text-sm">
                      <span className="w-14 shrink-0 text-xs font-medium text-aging">Error</span>
                      <span>{e}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {check.warnings.length ? (
                <ul className="divide-y divide-line border-t border-line">
                  {check.warnings.map((w) => (
                    <li key={w} className="flex gap-3 px-4 py-2 text-sm text-ink-2">
                      <span className="w-14 shrink-0 text-xs font-medium text-watch">Note</span>
                      <span>{w}</span>
                    </li>
                  ))}
                </ul>
              ) : null}
              {done ? (
                <div className="flex items-center gap-2 border-t border-line px-4 py-2">
                  <Button href="/" size="sm" variant="primary">
                    Open overview
                  </Button>
                  <Button href="/inventory" size="sm">
                    Open inventory
                  </Button>
                </div>
              ) : null}
            </div>
          ) : (
            <p className="mt-3 text-xs text-ink-3">
              Validate first to see problems without changing anything. Import replaces the data for every user of this server
              and retrains the model, which takes a few seconds. Use sample data restores the demo.
            </p>
          )}
        </Panel>

        <Panel title="Required columns" meta="See the template for exact names" flush>
          <table className="dt compact">
            <caption className="sr-only">Column groups in the template</caption>
            <tbody>
              {COLUMNS.map(([cols, what]) => (
                <tr key={cols}>
                  <td className="max-w-0 whitespace-normal py-2">
                    <span className="block font-mono text-xs">{cols}</span>
                    <span className="block text-xs text-ink-3">{what}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="border-t border-line px-4 py-2 text-xs text-ink-3">At least 300 sold rows are needed to train the model.</p>
        </Panel>
      </div>

      {d?.warnings.length ? (
        <Panel title="Notes on the current data" flush>
          <ul className="divide-y divide-line">
            {d.warnings.map((w) => (
              <li key={w} className="px-4 py-2 text-sm text-ink-2">
                {w}
              </li>
            ))}
          </ul>
        </Panel>
      ) : null}
    </div>
  );
}
