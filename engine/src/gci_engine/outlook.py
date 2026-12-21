"""Seasonal outlooks (probabilistic tercile forecasts) for Honduras, from two separate sources.

Never combined: each source keeps its own grid, categories, method and limitations.

Verified on 2026-12-16 (see docs/13 and reference/source-manifests):
- NOAA CPC NMME probability files, anonymous HTTPS, NetCDF-3, 1° grid. Probabilities = share of the 79
  ensemble members in each tercile, tercile limits from each model's 1982-2010 hindcasts (CPC page
  NMME_PROB_descr.html). Values are fractions 0-1 although the `units` attribute says "percent".
  Seasonal `target` = FIRST month of the 3-month season (checked: monthly coverage Dec-Aug fits only
  this labelling, and seasonal probabilities correlate 0.91 with months t..t+2 vs 0.84 with t-1..t+1).
  The `.adj` variant is not used: its adjustment is not documented publicly.
- IRI Data Library `NMME_Seasonal_Forecast/{Precipitation,Temperature}_ELR`, downloads without sign-in
  (per the Data Library notice), NetCDF-3, 1° grid, categories Below_Normal / Normal / Above_Normal in
  percent. Lead L=1 of the December issue (F=803.5) = January-March (checked by correlation with the
  NMME seasons: L1↔JFM, L2↔FMA, L3↔MAM, L4↔AMJ).
"""
from __future__ import annotations

import datetime as dt
import email.utils
import hashlib
import json
import ssl
import subprocess
import tempfile
import urllib.error
import urllib.request
from dataclasses import dataclass
from pathlib import Path

import numpy as np

from . import config
from .boundaries import Region
from .netcdf3 import open_nc3
from .zonal import Grid, inside_fraction

OUTLOOK_DIR = config.ORIGINAL_DIR / "outlook"
CATEGORIES = ("below", "normal", "above")
# Bins for the dominant-category map, as in common tercile maps: below 40 % no clear tilt.
DOMINANT_BINS = (40, 50, 60, 70)


@dataclass(frozen=True)
class Variant:
    source: str      # "iri" | "nmme"
    variable: str    # "precip" | "temp"
    url: str
    filename: str


def months_since_1960(year: int, month: int) -> int:
    return (year - 1960) * 12 + (month - 1)


def from_months_since_1960(t: int) -> tuple[int, int]:
    return 1960 + t // 12, t % 12 + 1


def add_months(year: int, month: int, k: int) -> tuple[int, int]:
    return from_months_since_1960(months_since_1960(year, month) + k)


def lead_months(issue: tuple[int, int], target: tuple[int, int]) -> int:
    """Months from the issue month to the first month of the target season (December issue, January target: 1)."""
    return months_since_1960(*target) - months_since_1960(*issue)


MONTHS_ES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
             "noviembre", "diciembre")


def ym(year: int, month: int) -> str:
    return f"{year}-{month:02d}"


def season_label(year: int, month: int) -> str:
    """Spanish label of the 3-month season that starts in year-month (e.g. "enero–marzo de 2027")."""
    y2, m2 = add_months(year, month, 2)
    if y2 == year:
        return f"{MONTHS_ES[month - 1]}–{MONTHS_ES[m2 - 1]} de {year}"
    return f"{MONTHS_ES[month - 1]} de {year}–{MONTHS_ES[m2 - 1]} de {y2}"


