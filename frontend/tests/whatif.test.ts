import { describe, expect, it } from "vitest";

import type { VehicleDetail } from "../lib/types";
import { fixPatch, isEmpty, merge, missingAngles, missingFields } from "../lib/whatif";

const car = {
  photo_count: 18,
  features_count: 5,
  description_length: 140,
  angles: { front: true, rear: true, side: true, interior: false, dashboard: false, trunk: true },
  listing_checklist: [
    { label: "Trim", weight: 10, done: true },
    { label: "Service history", weight: 15, done: false },
    { label: "Vehicle history report", weight: 15, done: false },
    { label: "At least 8 listed features", weight: 20, done: false },
  ],
} as unknown as VehicleDetail;

describe("what-if requests", () => {
  it("maps fixes to listing levers only", () => {
    expect(fixPatch("add_photos", car, "S4")).toEqual({ add_photos: 7 });
    expect(missingAngles(car)).toEqual(["interior", "dashboard"]);
    expect(missingFields(car)).toEqual(["service_history", "history_report"]);
    expect(fixPatch("store_transfer", car, "S4")).toEqual({ store_id: "S4" });
    for (const key of ["add_photos", "add_angles", "reshoot", "listing_fields", "description", "store_transfer"]) {
      expect(JSON.stringify(fixPatch(key, car, "S4"))).not.toMatch(/price/i);
    }
  });

  it("merges ticked fixes with manual controls", () => {
    const merged = merge(fixPatch("add_photos", car, "S4"), { add_photos: 3, add_angles: ["trunk"] });
    expect(merged.add_photos).toBe(7);
    expect(merged.add_angles).toEqual(["trunk"]);
    expect(isEmpty(merge({}, {}))).toBe(true);
    expect(isEmpty(merged)).toBe(false);
  });
});
