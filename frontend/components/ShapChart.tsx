import type { ShapGroup } from "@/lib/types";

// Exact TreeSHAP values, grouped, shown as the % change each group makes to predicted days
// compared with an average car. Right means slower, left means faster.
export function ShapChart({ groups }: { groups: ShapGroup[] }) {
  const max = Math.max(5, ...groups.map((g) => Math.abs(g.effect_pct)));
  return (
    <ul className="space-y-2 text-sm">
      {groups.map((g) => {
        const width = (Math.abs(g.effect_pct) / max) * 50;
        const slower = g.effect_pct > 0;
        return (
          <li key={g.group} className="grid grid-cols-[150px_1fr_48px] items-center gap-3">
            <span className="truncate text-ink-2">{g.label}</span>
            <span className="relative h-2 rounded-sm bg-surface-3">
              <span className="absolute left-1/2 top-[-3px] h-[14px] w-px bg-line-strong" aria-hidden="true" />
              <span
                className="absolute top-0 h-full rounded-sm"
                style={{
                  width: `${width}%`,
                  left: slower ? "50%" : `${50 - width}%`,
                  background: slower ? "var(--chart-1)" : "var(--ok)",
                }}
              />
            </span>
            <span className="num text-right font-medium">
              {g.effect_pct > 0 ? "+" : ""}
              {g.effect_pct.toFixed(0)}%
            </span>
          </li>
        );
      })}
    </ul>
  );
}