def variants(issue_year: int, issue_month: int) -> list[Variant]:
    ym = f"{issue_year}{issue_month:02d}"
    f_iri = months_since_1960(issue_year, issue_month) + 0.5
    iri = "https://iridl.ldeo.columbia.edu/SOURCES/.IRI/.FD/.NMME_Seasonal_Forecast/.{ds}/.prob/F/{f}/VALUE/data.nc"
    nmme = "https://ftp.cpc.ncep.noaa.gov/NMME/prob/netcdf/{v}.{ym}.prob.seas.nc"
    return [
        Variant("iri", "precip", iri.format(ds="Precipitation_ELR", f=f_iri), f"iri_precipitation_elr_{ym}.nc"),
        Variant("iri", "temp", iri.format(ds="Temperature_ELR", f=f_iri), f"iri_temperature_elr_{ym}.nc"),
        Variant("nmme", "precip", nmme.format(v="prate", ym=ym), f"prate.{ym}.prob.seas.nc"),
        Variant("nmme", "temp", nmme.format(v="tmp2m", ym=ym), f"tmp2m.{ym}.prob.seas.nc"),
    ]


def _download(url: str) -> tuple[bytes, dict]:
    """HTTPS download with certificate verification always on. Python's bundled CA store lacks some newer
    roots (e.g. the IRI chain ends in "SSL.com TLS RSA Root CA 2022"); in that case use the system curl,
    which verifies against the operating system's trust store. Verification is never disabled."""
    req = urllib.request.Request(url, headers={"User-Agent": config.USER_AGENT})
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            return r.read(), {k.lower(): val for k, val in r.headers.items()}
    except urllib.error.URLError as e:
        if not isinstance(getattr(e, "reason", None), ssl.SSLCertVerificationError):
            raise
    with tempfile.TemporaryDirectory() as td:
        body_p, head_p = Path(td) / "body", Path(td) / "headers"
        subprocess.run(["curl", "--fail", "--silent", "--show-error", "--location", "--max-time", "300",
                        "-A", config.USER_AGENT, "-D", str(head_p), "-o", str(body_p), url], check=True)
        headers = {}
        for line in head_p.read_text(errors="replace").splitlines():
            if ":" in line:
                k, val = line.split(":", 1)
                headers[k.strip().lower()] = val.strip()
        return body_p.read_bytes(), headers


def fetch(issue_year: int, issue_month: int, log=print) -> list[dict]:
    """Download each file once and store it unchanged (append-only), with provenance in a log."""
    out = []
    for v in variants(issue_year, issue_month):
        d = OUTLOOK_DIR / v.source
        d.mkdir(parents=True, exist_ok=True)
        p = d / v.filename
        meta_p = p.with_suffix(p.suffix + ".json")
        if p.exists() and meta_p.exists():
            log(f"{v.source}/{v.variable}: {p.name} already stored; not downloaded again")
            out.append(json.loads(meta_p.read_text(encoding="utf-8")))
            continue
        body, headers = _download(v.url)
        if body[:3] != b"CDF":
            raise RuntimeError(f"{v.url}: not a NetCDF-3 file")
        p.write_bytes(body)
        meta = {"source": v.source, "variable": v.variable, "url": v.url, "file": p.name,
                "sha256": hashlib.sha256(body).hexdigest(), "bytes": len(body),
                "last_modified": headers.get("last-modified"), "etag": headers.get("etag"),
                "retrieved_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")}
        meta_p.write_text(json.dumps(meta, indent=1), encoding="utf-8")
        log(f"{v.source}/{v.variable}: stored {p.name} ({len(body) / 1e6:.1f} MB) sha256={meta['sha256'][:12]}")
        out.append(meta)
    return out


@dataclass
class Field:
    """Tercile probabilities (percent) on a 1° grid window, cells flattened row-major (lat desc, lon asc)."""
    grid: Grid
    probs: dict[str, np.ndarray]  # category -> (n_cells,) percent, NaN = no forecast (e.g. ocean mask)


def _window(lat: np.ndarray, lon: np.ndarray):
    lon180 = np.where(lon > 180, lon - 360, lon)
    I = np.where((lat >= 11) & (lat <= 18))[0]
    J = np.where((lon180 >= -91) & (lon180 <= -82))[0]
    I = I[np.argsort(-lat[I])]          # latitude descending
    J = J[np.argsort(lon180[J])]        # longitude ascending
    return I, J, lat[I], lon180[J]


