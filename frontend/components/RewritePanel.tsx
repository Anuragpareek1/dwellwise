"use client";

import { useState } from "react";

import { api } from "@/lib/api";
import type { RewriteResponse } from "@/lib/types";

import { Button } from "./ui";

export function RewritePanel({ vin }: { vin: string }) {
  const [draft, setDraft] = useState<RewriteResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  async function run() {
    setBusy(true);
    setError(null);
    setCopied(false);
    try {
      setDraft(await api.rewrite(vin));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex items-center gap-2">
        <Button onClick={run} disabled={busy}>
          {busy ? "Drafting…" : draft ? "Draft again" : "Draft description"}
        </Button>
        {draft ? (
          <Button
            variant="ghost"
            onClick={() => navigator.clipboard.writeText(draft.draft).then(() => setCopied(true))}
          >
            {copied ? "Copied" : "Copy"}
          </Button>
        ) : null}
        <span className="ml-auto truncate text-xs text-ink-3">
          {draft ? (draft.source === "llm" ? "LLM draft" : "Template from listing fields") : "Fills listing gaps"}
        </span>
      </div>
      {error ? <p className="text-xs text-aging">{error}</p> : null}
      {draft ? (
        <>
          <textarea
            readOnly
            value={draft.draft}
            rows={6}
            aria-label="Description draft"
            className="w-full rounded-md border border-line p-2 text-sm"
          />
          <p className="text-xs text-ink-3">
            {draft.llm_enabled ? "" : "LLM off (set LLM_PROVIDER). "}
            {draft.note}
          </p>
        </>
      ) : null}
    </div>
  );
}
