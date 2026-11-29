import { useState } from "react";
import {
  ArrowDownRight,
  ArrowUpRight,
  BookOpen,
  Download,
  Gauge,
  Map as MapIcon,
  MapPin,
  RotateCcw,
  Sliders as SlidersIcon,
} from "lucide-react";
import { useStore } from "../store";
import { IconButton, Segmented, TitleSwitch, num, pmInk } from "../lib";
import { exportSummary } from "../lib/export";
import { SearchableSelect } from "./SearchableSelect";
import { AirVisual } from "./AirVisual";
import { BudgetCard } from "./BudgetCard";
import { Sliders } from "./Sliders";
import { MapView } from "./MapView";
import { AirQualityPlot } from "./AirQualityPlot";
import { DataNote } from "./Kpis";

type Tab = "overview" | "map" | "levers";
type MapMode = "before" | "after" | "diff";

const TABS: { id: Tab; label: string; icon: typeof Gauge }[] = [
  { id: "overview", label: "Pregled", icon: Gauge },
  { id: "map", label: "Zemljevid", icon: MapIcon },
  { id: "levers", label: "Ukrepi", icon: SlidersIcon },
];

/** Before/after for the current selection: same logic as AirVisual. */
function useCurrentValue() {
  const result = useStore((s) => s.result);
  const selected = useStore((s) => s.selectedDistrict);
  const pollutant = useStore((s) => s.pollutant);
  let before = pollutant === "pm25" ? result?.municipality_pm25_before : result?.municipality_pm10_before;
  let after = pollutant === "pm25" ? result?.municipality_pm25_after : result?.municipality_pm10_after;
  const d = selected ? result?.districts.find((x) => x.cs_ime === selected) : undefined;
  if (d) {
    before = pollutant === "pm25" ? d.pm25_before : d.pm10_before;
    after = pollutant === "pm25" ? d.pm25_after : d.pm10_after;
  }
  return { before: before ?? 0, after: after ?? 0, pollutant, selected };
}

/** Compact live result pinned above the sliders, so the effect is visible while dragging. */
function ResultStrip() {
  const { before, after, pollutant, selected } = useCurrentValue();
  const delta = after - before;
  const pct = before ? (delta / before) * 100 : 0;
  const changed = Math.abs(delta) >= 0.005;
  const tone = !changed
    ? "bg-surface-container-high text-on-surface-variant"
    : delta < 0
    ? "bg-positive-container text-positive-on"
    : "bg-error-container text-error-on";
  return (
    <div className="flex items-center gap-3 rounded-xl bg-surface px-4 py-3 shadow-e1">
      <div className="min-w-0 flex-1">
        <div className="truncate text-xs text-on-surface-variant">
          {pollutant === "pm25" ? "PM₂.₅" : "PM₁₀"} · {selected ?? "vsa občina"}
        </div>
        <div className="flex items-baseline gap-1.5">
          <span className="display-num text-3xl leading-none" style={{ color: pmInk(after) }}>
            {num(after, 2)}
          </span>
          <span className="text-xs text-on-surface-variant">µg/m³</span>
          {changed && <span className="num truncate text-xs text-on-surface-muted">iz {num(before, 2)}</span>}
        </div>
      </div>
      <span className={`num inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1 text-sm font-semibold ${tone}`}>
        {changed && (delta < 0 ? <ArrowDownRight className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />)}
        {changed ? (delta < 0 ? "−" : "+") : "±"}
        {num(Math.abs(pct), Math.abs(pct) < 1 ? 2 : 1)} %
      </span>
    </div>
  );
}

function PollutantSwitch() {
  const pollutant = useStore((s) => s.pollutant);
  const setPollutant = useStore((s) => s.setPollutant);
  return (
    <Segmented
      ariaLabel="Onesnaževalo"
      value={pollutant}
      onChange={(v) => setPollutant(v as any)}
      options={[
        { v: "pm25", l: "PM2.5" },
        { v: "pm10", l: "PM10" },
      ]}
    />
  );
}

function OverviewTab() {
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="flex justify-end">
        <PollutantSwitch />
      </div>
      <div className="h-64 overflow-hidden rounded-xl bg-surface">
        <AirVisual />
      </div>
      <div className="overflow-hidden rounded-xl bg-surface">
        <BudgetCard />
      </div>
      <div className="space-y-2 rounded-xl bg-surface px-4 py-3 [&_.truncate]:whitespace-normal [&>div]:flex-wrap [&>div]:gap-x-4 [&>div]:gap-y-1">
        <DataNote />
        <p className="text-xs text-on-surface-variant">
          Vrednosti ob ukrepih (PM2.5 / PM10, stroški, učinki) so modelska napoved, ne meritve.
        </p>
      </div>
    </div>
  );
}