def stored_targets(source: str, path: Path, issue: tuple[int, int]) -> list[tuple[int, int]]:
    """Seasons (first month) present in a stored file whose first month is after the issue month (lead >= 1).
    The file must belong to the expected issue: IRI's F and NMME's initial_time are checked."""
    nc = open_nc3(path.read_bytes())
    if source == "iri":
        f = nc.read("F")
        if f.size != 1 or not np.isclose(float(f[0]), months_since_1960(*issue) + 0.5):
            raise ValueError(f"{path.name}: issue F={f.tolist()} is not {ym(*issue)}")
        leads = nc.read("L")
        if not np.allclose(leads, np.round(leads)):
            raise ValueError(f"{path.name}: non-integer leads {leads.tolist()}")
        found = [add_months(*issue, int(round(float(x)))) for x in leads]
    else:
        init = nc.read("initial_time")
        if init.size != 1 or not np.isclose(float(init[0]), months_since_1960(*issue)):
            raise ValueError(f"{path.name}: initial_time {init.tolist()} is not {ym(*issue)}")
        target = nc.read("target")
        if not np.allclose(target, np.round(target)):
            raise ValueError(f"{path.name}: non-integer targets {target.tolist()}")
        found = [from_months_since_1960(int(round(float(x)))) for x in target]
    return sorted(t for t in set(found) if lead_months(issue, t) >= 1)


def read_nmme(path: Path, target_year: int, target_month: int) -> Field:
    nc = open_nc3(path.read_bytes())
    target = nc.read("target")
    want = months_since_1960(target_year, target_month)
    hits = np.where(np.isclose(target, want))[0]
    if hits.size != 1:
        raise ValueError(f"{path.name}: no seasonal target starting {target_year}-{target_month:02d}")
    t = int(hits[0])
    I, J, la, lo = _window(nc.read("lat"), nc.read("lon"))
    names = {"below": "prob_below", "normal": "prob_norm", "above": "prob_above"}
    probs = {c: 100.0 * nc.read(v)[t][np.ix_(I, J)].astype("float64").ravel() for c, v in names.items()}
    total = probs["below"] + probs["normal"] + probs["above"]
    ok = np.isfinite(total)
    if not np.allclose(total[ok], 100.0, atol=0.6):
        raise ValueError(f"{path.name}: tercile probabilities do not sum to 1")
    return Field(Grid(la, lo), probs)


def read_iri(path: Path, lead: int) -> Field:
    nc = open_nc3(path.read_bytes())
    leads = nc.read("L")
    li = np.where(np.isclose(leads, lead))[0]
    if li.size != 1:
        raise ValueError(f"{path.name}: lead {lead} not present")
    labels = ["".join(chr(b) for b in row if 32 <= b < 127) for row in nc.read("C").astype(np.uint8)]
    order = {"Below_Normal": "below", "Normal": "normal", "Above_Normal": "above"}
    if sorted(labels) != sorted(order):
        raise ValueError(f"{path.name}: unexpected categories {labels}")
    P = nc.read("prob")[0, int(li[0])]  # C, Y, X
    I, J, la, lo = _window(nc.read("Y"), nc.read("X"))
    probs = {order[lab]: P[k][np.ix_(I, J)].astype("float64").ravel() for k, lab in enumerate(labels)}
    total = probs["below"] + probs["normal"] + probs["above"]
    ok = np.isfinite(total)
    if not np.allclose(total[ok], 100.0, atol=0.6):
        raise ValueError(f"{path.name}: tercile probabilities do not sum to 100")
    return Field(Grid(la, lo), probs)


def dominant(b: float, n: float, a: float) -> tuple[str | None, float | None]:
    """Most likely category, or None when no category reaches 40 % (no clear tilt) or values are missing."""
    vals = {"below": b, "normal": n, "above": a}
    if any(v is None or not np.isfinite(v) for v in vals.values()):
        return None, None
    cat = max(vals, key=vals.get)
    return (cat, vals[cat]) if vals[cat] >= DOMINANT_BINS[0] else (None, vals[cat])


