"""
Sensor coverage: joins ARSO, Sensor.Community and PurpleAir device locations
with per-device PM2.5/PM10 calibration status, and reports which districts
each device currently anchors (via the vir/vir_km mapping in cs_kazalniki.csv).

Loaded once at import time — all inputs are static winter 2025/26 shipping
data. Returns plain dicts suitable for JSON serialisation.
"""
from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any, Dict, List

BASE = Path(__file__).resolve().parent.parent
MERITVE = BASE / "data" / "01_meritve"
KAZALNIKI = BASE / "data" / "primeri" / "cs_kazalniki.csv"

# Winter 2025/26 calibration outcome as emitted by senzorji_umerjeno_urno.csv.gz
# (True iff that device produces a non-null calibrated column). Derived once by
# scanning the hourly calibrated output; checked in against the file to avoid a
# multi-second gzip scan on every API startup.
_CAL_STATUS: Dict[tuple, tuple] = {
    ("arso", "E403"): (True, True),
    ("arso", "E404"): (True, True),
    ("arso", "E405"): (True, True),
    ("purpleair", 96479): (True, True),
    ("purpleair", 126385): (True, True),
    ("purpleair", 298869): (False, False),
    ("sensor_community", 9821): (True, True),
    ("sensor_community", 14576): (True, True),
    ("sensor_community", 21901): (True, False),
    ("sensor_community", 44606): (True, True),
    ("sensor_community", 56181): (True, True),
    ("sensor_community", 64688): (True, True),
    ("sensor_community", 67867): (True, True),
    ("sensor_community", 74152): (True, True),
    ("sensor_community", 74650): (True, True),
    ("sensor_community", 75285): (False, False),
}

# Municipal planner's shortlist of locations where additional sensors would
# have the largest effect — ranked across (a) distance from current reference
# device, (b) model-predicted PM, (c) coverage gaps in the calibration network.
SENSOR_RECOMMENDATIONS: List[Dict[str, Any]] = [
    {"rank": 1, "district": "Črnuče", "lat": 46.108, "lon": 14.527,
     "reason_sl": "Največja razdalja (4.93 km) do dodeljene postaje ARSO Bežigrad; "
                  "severni del Ljubljane je brez lastne meritve."},
    {"rank": 2, "district": "Sostro", "lat": 46.032, "lon": 14.668,
     "reason_sl": "Najvišji izmerjeni PM2.5 (22.9 µg/m³) in najvišji delež trdih "
                  "goriv (39 %), PM10 na senzorju 21901 ni umerjen, GRAL pokriva le "
                  "23 % območja."},
    {"rank": 3, "district": "Šmarna Gora", "lat": 46.138, "lon": 14.479,
     "reason_sl": "3.76 km od skupnega senzorja 67867 (deljen s Šentvidom in "
                  "Posavjem). Edina kombinacija visok pct_solid + višja nadmorska "
                  "višina v mreži."},
    {"rank": 4, "district": "Rudnik", "lat": 46.021, "lon": 14.555,
     "reason_sl": "3.46 km od ARSO Vič; južni rob mesta z višjim deležem trdih "
                  "goriv kot referenčna postaja."},
    {"rank": 5, "district": "Polje", "lat": 46.058, "lon": 14.591,
     "reason_sl": "Drugi najvišji PM2.5 (19.9 µg/m³) in visok indeks inverzije, "
                  "trenutno en PurpleAir 2.4 km stran."},
]


def _cs_name(raw: str) -> str:
    """cs_kazalniki uses 'ČETRTNA SKUPNOST <NAME>' prefix; strip to short form."""
    return raw.replace("ČETRTNA SKUPNOST", "").strip().title()


def _parse_vir(vir: str) -> tuple | None:
    """Map a 'vir' string from cs_kazalniki to a (type, id) tuple."""
    if not vir:
        return None
    if vir.startswith("ARSO LJ "):
        # Resolve against the ARSO station_name column loaded below.
        return ("arso_name", vir.replace("ARSO LJ ", "").strip())
    if vir.startswith("sensor_community "):
        try:
            return ("sensor_community", int(vir.split()[-1]))
        except ValueError:
            return None
    if vir.startswith("purpleair "):
        try:
            return ("purpleair", int(vir.split()[-1]))
        except ValueError:
            return None
    return None


def _load_assignments() -> Dict[tuple, Dict[str, Any]]:
    """Return {(type, id_or_name) -> {districts, vir_km}} from cs_kazalniki.csv."""
    out: Dict[tuple, Dict[str, Any]] = {}
    with KAZALNIKI.open(encoding="utf-8") as fh:
        for row in csv.DictReader(fh):
            cs = _cs_name(row.get("cs_ime", ""))
            key = _parse_vir(row.get("vir", ""))
            if not cs or not key:
                continue
            try:
                km = float(row.get("vir_km", "") or 0)
            except ValueError:
                km = 0.0
            entry = out.setdefault(key, {"districts": [], "distances_km": []})
            entry["districts"].append(cs)
            entry["distances_km"].append(km)
    return out


