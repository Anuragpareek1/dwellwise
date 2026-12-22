import { describe, expect, it } from "vitest";

import { query } from "../lib/api";
import { barWidth, days, pricePosition, rarity, signedDays } from "../lib/format";

describe("format", () => {
  it("pluralises days", () => {
    expect(days(1)).toBe("1 day");
    expect(days(39)).toBe("39 days");
    expect(signedDays(-4.4)).toBe("-4 days");
    expect(signedDays(12.6)).toBe("+13 days");
  });

  it("states price position without any amount", () => {
    expect(pricePosition(86.2, 29)).toBe("Priced above 86% of 29 similar cars");
    expect(pricePosition(20, 12)).toBe("Priced below 80% of 12 similar cars");
    expect(pricePosition(100, 33)).toBe("Priced above all 33 similar cars");
    expect(pricePosition(86, 29)).not.toMatch(/[$₹€£]|\d{3,}/);
  });

  it("describes how unusual a delay is", () => {
    expect(rarity(64)).toBe("Common");
    expect(rarity(4.2)).toBe("Only 4% of similar cars");
    expect(rarity(0.2)).toBe("Fewer than 1% of similar cars");
  });

  it("sizes bars", () => {
    expect(barWidth(0, 10)).toBe(0);
    expect(barWidth(5, 10)).toBe(50);
    expect(barWidth(0.01, 10)).toBe(2);
    expect(barWidth(20, 10)).toBe(100);
  });

  it("builds query strings and skips empty values", () => {
    expect(query({ status: "aging", store: "", q: undefined })).toBe("?status=aging");
    expect(query({})).toBe("");
  });
});
