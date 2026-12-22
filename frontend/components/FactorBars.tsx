import { barWidth } from "@/lib/format";
import type { Factor } from "@/lib/types";

/** One row per cause: label, bar, signed days; the detail sits underneath in muted text. */
export function FactorBars({ factors, onEvidence }: { factors: Factor[]; onEvidence: () => void }) {
  const max = Math.max(1, ...factors.map((f) => Math.abs(f.days)));
  return (
    <ul className="divide-y divide-line">
      {factors.map((f) => (
        <li key={f.factor} className="py-2 first:pt-0 last:pb-0">
          <div className="grid items-center gap-3 text-sm" style={{ gridTemplateColumns: "168px minmax(0,1fr) 72px" }}>
            <span className="truncate font-medium">{f.label}</span>
            <span className="h-2 rounded-sm bg-surface-3">
              <span
                className="block h-full rounded-sm"
                style={{ width: `${barWidth(Math.abs(f.days), max)}%`, background: f.days < 0 ? "var(--ok)" : "var(--chart-1)" }}
              />
            </span>
            <span className={`num text-right font-medium ${f.days <= -0.5 ? "text-ok" : ""}`}>
              {f.days >= 0.5 ? `+${Math.round(f.days)}d` : f.days <= -0.5 ? `${Math.round(f.days)}d` : "0d"}
            </span>
          </div>
          <p className="mt-0.5 truncate text-xs text-ink-3" title={f.detail}>
            {f.factor === "price" ? (
              <button type="button" onClick={onEvidence} className="link text-left">
                {f.detail}
              </button>
            ) : (
              f.detail
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
