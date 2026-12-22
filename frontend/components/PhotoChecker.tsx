"use client";

import { useState } from "react";

import { api } from "@/lib/api";
import type { PhotoScore } from "@/lib/types";

import { Button } from "./ui";

// Upload real photos and score them: brightness, blur (variance of the Laplacian) and a set score.
export function PhotoChecker() {
  const [files, setFiles] = useState<File[]>([]);
  const [angles, setAngles] = useState(0);
  const [result, setResult] = useState<PhotoScore | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function check() {
    setBusy(true);
    setError(null);
    try {
      setResult(await api.scorePhotos(files, angles));
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <label className="inline-flex h-8 shrink-0 cursor-pointer items-center whitespace-nowrap rounded-md border border-line bg-surface px-3 text-sm font-medium hover:bg-surface-2 focus-within:border-primary">
          Choose photos
          <input
            type="file"
            accept="image/jpeg,image/png"
            multiple
            onChange={(e) => setFiles(Array.from(e.target.files ?? []))}
            className="sr-only"
          />
        </label>
        <span className="min-w-0 flex-1 truncate text-xs text-ink-3">{files.length ? `${files.length} selected` : ""}</span>
        <label>
          <span className="sr-only">Angles covered</span>
          <select value={angles} onChange={(e) => setAngles(Number(e.target.value))} className="field">
            {[0, 1, 2, 3, 4, 5, 6].map((n) => (
              <option key={n} value={n}>
                {n}/6 angles
              </option>
            ))}
          </select>
        </label>
        <Button disabled={!files.length || busy} onClick={check}>
          {busy ? "Checking…" : `Check${files.length ? ` ${files.length}` : ""}`}
        </Button>
      </div>
      {error ? <p className="text-xs text-aging">{error}</p> : null}
      {result ? (
        <div className="space-y-2">
          <p>
            Score <strong className="num">{result.photo_score}/100</strong> <span className="text-ink-3">· {result.count} photos</span>
          </p>
          {result.tips.length ? (
            <ul className="list-disc pl-4 text-xs text-ink-2">
              {result.tips.map((t) => (
                <li key={t}>{t}</li>
              ))}
            </ul>
          ) : (
            <p className="text-xs text-ok">No problems found.</p>
          )}
          <table className="dt compact">
            <caption className="sr-only">Photo measurements</caption>
            <thead>
              <tr>
                <th scope="col">File</th>
                <th scope="col" className="r">Brightness</th>
                <th scope="col" className="r">Sharpness</th>
                <th scope="col">Flags</th>
              </tr>
            </thead>
            <tbody>
              {result.photos.map((p, i) => (
                <tr key={`${p.filename}-${i}`}>
                  <td className="max-w-40 truncate">{p.filename}</td>
                  <td className="r num">{p.brightness}</td>
                  <td className="r num">{p.sharpness}</td>
                  <td className="text-aging">{[p.is_dark ? "dark" : "", p.is_blurry ? "blurry" : ""].filter(Boolean).join(", ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-xs text-ink-3">JPEG or PNG · measured on the server for brightness and blur · nothing is stored.</p>
      )}
    </div>
  );
}
