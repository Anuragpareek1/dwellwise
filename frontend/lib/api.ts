// Calls to the DwellWise API. The base URL comes from NEXT_PUBLIC_API_URL.
// The default is 127.0.0.1, not localhost: on Windows, "localhost" can resolve to the IPv6
// address ::1 while uvicorn listens on IPv4 only.

import type {
  AskResponse,
  ComparablesResponse,
  Dataset,
  Impact,
  IdentifyResult,
  MarketContext,
  OutlookCurve,
  ImportResult,
  Insight,
  PeerStory,
  SellCurve,
  Explanation,
  FixQueue,
  ModelMetrics,
  PhotoScore,
  RewriteResponse,
  StoreSummary,
  Summary,
  VehicleDetail,
  VehicleList,
  WhatIfRequest,
  WhatIfResponse,
} from "./types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:8000").replace(
  /\/$/,
  "",
);

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

async function detail(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") return body.detail;
  } catch {
    // not JSON
  }
  return `The server answered ${response.status}.`;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}${path}`, init);
  } catch {
    throw new ApiError(
      `Can't reach the DwellWise API at ${API_URL}. Is the backend running?`,
      0,
    );
  }
  if (!response.ok) throw new ApiError(await detail(response), response.status);
  return (await response.json()) as T;
}

export function query(params: Record<string, string | boolean | undefined | null>): string {
  const q = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") q.set(key, String(value));
  }
  const text = q.toString();
  return text ? `?${text}` : "";
}

const json = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

export const api = {
  summary: () => request<Summary>("/api/summary"),
  vehicles: (params: { status?: string; store?: string; at_risk?: boolean; q?: string; sort?: string }) =>
    request<VehicleList>(`/api/vehicles${query(params)}`),
  vehicle: (vin: string) => request<VehicleDetail>(`/api/vehicles/${encodeURIComponent(vin)}`),
  explain: (vin: string) => request<Explanation>(`/api/vehicles/${encodeURIComponent(vin)}/explain`),
  comparables: (vin: string) =>
    request<ComparablesResponse>(`/api/vehicles/${encodeURIComponent(vin)}/comparables`),
  whatif: (vin: string, body: WhatIfRequest) =>
    request<WhatIfResponse>(`/api/vehicles/${encodeURIComponent(vin)}/whatif`, json(body)),
  rewrite: (vin: string) =>
    request<RewriteResponse>(`/api/vehicles/${encodeURIComponent(vin)}/rewrite`, { method: "POST" }),
  curve: (vin: string) => request<SellCurve>(`/api/vehicles/${encodeURIComponent(vin)}/curve`),
  peers: (vin: string) => request<PeerStory>(`/api/vehicles/${encodeURIComponent(vin)}/peers`),
  insights: () => request<Insight[]>("/api/insights"),
  ask: (question: string) => request<AskResponse>("/api/ask", json({ question })),
  stores: () => request<StoreSummary[]>("/api/stores"),
  fixes: (params: { store?: string; limit?: string }) => request<FixQueue>(`/api/fixes${query(params)}`),
  metrics: () => request<ModelMetrics>("/api/model/metrics"),
  outlook: (days = 30) => request<OutlookCurve>(`/api/outlook?days=${days}`),
  identify: (file: File) => {
    const form = new FormData();
    form.append("file", file);
    return request<IdentifyResult>("/api/identify", { method: "POST", body: form });
  },
  market: (p: { make_model: string; year?: number; mileage?: number; price?: number }) =>
    request<MarketContext>(
      `/api/market${query({
        make_model: p.make_model,
        year: p.year ? String(p.year) : undefined,
        mileage: p.mileage != null ? String(p.mileage) : undefined,
        price: p.price ? String(p.price) : undefined,
      })}`,
    ),
  impact: () => request<Impact>("/api/impact"),
  dataset: () => request<Dataset>("/api/dataset"),
  templateUrl: `${API_URL}/api/import/template`,
  importCsv: (file: File, dryRun: boolean) => {
    const form = new FormData();
    form.append("file", file);
    return request<ImportResult>(`/api/import${query({ dry_run: dryRun ? "true" : undefined })}`, {
      method: "POST",
      body: form,
    });
  },
  resetData: () => request<Dataset>("/api/import/reset", { method: "POST" }),
  scorePhotos: (files: File[], angles: number) => {
    const form = new FormData();
    for (const file of files) form.append("files", file);
    return request<PhotoScore>(`/api/photos/score${query({ angles: String(angles) })}`, {
      method: "POST",
      body: form,
    });
  },
};
