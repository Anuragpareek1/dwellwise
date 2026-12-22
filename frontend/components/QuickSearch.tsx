"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";

import { api } from "@/lib/api";
import { cached } from "@/lib/cache";
import type { VehicleSummary } from "@/lib/types";

import { IconSearch } from "./Icons";
import { StatusDot } from "./ui";

// Find any car on the lot by model, year or VIN. Press "/" anywhere to jump here.
export function QuickSearch() {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [cars, setCars] = useState<VehicleSummary[]>([]);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      if (e.key === "/" && !["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) {
        e.preventDefault();
        input.current?.focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function load() {
    if (cars.length) return;
    cached("vehicles-all", () => api.vehicles({}))
      .then((list) => setCars(list.vehicles))
      .catch(() => undefined);
  }

  const results = useMemo(() => {
    const term = q.trim().toLowerCase();
    if (!term) return [];
    return cars.filter((c) => `${c.title} ${c.vin} ${c.store_name}`.toLowerCase().includes(term)).slice(0, 8);
  }, [q, cars]);

  function go(vin: string) {
    setOpen(false);
    setQ("");
    router.push(`/vehicle/${vin}`);
  }

  return (
    <div className="relative w-full">
      <label className="flex h-8 items-center gap-2 rounded-md border border-line bg-surface-2 px-2.5 focus-within:border-primary focus-within:bg-surface">
        <IconSearch className="h-4 w-4 shrink-0 text-ink-3" />
        <span className="sr-only">Find a car</span>
        <input
          ref={input}
          role="combobox"
          aria-expanded={open && results.length > 0}
          aria-controls="quick-search-results"
          value={q}
          onFocus={() => {
            load();
            setOpen(true);
          }}
          onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => {
            setQ(e.target.value);
            setActive(0);
            setOpen(true);
          }}
          onKeyDown={(e) => {
            if (e.key === "ArrowDown") setActive((a) => Math.min(a + 1, results.length - 1));
            if (e.key === "ArrowUp") setActive((a) => Math.max(a - 1, 0));
            if (e.key === "Enter" && results[active]) go(results[active].vin);
            if (e.key === "Escape") setOpen(false);
          }}
          placeholder="Search model, year or VIN"
          className="h-full w-full border-0 bg-transparent text-sm outline-none"
        />
        <kbd className="hidden h-5 items-center rounded border border-line px-1.5 font-mono text-[11px] text-ink-3 sm:flex">/</kbd>
      </label>
      {open && results.length > 0 ? (
        <ul
          id="quick-search-results"
          role="listbox"
          className="absolute left-0 right-0 top-full z-40 mt-1 max-h-96 overflow-y-auto rounded-md border border-line bg-surface-solid py-1 shadow-lg"
        >
          {results.map((c, i) => (
            <li key={c.vin} role="option" aria-selected={i === active}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onMouseEnter={() => setActive(i)}
                onClick={() => go(c.vin)}
                className={`flex h-9 w-full items-center gap-3 px-3 text-left text-sm ${i === active ? "bg-surface-2" : ""}`}
              >
                <span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
                <span className="font-mono text-xs text-ink-3">{c.vin.slice(-8)}</span>
                <span className="num w-14 text-right text-xs text-ink-3">{c.days_on_lot}d</span>
                <span className="w-20">
                  <StatusDot status={c.status} />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
