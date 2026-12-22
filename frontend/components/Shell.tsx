"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import {
  IconCamera,
  IconCar,
  IconChart,
  IconChevronRight,
  IconOverview,
  IconStore,
  IconTrend,
  IconUpload,
  IconWrench,
} from "./Icons";
import { QuickSearch } from "./QuickSearch";
import { api } from "@/lib/api";
import { useApi } from "@/lib/useApi";
import { ThemeToggle } from "./ThemeToggle";

const GROUPS = [
  {
    label: "Today",
    items: [
      { href: "/check", label: "Check a car", icon: IconCamera },
      { href: "/", label: "Overview", icon: IconOverview },
      { href: "/fixes", label: "Fix queue", icon: IconWrench },
    ],
  },
  {
    label: "Lot",
    items: [
      { href: "/inventory", label: "Inventory", icon: IconCar },
      { href: "/stores", label: "Stores", icon: IconStore },
    ],
  },
  {
    label: "Analysis",
    items: [
      { href: "/impact", label: "Impact", icon: IconTrend },
      { href: "/model", label: "Model", icon: IconChart },
    ],
  },
  {
    label: "Settings",
    items: [{ href: "/data", label: "Data", icon: IconUpload }],
  },
];
const NAV = GROUPS.flatMap((g) => g.items);

function crumbs(
  path: string,
): { label: string; href?: string; group?: string }[] {
  if (path.startsWith("/vehicle/")) {
    const vin = decodeURIComponent(path.split("/")[2] ?? "");
    return [
      { label: "Lot", group: "y" },
      { label: "Inventory", href: "/inventory" },
      { label: vin },
    ];
  }
  const g = GROUPS.find((gr) => gr.items.some((i) => isActive(path, i.href)));
  const item = NAV.find((i) => isActive(path, i.href));
  return g && item
    ? [{ label: g.label, group: "y" }, { label: item.label }]
    : [];
}

function Breadcrumbs({ path }: { path: string }) {
  const items = crumbs(path);
  return (
    <nav aria-label="Breadcrumb" className="hidden min-w-0 md:block">
      <ol className="flex items-center gap-1.5 text-sm">
        {items.map((c, i) => (
          <li key={c.label} className="flex min-w-0 items-center gap-1.5">
            {i > 0 ? (
              <IconChevronRight className="h-3.5 w-3.5 shrink-0 text-ink-3" />
            ) : null}
            {c.href ? (
              <Link href={c.href} className="text-ink-3 hover:text-ink">
                {c.label}
              </Link>
            ) : (
              <span
                aria-current={i === items.length - 1 ? "page" : undefined}
                className={`truncate ${i === items.length - 1 ? "font-medium text-ink" : "text-ink-3"} ${c.label.length > 12 && i > 1 ? "font-mono text-xs" : ""}`}
              >
                {c.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

function isActive(path: string, href: string): boolean {
  if (href === "/") return path === "/";
  if (href === "/inventory")
    return path.startsWith("/inventory") || path.startsWith("/vehicle");
  return path.startsWith(href);
}

function Brand() {
  return (
    <Link href="/" className="flex h-12 items-center gap-2 px-2">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/icon.svg" alt="" width={20} height={20} />
      <span className="text-sm font-semibold tracking-[-0.01em]">
        DwellWise
      </span>
    </Link>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const dataset = useApi(() => api.dataset(), "dataset");
  return (
    <div className="min-h-screen lg:pl-[220px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[220px] flex-col glass border-r border-line px-2 lg:flex">
        <Brand />
        <nav aria-label="Main" className="mt-2 space-y-4">
          {GROUPS.map((g) => (
            <div key={g.label}>
              <p className="px-2 pb-1 text-xs font-medium text-ink-3">
                {g.label}
              </p>
              <ul className="space-y-0.5">
                {g.items.map(({ href, label, icon: Icon }) => {
                  const active = isActive(path, href);
                  return (
                    <li key={href}>
                      <Link
                        href={href}
                        aria-current={active ? "page" : undefined}
                        className={`flex h-8 items-center gap-2 rounded-md px-2 text-sm font-medium transition-colors ${
                          active
                            ? "bg-surface-3 text-ink"
                            : "text-ink-2 hover:bg-surface-2 hover:text-ink"
                        }`}
                      >
                        <Icon
                          className={`h-4 w-4 ${active ? "text-ink" : "text-ink-3"}`}
                        />
                        {label}
                      </Link>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
        <div className="mt-auto space-y-1 border-t border-line py-2">
          <ThemeToggle />
          <p className="px-2 pb-1 text-xs text-ink-3">
            {dataset.data?.lot_source === "kaggle"
              ? "Real Kaggle lot · sample sales history · no price advice"
              : "Synthetic data · no price advice"}
          </p>
        </div>
      </aside>

      <header className="glass sticky top-0 z-20 border-b border-line">
        <div className="flex h-12 items-center gap-3 px-4 lg:px-6">
          <div className="lg:hidden">
            <Brand />
          </div>
          <Breadcrumbs path={path} />
          <div className="ml-auto w-full max-w-[360px]">
            <QuickSearch />
          </div>
        </div>
        <nav aria-label="Main" className="border-t border-line lg:hidden">
          <ul className="flex gap-1 overflow-x-auto px-3 py-1">
            {NAV.map(({ href, label }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={isActive(path, href) ? "page" : undefined}
                  className={`block whitespace-nowrap rounded-md px-2 py-1 text-sm font-medium ${
                    isActive(path, href)
                      ? "bg-surface-3 text-ink"
                      : "text-ink-2"
                  }`}
                >
                  {label}
                </Link>
              </li>
            ))}
            <li className="ml-auto">
              <ThemeToggle />
            </li>
          </ul>
        </nav>
      </header>

      <main
        id="main"
        className="mx-auto max-w-[1600px] px-4 pb-12 pt-5 lg:px-6"
      >
        {children}
      </main>
    </div>
  );
}
