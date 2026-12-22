"use client";

import { useEffect, useState } from "react";

import { api } from "@/lib/api";
import type { ListingField, VehicleDetail, WhatIfRequest, WhatIfResponse } from "@/lib/types";
import { ANGLES, FIELD_LABEL, isEmpty, merge, missingFields } from "@/lib/whatif";

const STORE_NAMES: Record<string, string> = { S1: "Downtown", S2: "Airport Road", S3: "Lakeside", S4: "Valley" };

function Chip({ on, onChange, children }: { on: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label
      className={`flex h-7 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-md border px-2 text-xs ${
        on ? "border-primary bg-primary-soft text-ink" : "border-line text-ink-2 hover:border-line-strong"
      }`}
    >
      <input type="checkbox" className="sr-only" checked={on} onChange={onChange} />
      {children}
    </label>
  );
}

/** Listing levers only. There is no control for price. */
export function WhatIfPanel({ car, fromFixes }: { car: VehicleDetail; fromFixes: WhatIfRequest }) {
  const [manual, setManual] = useState<WhatIfRequest>({});
  const [result, setResult] = useState<WhatIfResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const req = merge(fromFixes, manual);
  const key = JSON.stringify(req);

  useEffect(() => {
    if (isEmpty(req)) {
      setResult(null);
      return;
    }
    let live = true;
    const timer = setTimeout(() => {
      api
        .whatif(car.vin, req)
        .then((r) => live && (setResult(r), setError(null)))
        .catch((e: unknown) => live && setError(e instanceof Error ? e.message : String(e)));
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, car.vin]);

  const toggle = <T,>(list: T[] | undefined, item: T): T[] =>
    (list ?? []).includes(item) ? (list ?? []).filter((x) => x !== item) : [...(list ?? []), item];
  const fields = missingFields(car);
  const missingAngles = ANGLES.filter((a) => !car.angles[a]);

  return (
    <div className="text-sm">
      <dl className="grid grid-cols-3 divide-x divide-line border-b border-line" aria-live="polite">
        <div className="px-4 py-2.5">
          <dt className="text-xs text-ink-3">As listed</dt>
          <dd className="num text-base font-semibold">{Math.round(car.as_listed_days)}d</dd>
        </div>
        <div className="px-4 py-2.5">
          <dt className="text-xs text-ink-3">After</dt>
          <dd className="num text-base font-semibold">{result ? `${Math.round(result.after_days)}d` : "–"}</dd>
        </div>
        <div className="px-4 py-2.5">
          <dt className="text-xs text-ink-3">Change</dt>
          <dd className={`num text-base font-semibold ${result && result.days_saved > 0 ? "text-ok" : ""}`}>
            {result ? `${result.days_saved >= 0 ? "−" : "+"}${Math.abs(result.days_saved).toFixed(1)}d` : "–"}
          </dd>
        </div>
      </dl>

      <div className="space-y-3 px-4 py-3">
        {error ? <p className="text-xs text-aging">{error}</p> : null}
        {result ? (
          <p className="text-xs text-ink-3">
            Photo score {result.before_photo_score} → {result.after_photo_score} · completeness {result.before_completeness} →{" "}
            {result.after_completeness}
          </p>
        ) : null}

        <label className="block">
          <span className="flex justify-between text-xs text-ink-3">
            <span>Add photos</span>
            <span className="num text-ink">+{manual.add_photos ?? 0}</span>
          </span>
          <input
            type="range"
            min={0}
            max={30}
            value={manual.add_photos ?? 0}
            onChange={(e) => setManual({ ...manual, add_photos: Number(e.target.value) })}
            className="mt-1 w-full accent-[var(--primary)]"
          />
        </label>

        <div className="flex flex-wrap gap-1.5">
          <Chip on={Boolean(manual.reshoot_photos)} onChange={() => setManual({ ...manual, reshoot_photos: !manual.reshoot_photos })}>
            Reshoot dark/blurry
          </Chip>
          {missingAngles.map((a) => (
            <Chip
              key={a}
              on={(manual.add_angles ?? []).includes(a)}
              onChange={() => setManual({ ...manual, add_angles: toggle(manual.add_angles, a) })}
            >
              + {a[0].toUpperCase() + a.slice(1)}
            </Chip>
          ))}
          {fields.map((f: ListingField) => (
            <Chip
              key={f}
              on={(manual.add_fields ?? []).includes(f)}
              onChange={() => setManual({ ...manual, add_fields: toggle(manual.add_fields, f) })}
            >
              + {FIELD_LABEL[f]}
            </Chip>
          ))}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <label className="block">
            <span className="text-xs text-ink-3">Description chars</span>
            <input
              type="number"
              min={0}
              max={5000}
              step={50}
              value={manual.description_length ?? car.description_length}
              onChange={(e) => setManual({ ...manual, description_length: Number(e.target.value) })}
              className="field num mt-1 w-full text-right"
            />
          </label>
          <label className="block">
            <span className="text-xs text-ink-3">Store</span>
            <select
              value={manual.store_id ?? car.store_id}
              onChange={(e) => setManual({ ...manual, store_id: e.target.value === car.store_id ? null : e.target.value })}
              className="field mt-1 w-full"
            >
              {Object.entries(STORE_NAMES).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                  {id === car.store_id ? " (current)" : ""}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="flex items-center justify-between text-xs text-ink-3">
          <span>Price is not a lever.</span>
          <button type="button" onClick={() => setManual({})} className="hover:text-ink">
            Reset
          </button>
        </div>
      </div>
    </div>
  );
}
