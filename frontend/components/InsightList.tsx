import Link from "next/link";

import type { Insight } from "@/lib/types";

const KIND: Record<Insight["kind"], string> = { risk: "Risk", pattern: "Pattern", opportunity: "Opportunity" };

export function InsightList({ items }: { items: Insight[] }) {
  return (
    <ul className="divide-y divide-line">
      {items.map((i) => (
        <li key={i.id}>
          <Link href={i.href} className="grid grid-cols-[88px_1fr_56px] items-start gap-3 px-4 py-2.5 hover:bg-surface-2">
            <span className={`pt-px text-xs ${i.kind === "risk" ? "text-aging" : "text-ink-3"}`}>{KIND[i.kind]}</span>
            <span className="min-w-0">
              <span className="block text-sm font-medium">{i.headline}</span>
              <span className="block truncate text-xs text-ink-3" title={i.detail}>
                {i.detail}
              </span>
            </span>
            <span className="num pt-px text-right text-sm font-medium">{i.metric}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
