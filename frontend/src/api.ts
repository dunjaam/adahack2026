import type {
  HistoryResult,
  Municipality,
  OptimizeResult,
  SensorPayload,
  SimParams,
  SimResult,
} from "./types";

// Local dev: empty -> Vite proxy forwards /api to localhost:8000.
// Production: set VITE_API_URL at build time (e.g. https://zrakvizija-api.onrender.com).
const BASE = (import.meta.env.VITE_API_URL ?? "").replace(/\/$/, "");

/** Absolute URL for static assets the backend serves (e.g. /api/charts/foo.png). */
export const assetUrl = (path: string) => BASE + path;

async function getJSON<T>(url: string): Promise<T> {
  const r = await fetch(BASE + url);
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}
async function postJSON<T>(url: string, body: unknown): Promise<T> {
  const r = await fetch(BASE + url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!r.ok) throw new Error(`${url} -> ${r.status}`);
  return r.json();
}

export const api = {
  municipalities: () =>
    getJSON<{ municipalities: Municipality[] }>("/api/municipalities"),
  geojson: () => getJSON<any>("/api/geojson"),
  sensitive: () =>
    getJSON<{ locations: { name: string; type: string; lat: number; lon: number }[] }>(
      "/api/sensitive-locations"
    ),
  simulate: (params: SimParams, focus: string | null) =>
    postJSON<SimResult>("/api/simulate", { params, focus }),
  optimize: (budget_eur: number, diesel_cars_replaced: number) =>
    postJSON<OptimizeResult>("/api/optimize", { budget_eur, diesel_cars_replaced }),
  history: (cs: string | null) =>
    getJSON<HistoryResult>("/api/history" + (cs ? `?cs=${encodeURIComponent(cs)}` : "")),
  sensors: () => getJSON<SensorPayload>("/api/sensors"),
};
