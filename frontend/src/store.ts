import { create } from "zustand";
import { api } from "./api";
import type {
  HistoryResult,
  Municipality,
  Sensor,
  SensorRecommendation,
  SimParams,
  SimResult,
  Scenario,
} from "./types";

export type LayerKey = "pollution" | "heating" | "traffic" | "sensitive";
export type PollutantKey = "pm25" | "pm10";

const DEFAULT_PARAMS: SimParams = {
  electric_bus_pct: 0,
  wood_systems_replaced: 0,
  diesel_cars_replaced: 0,
  pre1980_retrofit_pct: 0,
  budget_eur: 1_000_000,
};

interface AppState {
  municipality: Municipality | null;
  geojson: any | null;
  sensitive: { name: string; type: string; lat: number; lon: number }[];
  sensors: Sensor[];
  sensorRecommendations: SensorRecommendation[];
  selectedDistrict: string | null;
  params: SimParams;
  years: number;
  result: SimResult | null;
  calculatedParams: SimParams | null;
  history: HistoryResult | null;
  loading: boolean;
  loadError: string | null;
  simulating: boolean;

  // map controls
  layer: LayerKey;
  pollutant: PollutantKey;
  compareMode: boolean; // before/after split

  scenarios: Scenario[];

  init: () => Promise<void>;
  setParam: <K extends keyof SimParams>(k: K, v: number) => void;
  setYears: (v: number) => void;
  resetParams: () => void;
  applyParams: (p: Partial<SimParams>) => void;
  selectDistrict: (cs: string | null) => void;
  setLayer: (l: LayerKey) => void;
  setPollutant: (p: PollutantKey) => void;
  setCompareMode: (b: boolean) => void;
  runSim: () => Promise<void>;
  saveScenario: (name: string) => void;
  deleteScenario: (id: string) => void;
}

let simTimer: ReturnType<typeof setTimeout> | null = null;
let simRequest = 0;

export const useStore = create<AppState>((set, get) => ({
  municipality: null,
  geojson: null,
  sensitive: [],
  sensors: [],
  sensorRecommendations: [],
  selectedDistrict: null,
  params: { ...DEFAULT_PARAMS },
  years: 3,
  result: null,
  calculatedParams: null,
  history: null,
  loading: true,
  loadError: null,
  simulating: false,
  layer: "pollution",
  pollutant: "pm25",
  compareMode: false,
  scenarios: loadScenarios(),

  init: async () => {
    set({ loading: true, loadError: null });
    let municipalities, geojson, sens, sensorPayload;
    try {
      [{ municipalities }, geojson, sens, sensorPayload] = await Promise.all([
        api.municipalities(),
        api.geojson(),
        api.sensitive().catch(() => ({ locations: [] })),
        api.sensors().catch(() => ({ sensors: [], recommendations: [], source: "" })),
      ]);
    } catch (e) {
      set({ loadError: e instanceof Error ? e.message : String(e) });
      return;
    }
    set({
      municipality: municipalities[0],
      geojson,
      sensitive: sens.locations ?? [],
      sensors: sensorPayload.sensors ?? [],
      sensorRecommendations: sensorPayload.recommendations ?? [],
      loading: false,
    });
    await get().runSim();
    const h = await api.history(null);
    set({ history: h });
  },

  setParam: (k, v) => {
    set((s) => ({ params: { ...s.params, [k]: v } }));
    scheduleSim(get);
  },

  setYears: (v) => set({ years: Math.max(0.5, Math.round(v * 2) / 2) }),

  resetParams: () => {
    set({ params: { ...DEFAULT_PARAMS } });
    get().runSim();
  },

  applyParams: (p) => {
    set((s) => ({ params: { ...s.params, ...p } }));
    get().runSim();
  },

  selectDistrict: (cs) => {
    set({ selectedDistrict: cs });
    get().runSim();
    api.history(cs).then((h) => set({ history: h }));
  },

  setLayer: (l) => set({ layer: l }),
  setPollutant: (p) => set({ pollutant: p }),
  setCompareMode: (b) => set({ compareMode: b }),

  runSim: async () => {
    const { params, selectedDistrict } = get();
    const request = ++simRequest;
    set({ simulating: true });
    try {
      const result = await api.simulate(params, selectedDistrict);
      if (request === simRequest && get().params === params) set({ result, calculatedParams: params });
    } finally {
      if (request === simRequest) set({ simulating: false });
    }
  },

  saveScenario: (name) => {
    const { params, result, selectedDistrict, scenarios } = get();
    if (!result || get().calculatedParams !== params) return;
    const sc: Scenario = {
      id: Math.random().toString(36).slice(2, 9),
      name: name || `Scenarij ${scenarios.length + 1}`,
      district: selectedDistrict,
      params: { ...params },
      result,
      createdAt: Date.now(),
    };
    const next = [...scenarios, sc];
    set({ scenarios: next });
    persistScenarios(next);
  },

  deleteScenario: (id) => {
    const next = get().scenarios.filter((s) => s.id !== id);
    set({ scenarios: next });
    persistScenarios(next);
  },
}));

function scheduleSim(get: () => AppState) {
  if (simTimer) clearTimeout(simTimer);
  simTimer = setTimeout(() => get().runSim(), 130);
}

function loadScenarios(): Scenario[] {
  try {
    return JSON.parse(localStorage.getItem("airshift_scenarios") || "[]");
  } catch {
    return [];
  }
}
function persistScenarios(s: Scenario[]) {
  localStorage.setItem("airshift_scenarios", JSON.stringify(s));
}