function MapTab() {
  const [view, setView] = useState<"map" | "plot">("map");
  const [mode, setMode] = useState<MapMode>("after");
  return (
    <div className="flex h-full flex-col gap-2 p-3">
      <div className="flex h-11 shrink-0 items-stretch px-1">
        <TitleSwitch
          ariaLabel="Pogled"
          value={view}
          onChange={(v) => setView(v as "map" | "plot")}
          options={[
            { v: "map", l: "Zemljevid" },
            { v: "plot", l: "Napoved" },
          ]}
        />
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2">
        <PollutantSwitch />
        {view === "map" && (
          <Segmented
            ariaLabel="Prikaz"
            value={mode}
            onChange={(v) => setMode(v as MapMode)}
            options={[
              { v: "before", l: "Prej" },
              { v: "after", l: "Potem" },
              { v: "diff", l: "Razlika" },
            ]}
          />
        )}
      </div>
      <div className="min-h-0 flex-1 overflow-hidden rounded-xl bg-surface">
        {view === "map" ? <MapView mode={mode} /> : <div className="h-full p-2"><AirQualityPlot /></div>}
      </div>
    </div>
  );
}

function LeversTab() {
  return (
    <div className="flex flex-col gap-3 p-3">
      <div className="sticky top-0 z-10 -mx-3 -mt-3 bg-paper px-3 pb-1 pt-3">
        <ResultStrip />
      </div>
      <div className="rounded-xl bg-surface px-4 py-4">
        <Sliders />
      </div>
      <div className="overflow-hidden rounded-xl bg-surface">
        <BudgetCard />
      </div>
    </div>
  );
}

/** Phone layout: app bar, one screen per tab, M3 bottom navigation. */
export function MobileApp() {
  const [tab, setTab] = useState<Tab>("overview");
  const municipality = useStore((s) => s.municipality);
  const selected = useStore((s) => s.selectedDistrict);
  const selectDistrict = useStore((s) => s.selectDistrict);
  const resetParams = useStore((s) => s.resetParams);
  const result = useStore((s) => s.result);

  const districtOpts =
    municipality?.districts
      .slice()
      .sort((a, b) => b.pm25_winter - a.pm25_winter)
      .map((d) => ({ value: d.cs_ime, label: d.cs_ime, sub: `${d.pm25_winter} µg/m³` })) ?? [];

  return (
    <div className="flex h-[100dvh] flex-col overflow-hidden bg-paper">
      {/* app bar */}
      <header className="z-[1000] shrink-0 bg-paper pt-[env(safe-area-inset-top)]">
        <div className="flex h-14 items-center gap-2 pl-4 pr-1">
          <img src={`${import.meta.env.BASE_URL}zrakvizija-mark.svg`} alt="" className="h-7 w-7" />
          <span className="flex-1 truncate text-lg font-semibold text-on-surface">ZrakVizija</span>
          <a
            href="#/docs"
            aria-label="Navodila"
            className="state flex h-11 w-11 items-center justify-center rounded-full text-on-surface-variant"
          >
            <BookOpen className="h-5 w-5" strokeWidth={1.75} />
          </a>
          <IconButton onClick={resetParams} aria-label="Ponastavi ukrepe" className="h-11 w-11">
            <RotateCcw className="h-5 w-5" strokeWidth={1.75} />
          </IconButton>
          <IconButton
            onClick={() => result && exportSummary(result, selected)}
            disabled={!result}
            aria-label="Izvozi povzetek"
            className="h-11 w-11"
          >
            <Download className="h-5 w-5" strokeWidth={1.75} />
          </IconButton>
        </div>
        <div className="px-3 pb-2">
          <SearchableSelect
            value={selected}
            options={[{ value: "__all__", label: "Vsa občina", sub: "skupaj" }, ...districtOpts]}
            onChange={(v) => selectDistrict(v === "__all__" ? null : v)}
            icon={<MapPin className="h-4 w-4 text-on-surface-variant" />}
            placeholder="Vsa občina"
            width="w-full"
          />
        </div>
      </header>

      {/* screen */}
      <main className={`min-h-0 flex-1 ${tab === "map" ? "overflow-hidden" : "overflow-y-auto overscroll-contain"}`}>
        {tab === "overview" && <OverviewTab />}
        {tab === "map" && <MapTab />}
        {tab === "levers" && <LeversTab />}
      </main>

      {/* bottom navigation */}
      <nav
        aria-label="Glavna navigacija"
        className="z-[1000] shrink-0 bg-surface-container-low pb-[env(safe-area-inset-bottom)] shadow-[0_-1px_0_rgba(25,28,32,0.08)]"
      >
        <div className="grid h-20 grid-cols-3">
          {TABS.map(({ id, label, icon: Icon }) => {
            const on = tab === id;
            return (
              <button
                key={id}
                onClick={() => setTab(id)}
                aria-current={on ? "page" : undefined}
                className="flex flex-col items-center justify-center gap-1"
              >
                <span
                  className={`flex h-8 w-16 items-center justify-center rounded-full transition-colors ${
                    on ? "bg-secondary-container text-on-secondary-container" : "text-on-surface-variant"
                  }`}
                >
                  <Icon className="h-5 w-5" strokeWidth={on ? 2.25 : 1.75} />
                </span>
                <span className={`text-xs ${on ? "font-semibold text-on-surface" : "font-medium text-on-surface-variant"}`}>
                  {label}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