def summarize(field: Field, regions: list[Region]) -> tuple[list[dict], dict]:
    """Cells touching Honduras with their probabilities; area-weighted mean probabilities per region."""
    g = field.grid
    fr_country = inside_fraction(g, regions[0].geom)
    idx = np.where(fr_country > 0)[0]
    cells = []
    for k, i in enumerate(idx):
        b, n, a = (field.probs[c][i] for c in CATEGORIES)
        cat, p = dominant(b, n, a)
        cells.append({
            "id": k, "lon": round(float(g.clon[i]), 3), "lat": round(float(g.clat[i]), 3),
            "inside_fraction": round(float(fr_country[i]), 4),
            "below": None if not np.isfinite(b) else round(float(b), 1),
            "normal": None if not np.isfinite(n) else round(float(n), 1),
            "above": None if not np.isfinite(a) else round(float(a), 1),
            "dominant": cat,
        })
    out = {}
    for rg in regions:
        fr = inside_fraction(g, rg.geom)
        w = fr * g.area_km2
        ok = w > 0
        for c in CATEGORIES:
            ok &= np.isfinite(field.probs[c])
        tot = float(w[ok].sum())
        rec = {"full_cell_equivalents": round(float(fr.sum()), 3), "n_cells": int((fr > 0).sum()),
               "coarse": float(fr.sum()) < config.COARSE_CELL_EQUIVALENTS,
               "covered_fraction": round(tot / float(w.sum()), 4) if w.sum() > 0 else 0.0}
        for c in CATEGORIES:
            rec[c] = round(float((w[ok] * field.probs[c][ok]).sum() / tot), 1) if tot > 0 else None
        cat, _ = dominant(rec["below"], rec["normal"], rec["above"]) if tot > 0 else (None, None)
        rec["dominant"] = cat
        out[rg.id] = rec
    return cells, out


def cells_geojson(cells: list[dict], step: float = 1.0) -> dict:
    feats = []
    for c in cells:
        x, y, h = c["lon"], c["lat"], step / 2
        ring = [[x - h, y - h], [x + h, y - h], [x + h, y + h], [x - h, y + h], [x - h, y - h]]
        feats.append({"type": "Feature", "id": c["id"], "properties": {"cell_id": c["id"]},
                      "geometry": {"type": "Polygon", "coordinates": [ring]}})
    return {"type": "FeatureCollection", "features": feats}


# Verified metadata shown in the interface (Spanish). [I] = inferred from the data and documented checks.
SOURCE_META = {
    "iri": {
        "name": "IRI, Universidad de Columbia (pronóstico estacional calibrado)",
        "plain": "Pronóstico calibrado de la Universidad de Columbia",
        "dataset": "IRI Data Library, NMME_Seasonal_Forecast (Precipitation_ELR, Temperature_ELR)",
        "method": "Basado en el conjunto de modelos NMME, con calibración estadística (ELR, regresión logística "
                  "extendida, según el nombre del conjunto de datos). La documentación detallada del método no se "
                  "pudo consultar: la web del Data Library exige iniciar sesión.",
        "calibration": "Calibrado (ELR).",
        "reference": "No verificado en esta versión.",
        "resolution": "Malla de 1° (unos 110 km)",
        "licence": "No verificada. Las descargas no requieren sesión según el aviso del Data Library; las condiciones "
                   "de redistribución están pendientes de revisión.",
        "limitations": [
            "Una celda de 110 km mezcla zonas muy distintas: describe la región, no un municipio ni un departamento pequeño.",
            "El mar está enmascarado (sin pronóstico).",
            "Licencia y periodo de referencia climatológico sin verificar.",
        ],
    },
    "nmme": {
        "name": "NMME, Centro de Predicción Climática de la NOAA (probabilidades del ensamble)",
        "plain": "Conjunto de modelos de Norteamérica, sin calibrar",
        "dataset": "NOAA CPC, NMME/prob/netcdf ({var}.{issue}.prob.seas.nc)",
        "method": "Proporción de los 79 miembros de varios modelos que caen en cada tercil; todos los miembros pesan "
                  "igual (CPC, NMME_PROB_descr).",
        "calibration": "Sin calibración estadística (se usan los archivos sin «.adj»; la versión «.adj» no tiene "
                       "metodología publicada y no se usa).",
        "reference": "Terciles de los retropronósticos 1982–2010 de cada modelo.",
        "resolution": "Malla de 1° (unos 110 km)",
        "licence": "Dominio público según el aviso general del Servicio Meteorológico Nacional de EE. UU.; la página de "
                   "NMME no indica una licencia propia.",
        "limitations": [
            "Probabilidades crudas del ensamble: al no estar calibradas pueden expresar más seguridad de la que "
            "justifica la habilidad real de los modelos.",
            "Una celda de 110 km mezcla zonas muy distintas: describe la región, no un municipio ni un departamento pequeño.",
            "El atributo de unidades del archivo dice «percent» pero los valores son fracciones; GCI los convierte a %.",
        ],
    },
}

