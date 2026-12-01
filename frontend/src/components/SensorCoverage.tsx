import { useMemo } from "react";
import { CircleMarker, GeoJSON, MapContainer, Polyline, TileLayer, Tooltip, ZoomControl } from "react-leaflet";
import L from "leaflet";
import { useStore } from "../store";
import { md, m3 } from "../theme/material";
import type { Sensor, SensorRecommendation } from "../types";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip as RTooltip,
  XAxis,
  YAxis,
} from "recharts";
import { num } from "../lib";

const COLOR = {
  arso: md.green[700],
  purpleair_full: md.indigo[500],
  sc_full: md.teal[600],
  cal_partial: md.amber[600],
  cal_none: md.red[500],
  unused: md.grey[900],
  stopped: md.grey[900],
  indoor: md.grey[900],
  recommend: md.deepOrange[600],
  link_good: md.teal[500],
  link_partial: md.amber[500],
  link_bad: md.red[500],
} as const;

function sensorColor(s: Sensor): string {
  if (s.status === "indoor") return COLOR.indoor;
  if (s.status === "stopped") return COLOR.stopped;
  if (s.status === "unused") return COLOR.unused;
  if (s.type === "arso") return COLOR.arso;
  const both = s.pm25_calibrated && s.pm10_calibrated;
  const neither = !s.pm25_calibrated && !s.pm10_calibrated;
  if (neither) return COLOR.cal_none;
  if (!both) return COLOR.cal_partial;
  return s.type === "purpleair" ? COLOR.purpleair_full : COLOR.sc_full;
}

function sensorRadius(s: Sensor): number {
  return s.type === "arso" ? 10 : 7;
}

function statusLabel(s: Sensor): string {
  switch (s.status) {
    case "active": return "aktiven";
    case "unused": return "neuporabljen";
    case "stopped": return "prenehal z meritvami";
    case "indoor": return "notranji senzor";
  }
}

function typeLabel(s: Sensor): string {
  switch (s.type) {
    case "arso": return "ARSO referenčna postaja";
    case "purpleair": return "PurpleAir občan";
    case "sensor_community": return "Sensor.Community občan";
  }
}

function linkColor(s: Sensor): string {
  if (s.pm25_calibrated && s.pm10_calibrated) return COLOR.link_good;
  if (s.pm25_calibrated || s.pm10_calibrated) return COLOR.link_partial;
  return COLOR.link_bad;
}

function cat(b: boolean): string {
  return b ? "✓" : "✗";
}

function tooltipHtml(s: Sensor): string {
  const list = s.serves_districts.length
    ? s.serves_districts.join(", ")
    : "<i>ni dodeljenih ČS</i>";
  return (
    `<div style="font-weight:600;font-size:13px;margin-bottom:3px">${s.name}</div>` +
    `<div style="color:${m3.onSurfaceVariant};font-size:11px;margin-bottom:5px">${typeLabel(s)} · ${statusLabel(s)}</div>` +
    `<div style="font-size:12px;font-variant-numeric:tabular-nums;line-height:1.5">` +
    `  <div>PM₂.₅ umerjen: <b>${cat(s.pm25_calibrated)}</b> · PM₁₀ umerjen: <b>${cat(s.pm10_calibrated)}</b></div>` +
    (s.first_day || s.last_day ? `  <div>Obdobje: ${s.first_day ?? "?"} – ${s.last_day ?? "?"}</div>` : "") +
    `  <div>Pokriva ČS: ${list}</div>` +
    (s.max_km_served > 0 ? `  <div>Največja razdalja: ${num(s.max_km_served, 2)} km</div>` : "") +
    `</div>`
  );
}

function recommendationHtml(r: SensorRecommendation): string {
  return `<div style="font-weight:600;font-size:13px;color:${COLOR.recommend}">${r.rank}. ${r.district}</div>`;
}

function districtCentroid(geojson: any, name: string): [number, number] | null {
  const f = geojson?.features?.find((x: any) => x.properties.cs_ime === name);
  if (!f) return null;
  const layer = L.geoJSON(f);
  const c = layer.getBounds().getCenter();
  return [c.lat, c.lng];
}

