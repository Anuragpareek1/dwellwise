"use client";

import Link from "next/link";
import { useState } from "react";

import { api } from "@/lib/api";
import type { AskResponse } from "@/lib/types";

import { Button, Panel, StatusDot } from "./ui";

const STARTERS = [
  "What should I fix first today?",
  "Why are Camrys aging?",
  "Which store is slowest for trucks?",
  "Show cars with no photos",
];

// Plain-English questions about the lot, answered from the data. Works offline.
export function AskBox({ className = "" }: { className?: string }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [answer, setAnswer] = useState<AskResponse | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function ask(question: string) {
    if (!question.trim()) return;
    setQ(question);
    setBusy(true);
    setError(null);
    try {
      setAnswer(await api.ask(question));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Panel
      title="Ask"
      meta={answer ? (answer.source === "llm" ? "Answered with the LLM" : "Answered from lot data") : "Answered from lot data"}
      flush
      className={className}
    >
      <div className="p-4">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void ask(q);
          }}
        >
          <label className="sr-only" htmlFor="ask-input">
            Question
          </label>
          <input
            id="ask-input"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            maxLength={300}
            placeholder="How many SUVs are aging at Lakeside?"
            className="field min-w-0 flex-1"
          />
          <Button type="submit" variant="primary" disabled={busy || !q.trim()}>
            {busy ? "Asking…" : "Ask"}
          </Button>
        </form>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
          {(answer?.suggestions.length ? answer.suggestions : STARTERS).map((s) => (
            <button key={s} type="button" onClick={() => void ask(s)} className="text-xs text-ink-3 hover:text-primary-fg">
              {s}
            </button>
          ))}
        </div>
        {error ? <p className="mt-2 text-xs text-aging">{error}</p> : null}
      </div>
      {answer ? (
        <div className="border-t border-line" aria-live="polite">
          <p className="whitespace-pre-line px-4 py-3 text-sm">{answer.answer}</p>
          {answer.cars.length ? (
            <ul className="divide-y divide-line border-t border-line">
              {answer.cars.map((c) => (
                <li key={c.vin}>
                  <Link href={`/vehicle/${c.vin}`} className="flex h-9 items-center gap-3 px-4 text-sm hover:bg-surface-2">
                    <span className="min-w-0 flex-1 truncate font-medium">{c.title}</span>
                    <span className="text-xs text-ink-3">{c.store_name}</span>
                    <span className="num w-12 text-right text-xs text-ink-3">{c.gap_days > 0 ? `+${Math.round(c.gap_days)}d` : ""}</span>
                    <span className="w-20">
                      <StatusDot status={c.status} />
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
      ) : null}
    </Panel>
  );
}