PENDING_SOURCES = [
    {"id": "fcac", "name": "Foro del Clima de América Central (CRRH-SICA)",
     "status": "No integrado",
     "note": "Según la prensa, el LXXXII Foro publicó una perspectiva para diciembre de 2026 a abril de 2027. No se "
             "localizó el documento oficial y el Foro publica mapas por zonas en PDF, no datos en malla extraíbles. "
             "GCI no transcribe probabilidades que no pudo verificar."},
    {"id": "c3s", "name": "Copernicus C3S, pronósticos estacionales multisistema",
     "status": "No integrado",
     "note": "Requiere una cuenta del Climate Data Store y una clave de acceso. Se puede integrar si el propietario "
             "crea la cuenta y configura la clave en su equipo."},
]


# Evidence shown with seasons whose first month is April or May: a verified quote in
# docs/research/2026-12-17-alertas-y-base-evidencia.md (T1). It is about El Niño forecasts, and is shown as such.
PREDICTABILITY_NOTE = {
    "first_months": [4, 5],
    "text": "El disparador de El Niño del protocolo de acción temprana por sequía de la Cruz Roja Hondureña e IFRC "
            "excluye los trimestres abril–junio y mayo–julio por la llamada barrera de predictibilidad.",
    "source": "Cruz Roja Hondureña e IFRC, Early Action Protocol Honduras – Drought (resumen, 2023)",
    "url": "https://go-api.ifrc.org/api/DownloadFile/83851/EAP2023HN02_EAPSummary",
}

LEAD_NOTE = ("El plazo es el número de meses entre el mes de emisión y el primer mes del trimestre. Estos archivos no "
             "incluyen el acierto de cada fuente según el plazo, así que GCI no puede mostrar cuánto cambia la "
             "confiabilidad entre un trimestre y otro.")


def _lead_note(source: str, issue: tuple[int, int], targets: list[tuple[int, int]]) -> str:
    first, last = targets[0], targets[-1]
    head = f"Emisión de {MONTHS_ES[issue[1] - 1]} de {issue[0]}. "
    span = (f"de {season_label(*first)} a {season_label(*last)}" if first != last else season_label(*first))
    if source == "iri":
        return (head + f"Plazos {lead_months(issue, first)} a {lead_months(issue, last)}: {span}. La correspondencia "
                "entre plazo y trimestre se verificó comparando cada plazo con los trimestres de NMME.")
    return (head + "Cada trimestre se rotula por su primer mes (verificado con los datos). GCI muestra los que "
            f"empiezan después del mes de emisión: {span}.")


