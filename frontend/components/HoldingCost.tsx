"use client";

import { useEffect, useRef, useState } from "react";

import { CURRENCIES, type Currency, money, useHoldingCost } from "@/lib/settings";

/** Header control: shows the holding cost per car per day and lets the dealer change it. */
export function HoldingCostControl() {
  const [cost, setCost] = useHoldingCost();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(String(cost.perDay));
  const [currency, setCurrency] = useState<Currency>(cost.currency);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setDraft(String(cost.perDay));
    setCurrency(cost.currency);
  }, [cost, open]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open]);

  const value = Number(draft);
  const valid = Number.isFinite(value) && value >= 0 && value <= 100_000;

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="inline-flex h-8 items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface-solid px-3 text-sm hover:border-line-strong"
        title="Holding cost per car per day"
      >
        <span className="text-ink-3">Holding cost</span>
        <span className="num font-medium">{money(cost.perDay, cost.currency)}</span>
        <span className="text-ink-3">/ car / day</span>
      </button>
      {open ? (
        <form
          className="absolute right-0 top-full z-40 mt-1 w-72 rounded-md border border-line bg-surface-solid p-3 shadow-lg"
          onSubmit={(e) => {
            e.preventDefault();
            if (!valid) return;
            setCost({ perDay: value, currency });
            setOpen(false);
          }}
        >
          <p className="text-sm font-medium">Holding cost per car per day</p>
          <p className="mt-0.5 text-xs text-ink-3">Floorplan interest, lot space and depreciation. Saved in this browser.</p>
          <div className="mt-3 flex gap-2">
            <label>
              <span className="sr-only">Currency</span>
              <select value={currency} onChange={(e) => setCurrency(e.target.value as Currency)} className="field">
                {CURRENCIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex-1">
              <span className="sr-only">Amount per day</span>
              <input
                type="number"
                min={0}
                step={1}
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                className="field num w-full text-right"
                autoFocus
              />
            </label>
          </div>
          {!valid ? <p className="mt-1 text-xs text-aging">Enter an amount from 0 to 100,000.</p> : null}
          <div className="mt-3 flex justify-end gap-2">
            <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-md px-3 text-sm text-ink-2 hover:bg-surface-2">
              Cancel
            </button>
            <button
              type="submit"
              disabled={!valid}
              className="h-8 rounded-md bg-primary px-3 text-sm font-medium text-on-primary hover:bg-primary-hover disabled:opacity-50"
            >
              Save
            </button>
          </div>
        </form>
      ) : null}
    </div>
  );
}
