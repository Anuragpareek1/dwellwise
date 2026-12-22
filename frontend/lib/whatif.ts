// Turns ticked fixes and manual what-if controls into one what-if request.
// Only listing levers exist here; there is no way to express a price change.

import type { Angle, ListingField, VehicleDetail, WhatIfRequest } from "./types";

export const ANGLES: Angle[] = ["front", "rear", "side", "interior", "dashboard", "trunk"];

const FIELD_BY_LABEL: Record<string, ListingField> = {
  Trim: "trim",
  "Service history": "service_history",
  "Vehicle history report": "history_report",
  "Exterior and interior colours": "colors",
};

export const FIELD_LABEL: Record<ListingField, string> = {
  trim: "Trim",
  service_history: "Service history",
  history_report: "Vehicle history report",
  colors: "Colours",
};

export function missingFields(car: VehicleDetail): ListingField[] {
  return car.listing_checklist
    .filter((row) => !row.done && FIELD_BY_LABEL[row.label])
    .map((row) => FIELD_BY_LABEL[row.label]);
}

export function missingAngles(car: VehicleDetail): Angle[] {
  return ANGLES.filter((a) => !car.angles[a]);
}

export function fixPatch(key: string, car: VehicleDetail, bestStore: string): WhatIfRequest {
  switch (key) {
    case "add_photos":
      return { add_photos: Math.max(0, 25 - car.photo_count) };
    case "add_angles":
      return { add_angles: missingAngles(car) };
    case "reshoot":
      return { reshoot_photos: true };
    case "listing_fields":
      return {
        add_fields: missingFields(car),
        features_count: Math.max(8, car.features_count),
      };
    case "description":
      return { description_length: Math.max(600, car.description_length) };
    case "store_transfer":
      return { store_id: bestStore };
    default:
      return {};
  }
}

const union = <T,>(a: T[] = [], b: T[] = []): T[] => Array.from(new Set([...a, ...b]));
const maxOf = (a?: number | null, b?: number | null): number | null =>
  a == null ? (b ?? null) : b == null ? a : Math.max(a, b);

export function merge(a: WhatIfRequest, b: WhatIfRequest): WhatIfRequest {
  return {
    add_photos: Math.max(a.add_photos ?? 0, b.add_photos ?? 0),
    reshoot_photos: Boolean(a.reshoot_photos || b.reshoot_photos),
    add_angles: union(a.add_angles, b.add_angles),
    add_fields: union(a.add_fields, b.add_fields),
    description_length: maxOf(a.description_length, b.description_length),
    features_count: maxOf(a.features_count, b.features_count),
    store_id: b.store_id ?? a.store_id ?? null,
  };
}

export function isEmpty(req: WhatIfRequest): boolean {
  return (
    !req.add_photos &&
    !req.reshoot_photos &&
    !(req.add_angles ?? []).length &&
    !(req.add_fields ?? []).length &&
    req.description_length == null &&
    req.features_count == null &&
    req.store_id == null
  );
}