export function SensorCoverage() {
  const sensors = useStore((s) => s.sensors);
  const recs = useStore((s) => s.sensorRecommendations);
  const geojson = useStore((s) => s.geojson);

  // District -> assigned sensor + distance (derived from serves_districts).
  const linkLines = useMemo(() => {
    if (!geojson) return [];
    const lines: { district: string; sensor: Sensor; from: [number, number]; to: [number, number] }[] = [];
    for (const s of sensors) {
      if (s.status !== "active") continue;
      for (const d of s.serves_districts) {
        const c = districtCentroid(geojson, d);
        if (c) lines.push({ district: d, sensor: s, from: c, to: [s.lat, s.lon] });
      }
    }
    return lines;
  }, [sensors, geojson]);

  // Per-district straight-line distance to its assigned sensor (for the chart).
  const districtRows = useMemo(() => {
    const rows: { name: string; km: number; sensor: Sensor }[] = [];
    sensors.forEach((s) => {
      s.serves_districts.forEach((d) => {
        const c = districtCentroid(geojson, d);
        const km = c ? haversine(c[0], c[1], s.lat, s.lon) : 0;
        rows.push({ name: d, km, sensor: s });
      });
    });
    return rows.sort((a, b) => b.km - a.km);
  }, [sensors, geojson]);

  const activeSensors = sensors.filter((s) => s.status === "active");
  const bothCalibrated = activeSensors.filter((s) => s.pm25_calibrated && s.pm10_calibrated).length;
  const farDistricts = districtRows.filter((r) => r.km > 3).length;
  const distinctServing = new Set(activeSensors.filter((s) => s.serves_districts.length > 0).map((s) => `${s.type}|${s.id}`)).size;

  if (!geojson) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-on-surface-variant">
        Nalagam senzorje …
      </div>
    );
  }

  return (
    <div className="grid h-full grid-rows-[1fr_auto] md:grid-cols-[1.6fr_1fr] md:grid-rows-1">
      {/* left: map */}
      <div className="relative h-full min-h-[320px] overflow-hidden rounded-bl-xl md:rounded-bl-xl md:rounded-br-none">
        <MapContainer center={[46.0569, 14.5058]} zoom={12} className="h-full w-full" zoomControl={false} scrollWheelZoom>
          <ZoomControl position="topright" />
          <TileLayer
            url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
            className="zv-basemap"
            maxZoom={19}
          />
          {geojson && (
            <GeoJSON
              data={geojson}
              style={() => ({
                fillColor: md.grey[200],
                fillOpacity: 0.08,
                color: md.grey[700],
                weight: 1.8,
                opacity: 0.85,
              })}
              onEachFeature={(feature, layer) => {
                const name = feature.properties?.cs_ime;
                if (name) {
                  layer.bindTooltip(name, {
                    permanent: false,
                    direction: "center",
                    className: "zv-district-label",
                    sticky: true,
                  });
                }
              }}
            />
          )}

          {/* assignment lines */}
          {linkLines.map((l, i) => (
            <Polyline
              key={`line-${i}`}
              positions={[l.from, l.to]}
              pathOptions={{
                color: linkColor(l.sensor),
                weight: 1.5 + Math.min(4, haversine(l.from[0], l.from[1], l.to[0], l.to[1])) * 0.6,
                opacity: 0.6,
                dashArray: "4 4",
              }}
            />
          ))}

          {/* recommended new sites */}
          {recs.map((r) => (
            <CircleMarker
              key={`rec-${r.rank}`}
              center={[r.lat, r.lon]}
              radius={12}
              pathOptions={{
                color: md.white,
                fillColor: COLOR.recommend,
                fillOpacity: 0.9,
                weight: 2,
              }}
            >
              <Tooltip sticky>
                <div dangerouslySetInnerHTML={{ __html: recommendationHtml(r) }} />
              </Tooltip>
            </CircleMarker>
          ))}

          {/* existing sensors */}
          {sensors.map((s) => (
            <CircleMarker
              key={`${s.type}-${s.id}`}
              center={[s.lat, s.lon]}
              radius={sensorRadius(s)}
              pathOptions={{
                color: md.white,
                fillColor: sensorColor(s),
                fillOpacity: s.status === "active" ? 0.95 : 0.55,
                weight: s.status === "active" ? 2 : 1.5,
                dashArray: s.status === "unused" || s.status === "stopped" ? "3 3" : undefined,
              }}
            >
              <Tooltip sticky>
                <div dangerouslySetInnerHTML={{ __html: tooltipHtml(s) }} />
              </Tooltip>
            </CircleMarker>
          ))}
        </MapContainer>

        <SensorLegend />
      </div>

      {/* right: stats + chart */}
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto border-t border-outline-variant/40 p-3 md:border-l md:border-t-0 md:p-4">
        <div className="grid grid-cols-2 gap-2">
          <StatCard label="ČS s svojim senzorjem" value={`${districtRows.length - farDistricts} / 17`} hint={`${distinctServing} različnih naprav`} />
          <StatCard label="Oddaljene ČS (> 3 km)" value={`${farDistricts}`} hint="od dodeljenega senzorja" accent={farDistricts > 3 ? "warn" : "ok"} />
          <StatCard label="Aktivne naprave" value={`${activeSensors.length}`} hint={`${sensors.length - activeSensors.length} neaktivnih / notranjih`} />
          <StatCard label="Polno umerjene (PM₂.₅ + PM₁₀)" value={`${bothCalibrated} / ${activeSensors.length}`} hint={bothCalibrated < activeSensors.length ? "Nekateri PM₁₀ kanali niso potrjeni" : "vse OK"} accent={bothCalibrated < activeSensors.length ? "warn" : "ok"} />
        </div>

        <div className="rounded-lg bg-surface-container/40 p-3">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-sm font-medium text-on-surface">Razdalja ČS do dodeljenega senzorja</span>
            <span className="text-xs text-on-surface-variant">km</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={districtRows.map((r) => ({ name: r.name, km: +r.km.toFixed(2), link: r.sensor ? linkColor(r.sensor) : md.grey[400] }))} layout="vertical" margin={{ top: 4, right: 12, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={md.grey[200]} horizontal={false} />
                <XAxis type="number" domain={[0, (dataMax: number) => Math.max(5, Math.ceil(dataMax))]} tick={{ fontSize: 10, fill: md.grey[600] }} />
                <YAxis type="category" dataKey="name" width={88} tick={{ fontSize: 10, fill: md.grey[700] }} />
                <RTooltip formatter={(v: number) => [`${num(v, 2)} km`, "razdalja"]} contentStyle={{ borderRadius: 4, fontSize: 12, borderColor: md.grey[300] }} />
                <ReferenceLine x={3} stroke={md.red[600]} strokeDasharray="4 4" label={{ value: "3 km", fontSize: 10, fill: md.red[700], position: "insideTopRight" }} />
                <Bar dataKey="km" radius={[0, 3, 3, 0]} isAnimationActive={false}>
                  {districtRows.map((r, i) => (
                    <Cell key={i} fill={r.sensor ? linkColor(r.sensor) : md.grey[400]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="rounded-lg bg-surface-container/40 p-3 text-xs leading-relaxed text-on-surface-variant">
          <div className="mb-1 font-medium text-on-surface">Priporočene nove lokacije</div>
          <ol className="list-decimal pl-5">
            {recs.map((r) => (
              <li key={r.rank} className="mb-1">
                <b className="text-on-surface">{r.district}</b> — {r.reason_sl}
              </li>
            ))}
          </ol>
        </div>
      </div>
    </div>
  );
}

function StatCard({
  label,
  value,
  hint,
  accent,
}: {
  label: string;
  value: string;
  hint?: string;
  accent?: "warn" | "ok";
}) {
  const accentColor = accent === "warn" ? md.red[700] : accent === "ok" ? md.teal[700] : m3.onSurface;
  return (
    <div className="rounded-lg bg-surface-container/50 px-3 py-2">
      <div className="text-xs text-on-surface-variant">{label}</div>
      <div className="mt-0.5 text-lg font-semibold" style={{ color: accentColor }}>{value}</div>
      {hint && <div className="text-[11px] text-on-surface-variant">{hint}</div>}
    </div>
  );
}

function SensorLegend() {
  const items = [
    { color: COLOR.arso, label: "ARSO referenčna postaja" },
    { color: COLOR.purpleair_full, label: "PurpleAir, polno umerjen" },
    { color: COLOR.sc_full, label: "Sensor.Community, polno umerjen" },
    { color: COLOR.cal_partial, label: "Delno umerjen (le PM₂.₅)" },
    { color: COLOR.cal_none, label: "Neumerjen" },
    { color: COLOR.unused, label: "Neuporabljen / notranji / ustavljen" },
    { color: COLOR.recommend, label: "Priporočena nova lokacija" },
  ];
  return (
    <div className="absolute bottom-4 left-3 z-[500] w-60 rounded-lg bg-surface/95 px-3.5 py-3 shadow-e1 backdrop-blur-sm">
      <div className="mb-2 text-sm font-medium text-on-surface">Legenda senzorjev</div>
      <div className="space-y-1.5 text-xs text-on-surface-variant">
        {items.map((it) => (
          <div key={it.label} className="flex items-center gap-2">
            <span className="h-3 w-3 shrink-0 rounded-full" style={{ background: it.color, boxShadow: `0 0 0 1.5px ${md.white}` }} />
            <span>{it.label}</span>
          </div>
        ))}
      </div>
      <div className="mt-2 border-t border-surface-container-high pt-2 text-[11px] text-on-surface-variant">
        Debelina črte = razdalja ČS – senzor, barva = kakovost umerjanja.
      </div>
    </div>
  );
}

function haversine(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
