import { describe, expect, it } from "vitest";

import { toCsv } from "../lib/csv";

describe("csv export", () => {
  it("quotes commas and quotes", () => {
    expect(toCsv([{ a: "x,y", b: 'say "hi"', c: 3 }])).toBe('a,b,c\n"x,y","say ""hi""",3');
    expect(toCsv([])).toBe("");
  });
});
