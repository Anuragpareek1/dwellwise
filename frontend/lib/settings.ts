"use client";

// Dealer settings kept in this browser. Holding cost is what a car costs to keep on the lot per
// day (floorplan interest, lot space, depreciation). It is a cost, never a price suggestion.

import { useEffect, useState } from "react";

export const CURRENCIES = ["$", "₹", "€", "£"] as const;
export type Currency = (typeof CURRENCIES)[number];
export interface HoldingCost {
  perDay: number;
  currency: Currency;
}

const KEY = "dw-holding-cost";
const DEFAULT: HoldingCost = { perDay: 45, currency: "$" };
const EVENT = "dw-holding-cost-change";

function read(): HoldingCost {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "null") as HoldingCost | null;
    if (v && Number.isFinite(v.perDay) && CURRENCIES.includes(v.currency)) return v;
  } catch {
    // nothing saved
  }
  return DEFAULT;
}

export function useHoldingCost(): [HoldingCost, (v: HoldingCost) => void] {
  const [value, setValue] = useState<HoldingCost>(DEFAULT);
  useEffect(() => {
    setValue(read());
    const sync = () => setValue(read());
    window.addEventListener(EVENT, sync);
    return () => window.removeEventListener(EVENT, sync);
  }, []);
  function save(v: HoldingCost) {
    try {
      localStorage.setItem(KEY, JSON.stringify(v));
    } catch {
      // storage blocked: keep for this page
    }
    setValue(v);
    window.dispatchEvent(new Event(EVENT));
  }
  return [value, save];
}

export function money(amount: number, currency: Currency): string {
  const n = Math.round(amount);
  if (Math.abs(n) >= 100_000) return `${currency}${(n / 1000).toLocaleString("en-US", { maximumFractionDigits: 0 })}k`;
  return `${currency}${n.toLocaleString("en-US")}`;
}

/** Who usually does each fix on a dealer lot. */
export const FIX_OWNER: Record<string, string> = {
  add_photos: "Photographer",
  add_angles: "Photographer",
  reshoot: "Photographer",
  listing_fields: "Merchandiser",
  description: "Merchandiser",
  store_transfer: "Inventory manager",
};

export const DONE_KEY = "dw-fixes-done";