def build(regions: list[Region], issue: tuple[int, int] = (2026, 12), log=print) -> dict | None:
    """Return the outlook section of the package (JSON-ready) or None if no originals are stored.

    Every season in the stored files whose first month is after the issue month is built, one file per source,
    variable and season. Sources are never combined; a season lists only the sources that forecast it."""
    out_sources = []
    files: dict[str, object] = {}
    targets_of: dict[str, set[tuple[int, int]]] = {}
    for v in variants(*issue):
        p = OUTLOOK_DIR / v.source / v.filename
        meta_p = p.with_suffix(p.suffix + ".json")
        if not p.exists() or not meta_p.exists():
            continue
        meta = json.loads(meta_p.read_text(encoding="utf-8"))
        if hashlib.sha256(p.read_bytes()).hexdigest() != meta["sha256"]:
            raise RuntimeError(f"{p.name}: stored file does not match its recorded SHA-256")
        issued = email.utils.parsedate_to_datetime(meta["last_modified"]).date().isoformat() if meta.get("last_modified") else None
        geo = f"outlook/cells_{v.source}.geojson"
        for target in stored_targets(v.source, p, issue):
            lead = lead_months(issue, target)
            field = read_iri(p, lead) if v.source == "iri" else read_nmme(p, *target)
            cells, regs = summarize(field, regions)
            shape = cells_geojson(cells)
            if geo in files and files[geo] != shape:
                raise ValueError(f"{p.name}: the {ym(*target)} grid differs from the other seasons of {v.source}")
            files.setdefault(geo, shape)
            rel = f"outlook/{v.source}_{v.variable}_{ym(*target)}.json"
            files[rel] = {"source": v.source, "variable": v.variable, "target": ym(*target), "lead_months": lead,
                          "cells": cells, "regions": regs}
            targets_of.setdefault(v.source, set()).add(target)
            out_sources.append({"source": v.source, "variable": v.variable, "target": ym(*target),
                                "lead_months": lead, "file": rel, "url": v.url, "original_sha256": meta["sha256"],
                                "published": issued, "retrieved_utc": meta["retrieved_utc"]})
            log(f"outlook {v.source}_{v.variable} {ym(*target)} (plazo {lead}): {len(cells)} cells; Honduras "
                f"{regs['HN']['below']}/{regs['HN']['normal']}/{regs['HN']['above']}")
    if not out_sources:
        return None
    seasons = []
    for target in sorted(set().union(*targets_of.values())):
        end = add_months(*target, 2)
        season = {"target": ym(*target), "lead_months": lead_months(issue, target),
                  "valid": {"from": ym(*target), "to": ym(*end), "label": season_label(*target)},
                  "sources": [s for s in ("iri", "nmme") if target in targets_of.get(s, set())]}
        if target[1] in PREDICTABILITY_NOTE["first_months"]:
            season["predictability_note"] = True
        seasons.append(season)
    source_meta = {k: {**m, "lead_note": _lead_note(k, issue, sorted(targets_of[k]))} if k in targets_of else dict(m)
                   for k, m in SOURCE_META.items()}
    return {
        "section": {
            "status": "available",
            "data_class": "seasonal_forecast_probabilistic",
            "issue": ym(*issue),
            "seasons": seasons,
            "default_target": seasons[0]["target"],
            "lead_note": LEAD_NOTE,
            "predictability_note": {k: v for k, v in PREDICTABILITY_NOTE.items() if k != "first_months"},
            "categories": {"below": "Por debajo de lo normal", "normal": "Cerca de lo normal", "above": "Por encima de lo normal"},
            "dominant_bins": list(DOMINANT_BINS),
            "region_method": "Promedio de las probabilidades de las celdas ponderado por el área de la región que cubre cada una.",
            "sources": out_sources,
            "source_meta": source_meta,
            "pending_sources": PENDING_SOURCES,
            "note": "Cada fuente se muestra por separado; GCI no combina pronósticos. Cada trimestre es un pronóstico "
                    "de tres meses, no del año completo.",
        },
        "files": files,
    }