def _load_arso(assignments) -> List[Dict[str, Any]]:
    gj = json.loads((MERITVE / "arso_lj_postaje.geojson").read_text("utf-8"))
    out: List[Dict[str, Any]] = []
    for feat in gj["features"]:
        p = feat["properties"]
        lon, lat = feat["geometry"]["coordinates"][:2]
        cal_key = ("arso", p["station_code"])
        pm25_cal, pm10_cal = _CAL_STATUS.get(cal_key, (True, True))
        # cs_kazalniki uses the human name ("Bežigrad", "Vič", "Celovška") to
        # reference ARSO stations.
        name_short = p["station_name"].replace("LJ ", "")
        assigned = assignments.get(("arso_name", name_short), {"districts": [], "distances_km": []})
        out.append({
            "id": p["station_code"],
            "type": "arso",
            "name": p["station_name"],
            "lat": lat,
            "lon": lon,
            "altitude_m": p.get("alt_m"),
            "station_type": p.get("station_type"),
            "indoor": False,
            "pm25_calibrated": pm25_cal,
            "pm10_calibrated": pm10_cal,
            "n_hours_pm25": p.get("n_hours_pm25"),
            "n_hours_pm10": p.get("n_hours_pm10"),
            "first_day": p.get("pm25_from") or p.get("pm10_from"),
            "last_day": p.get("pm25_to") or p.get("pm10_to"),
            "serves_districts": assigned["districts"],
            "max_km_served": round(max(assigned["distances_km"] or [0.0]), 2),
            "status": "active",
        })
    return out


def _load_citizen(fname: str, kind: str, assignments) -> List[Dict[str, Any]]:
    gj = json.loads((MERITVE / fname).read_text("utf-8"))
    out: List[Dict[str, Any]] = []
    for feat in gj["features"]:
        p = feat["properties"]
        lon, lat = feat["geometry"]["coordinates"][:2]
        sid_raw = p.get("sensor_id") if kind == "sensor_community" else p.get("sensor_index")
        try:
            sid = int(sid_raw)
        except (TypeError, ValueError):
            continue
        pm25_cal, pm10_cal = _CAL_STATUS.get((kind, sid), (False, False))
        indoor = bool(p.get("indoor", False))
        assigned = assignments.get((kind, sid), {"districts": [], "distances_km": []})

        if indoor:
            status = "indoor"
        elif _is_stopped(p):
            status = "stopped"
        elif not assigned["districts"]:
            status = "unused"
        else:
            status = "active"

        out.append({
            "id": str(sid),
            "type": kind,
            "name": p.get("name") or f"{kind} {sid}",
            "lat": lat,
            "lon": lon,
            "altitude_m": p.get("alt_m"),
            "station_type": "model gospodinjski" if kind == "sensor_community" else "PurpleAir",
            "indoor": indoor,
            "pm25_calibrated": pm25_cal and not indoor,
            "pm10_calibrated": pm10_cal and not indoor,
            "n_hours_pm25": p.get("n_hours"),
            "n_hours_pm10": p.get("n_hours"),
            "first_day": p.get("prvi_dan") or p.get("date_created"),
            "last_day": p.get("zadnji_dan") or p.get("last_seen"),
            "serves_districts": assigned["districts"],
            "max_km_served": round(max(assigned["distances_km"] or [0.0]), 2),
            "status": status,
        })
    return out


def _is_stopped(props: Dict[str, Any]) -> bool:
    # Stopped iff the device didn't make it to the start of the most recent
    # heating season (winter 2025/26 = Nov 2025 - Mar 2026). Devices that last
    # reported in Mar/Apr 2026 did participate and are considered active.
    last = str(props.get("zadnji_dan") or props.get("last_seen") or "")
    if not last:
        return False
    return last[:7] < "2025-11"


def build_payload() -> Dict[str, Any]:
    assignments = _load_assignments()
    sensors = (
        _load_arso(assignments)
        + _load_citizen("sensor_community_lj_naprave.geojson", "sensor_community", assignments)
        + _load_citizen("purpleair_lj_naprave.geojson", "purpleair", assignments)
    )
    # Sort: ARSO first, then by status (active, then unused, stopped, indoor), then by id.
    status_order = {"active": 0, "unused": 1, "stopped": 2, "indoor": 3}
    type_order = {"arso": 0, "purpleair": 1, "sensor_community": 2}
    sensors.sort(key=lambda s: (type_order[s["type"]], status_order[s["status"]], s["id"]))

    return {
        "sensors": sensors,
        "recommendations": SENSOR_RECOMMENDATIONS,
        "source": ("ARSO postaje + Sensor.Community + PurpleAir; "
                   "umerjanje: senzorji_umerjeno_urno (zima 2025/26)"),
    }


PAYLOAD = build_payload()
