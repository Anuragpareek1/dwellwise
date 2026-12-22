import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { breakdownSteps, DayWaterfall } from "../components/VehicleStory";
import { FactorBars } from "../components/FactorBars";
import { FixChecklist } from "../components/FixChecklist";
import { ShapChart } from "../components/ShapChart";
import { StatusPill } from "../components/ui";
import type { Explanation } from "../lib/types";
import sample from "./fixture-explain.json";

const e = sample as Explanation;

describe("vehicle components render a real explanation", () => {
  it("builds a waterfall that ends at days on the lot", () => {
    const steps = breakdownSteps(e);
    expect(steps[0].label).toBe("Expected");
    expect(steps.at(-1)?.value).toBe(e.days_on_lot);
    const deltas = steps.filter((s) => !s.total && s.label !== "Not explained").reduce((a, s) => a + s.value, 0);
    expect(Math.abs(e.expected_days + deltas - e.as_listed_days)).toBeLessThan(2);
    expect(renderToStaticMarkup(<DayWaterfall e={e} />)).toContain("Listing completeness");
  });

  it("lists factors, fixes and SHAP groups with no price advice", () => {
    const html = [
      renderToStaticMarkup(<FactorBars factors={e.factors} onEvidence={() => {}} />),
      renderToStaticMarkup(
        <FixChecklist fixes={e.fixes} checked={new Set()} onToggle={() => {}} priceNote={e.price_note} />,
      ),
      renderToStaticMarkup(<ShapChart groups={e.shap_groups} />),
    ].join("");
    expect(html).toContain("Add: Service history");
    expect(html).toContain("does not suggest prices");
    expect(html).not.toMatch(/\$\s?\d|reduce the price|lower the price/i);
  });

  it("shows status as text, not colour alone", () => {
    expect(renderToStaticMarkup(<StatusPill status="aging" />)).toContain("Aging");
    expect(renderToStaticMarkup(<StatusPill status="on_track" />)).toContain("On track");
  });
});
