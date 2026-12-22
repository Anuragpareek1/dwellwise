"use client";

// Shown instead of a bare "Internal Server Error" when a page fails, with the real message.
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <div role="alert" className="max-w-xl rounded-md border border-line bg-surface p-4 text-sm">
      <p className="font-semibold">This page hit an error</p>
      <p className="mt-1 break-words text-aging">{error.message || "Unknown error"}</p>
      <p className="mt-2 text-xs text-ink-3">Check the backend at http://127.0.0.1:8000/api/health, then retry.</p>
      <button
        type="button"
        onClick={reset}
        className="mt-3 h-8 whitespace-nowrap rounded-md border border-line px-3 text-sm font-medium hover:bg-surface-2"
      >
        Try again
      </button>
    </div>
  );
}
