import { EFFORT_SHORT, FACTOR_LABEL } from "@/lib/format";
import type { FixAction } from "@/lib/types";

/** Each fix on one line: tick, label, effort, days saved on its own. */
export function FixChecklist({
  fixes,
  checked,
  onToggle,
  priceNote,
}: {
  fixes: FixAction[];
  checked: Set<string>;
  onToggle: (key: string) => void;
  priceNote: string;
}) {
  return (
    <div>
      {fixes.length === 0 ? <p className="px-4 py-3 text-sm text-ink-3">Listing is at best practice.</p> : null}
      <ul className="divide-y divide-line">
        {fixes.map((fix) => (
          <li key={fix.key}>
            <label
              className="flex h-10 cursor-pointer items-center gap-3 px-4 text-sm hover:bg-surface-2"
              title={`${FACTOR_LABEL[fix.factor]}: ${fix.title}`}
            >
              <input
                type="checkbox"
                className="h-3.5 w-3.5 shrink-0 accent-[var(--primary)]"
                checked={checked.has(fix.key)}
                onChange={() => onToggle(fix.key)}
              />
              <span className="min-w-0 flex-1 truncate">{fix.title}</span>
              <span className="w-9 shrink-0 text-xs text-ink-3">{EFFORT_SHORT[fix.effort]}</span>
              <span className="num w-12 shrink-0 text-right font-medium">−{fix.days_saved.toFixed(1)}d</span>
            </label>
          </li>
        ))}
      </ul>
      <p className="border-t border-line px-4 py-2 text-xs text-ink-3">{priceNote}</p>
    </div>
  );
}
