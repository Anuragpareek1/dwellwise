"use client";

import { useEffect, useRef } from "react";

import { api } from "@/lib/api";
import { miles, pricePosition } from "@/lib/format";
import { useApi } from "@/lib/useApi";

import { Button, ErrorBox, LoadingRows } from "./ui";

const money = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;

/** The comparable cars behind the price position. Evidence only, never a price suggestion. */
export function EvidenceDrawer({
  vin,
  ownPrice,
  likeForLike,
  onClose,
}: {
  vin: string;
  ownPrice: number;
  likeForLike: number;
  onClose: () => void;
}) {
  const comps = useApi(() => api.comparables(vin), vin);
  const closeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    closeRef.current?.querySelector("button")?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const c = comps.data;
  return (
    <div className="fixed inset-0 z-40 flex justify-end bg-black/30" onClick={onClose}>
      <aside
        role="dialog"
        aria-modal="true"
        aria-labelledby="evidence-title"
        className="flex h-full w-full max-w-[720px] flex-col border-l border-line bg-surface-solid"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-line px-4">
          <h2 id="evidence-title" className="text-sm font-semibold">
            Comparable cars
          </h2>
          <div ref={closeRef}>
            <Button size="sm" onClick={onClose}>
              Close
            </Button>
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {comps.error ? (
            <div className="p-4">
              <ErrorBox message={comps.error} />
            </div>
          ) : null}
          {comps.loading ? <LoadingRows rows={6} /> : null}
          {c ? (
            <>
              <dl className="grid grid-cols-2 divide-x divide-line border-b border-line text-sm">
                <div className="px-4 py-3">
                  <dt className="text-xs text-ink-3">Raw position</dt>
                  <dd className="font-medium">{pricePosition(c.price_percentile, c.count)}</dd>
                </div>
                <div className="px-4 py-3">
                  <dt className="text-xs text-ink-3">Like for like (mileage, age)</dt>
                  <dd className="font-medium">{pricePosition(likeForLike, c.count)}</dd>
                </div>
              </dl>
              <p className="border-b border-line px-4 py-2 text-xs text-ink-3">
                {c.count} cars · {c.level_label} · listed within {c.window_days} days · this car listed at {money(ownPrice)}. Shown as
                evidence; DwellWise does not suggest prices.
              </p>
              <table className="dt">
                <caption className="sr-only">Comparable cars</caption>
                <thead>
                  <tr>
                    <th scope="col">Vehicle</th>
                    <th scope="col" className="r">Mileage</th>
                    <th scope="col" className="r">Listed price</th>
                    <th scope="col">Listed</th>
                    <th scope="col">Outcome</th>
                  </tr>
                </thead>
                <tbody>
                  {c.comparables.map((row) => (
                    <tr key={row.vin} className="group">
                      <td>
                        <span className="font-medium">{row.title}</span>
                        <span className="ml-2 font-mono text-xs text-ink-3 opacity-0 group-hover:opacity-100">{row.vin}</span>
                      </td>
                      <td className="r num">{miles(row.mileage)}</td>
                      <td className="r num">{money(row.list_price)}</td>
                      <td className="num text-ink-2">{row.date_listed}</td>
                      <td className="text-ink-2">{row.sold ? `Sold in ${row.days}d` : `On lot ${row.days}d`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          ) : null}
        </div>
      </aside>
    </div>
  );
}
