// Small display helpers. Kept pure so they can be unit tested.

import type { Effort, FactorName, Status } from "./types";

export const STATUS_LABEL: Record<Status, string> = {
  aging: "Aging",
  watch: "Watch",
  on_track: "On track",
};

// One accent: factors are told apart by their labels, not by hue.
export const FACTOR_COLOR: Record<FactorName | "unexplained" | "expected", string> = {
  photos: "var(--chart-1)",
  listing: "var(--chart-1)",
  price: "var(--chart-1)",
  store: "var(--chart-1)",
  unexplained: "var(--chart-muted)",
  expected: "var(--chart-total)",
};

export const STATUS_COLOR: Record<Status, string> = {
  aging: "var(--aging)",
  watch: "var(--watch)",
  on_track: "var(--ok)",
};

export const FACTOR_LABEL: Record<FactorName, string> = {
  photos: "Photo quality",
  listing: "Listing completeness",
  price: "Price position",
  store: "Store fit",
};

export const EFFORT_LABEL: Record<Effort, string> = {
  low: "Quick",
  medium: "Some work",
  high: "Big move",
};

export const EFFORT_SHORT: Record<Effort, string> = {
  low: "Low",
  medium: "Med",
  high: "High",
};

export function days(value: number, digits = 0): string {
  const n = Number(value.toFixed(digits));
  return `${n.toLocaleString("en-US")} ${Math.abs(n) === 1 ? "day" : "days"}`;
}

export function signedDays(value: number): string {
  const rounded = Math.round(value);
  if (rounded === 0) return "0 days";
  return `${rounded > 0 ? "+" : "-"}${days(Math.abs(rounded))}`;
}

export function miles(value: number): string {
  return `${Math.round(value).toLocaleString("en-US")} mi`;
}

export function pct(value: number, digits = 0): string {
  return `${value.toFixed(digits)}%`;
}

// "Priced above 86% of 29 similar cars." Position only, never an amount or a direction.
export function pricePosition(percentile: number, count: number): string {
  if (percentile >= 99.5) return `Priced above all ${count} similar cars`;
  if (percentile <= 0.5) return `Priced below all ${count} similar cars`;
  if (percentile >= 50) return `Priced above ${Math.round(percentile)}% of ${count} similar cars`;
  return `Priced below ${Math.round(100 - percentile)}% of ${count} similar cars`;
}

// How unusual is it to still be unsold after this many days?
export function rarity(exceedancePct: number): string {
  if (exceedancePct >= 50) return "Common";
  if (exceedancePct >= 20) return `${Math.round(exceedancePct)}% of similar cars`;
  if (exceedancePct >= 1) return `Only ${Math.round(exceedancePct)}% of similar cars`;
  return "Fewer than 1% of similar cars";
}

// Width for a bar, as a percentage of the largest value, never below a visible sliver.
export function barWidth(value: number, max: number): number {
  if (max <= 0 || value <= 0) return 0;
  return Math.max(2, Math.min(100, (value / max) * 100));
}

export function shortDate(iso: string): string {
  const d = new Date(`${iso}T00:00:00`);
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}
