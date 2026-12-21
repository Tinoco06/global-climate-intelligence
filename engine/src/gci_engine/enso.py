"""ENSO analog years (ADR-0025): the RONI of NOAA CPC, stored verbatim, its El Niño episodes, and the past episodes
that qualify as analogs of the current one.

Only the index is handled here. The rainfall lines shown for each analog are the per-year stats already in the
package: nothing about rainfall is computed in this module.

Rules (ADR-0025 §3):
- An El Niño episode is a run of at least MIN_SEASONS consecutive overlapping seasons with RONI >= +0.5 (CPC's rule).
- The current episode is a run that reaches the last season of the table (it may still be under MIN_SEASONS: then
  there is no current episode yet).
- An analog is a closed episode whose peak is >= ANALOG_PEAK_MIN (two decimals, as published) and whose window lies
  inside the package's years.
- The window of an episode runs from July before its peak to June after it: July of the peak's central-month year
  when that month is July or later, else July of the year before; 36 dekads.

Year convention: CPC labels a season with the year of its central month (DJF 1992 = December 1991 to February 1992).
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path

from . import config, coverage

RONI_URL = "https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt"
ENSO_DIR = config.ORIGINAL_DIR / "enso"
SEASONS = ("DJF", "JFM", "FMA", "MAM", "AMJ", "MJJ", "JJA", "JAS", "ASO", "SON", "OND", "NDJ")
HEADER = ["SEAS", "YR", "ANOM"]
EL_NINO_MIN = 0.5
MIN_SEASONS = 5
ANALOG_PEAK_MIN = 1.5
_EPS = 1e-9
PROVIDER = "NOAA Climate Prediction Center (CPC)"
DISCLAIMER_URL = "https://www.weather.gov/disclaimer/"
CENAOS_URL = "https://cenaos.copeco.gob.hn/"
MONTHS_ES = ("enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre",
             "noviembre", "diciembre")


class EnsoFormatError(ValueError):
    pass


# --- the file -------------------------------------------------------------------------------------------------

def parse(text: str) -> list[dict]:
    """[{season, year, anom}] in table order. Refuses anything but the exact header, the 12 seasons in their cyclic
    order without gaps, and the year moving on exactly at DJF."""
    lines = [ln for ln in text.splitlines() if ln.strip()]
    if not lines or lines[0].split() != HEADER:
        raise EnsoFormatError(f"unexpected header: {lines[0] if lines else '(empty)'!r}; expected 'SEAS YR ANOM'")
    out: list[dict] = []
    for i, ln in enumerate(lines[1:], start=2):
        parts = ln.split()
        if len(parts) != 3 or parts[0] not in SEASONS:
            raise EnsoFormatError(f"line {i}: {ln!r}")
        try:
            year, anom = int(parts[1]), float(parts[2])
        except ValueError:
            raise EnsoFormatError(f"line {i}: {ln!r}") from None
        if not -10 < anom < 10:
            raise EnsoFormatError(f"line {i}: value out of range: {anom}")
        if out:
            prev = out[-1]
            k = SEASONS.index(prev["season"])
            want_season = SEASONS[(k + 1) % 12]
            want_year = prev["year"] + (1 if want_season == "DJF" else 0)
            if (parts[0], year) != (want_season, want_year):
                raise EnsoFormatError(f"line {i}: {parts[0]} {year} after {prev['season']} {prev['year']}; "
                                      f"expected {want_season} {want_year}")
        out.append({"season": parts[0], "year": year, "anom": anom})
    if not out:
        raise EnsoFormatError("the table has no seasons")
    return out


def fetch(log=print) -> dict:
    """Download the RONI table once and store it unchanged (append-only: a new content is a new file), with its
    provenance. Run by hand only (`gci-engine enso-fetch`); the build never downloads."""
    from .outlook import _download  # same HTTPS path as the outlooks, certificate verification always on

    body, headers = _download(RONI_URL)
    seasons = parse(body.decode("ascii"))
    sha = hashlib.sha256(body).hexdigest()
    ENSO_DIR.mkdir(parents=True, exist_ok=True)
    p = ENSO_DIR / f"RONI_{sha[:12]}.ascii.txt"
    meta_p = p.with_suffix(p.suffix + ".json")
    if p.exists() and meta_p.exists():
        log(f"RONI: {p.name} already stored (same content); not written again")
        return json.loads(meta_p.read_text(encoding="utf-8"))
    p.write_bytes(body)
    last = seasons[-1]
    meta = {"index": "RONI", "url": RONI_URL, "file": p.name, "sha256": sha, "bytes": len(body),
            "last_modified": headers.get("last-modified"), "etag": headers.get("etag"),
            "retrieved_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
            "last_season": f"{last['season']} {last['year']}"}
    meta_p.write_text(json.dumps(meta, indent=1), encoding="utf-8")
    log(f"RONI: stored {p.name} ({len(body)} bytes), last season {meta['last_season']}")
    return meta


def latest_stored(enso_dir: Path = ENSO_DIR) -> tuple[Path, dict] | None:
    """The most recently retrieved stored file whose content still matches its recorded SHA-256, or None."""
    metas = []
    for mp in enso_dir.glob("RONI_*.ascii.txt.json"):
        meta = json.loads(mp.read_text(encoding="utf-8"))
        metas.append((meta["retrieved_utc"], mp, meta))
    if not metas:
        return None
    _, mp, meta = max(metas)
    p = mp.with_name(meta["file"])
    if hashlib.sha256(p.read_bytes()).hexdigest() != meta["sha256"]:
        raise EnsoFormatError(f"{p.name}: content does not match its recorded SHA-256")
    return p, meta


# --- episodes and analogs -------------------------------------------------------------------------------------

def central_month(season: str, year: int) -> tuple[int, int]:
    """(year, month) of the central month of a season label (CPC: the label's year is the central month's)."""
    return year, SEASONS.index(season) + 1


def episodes(seasons: list[dict]) -> list[dict]:
    """El Niño episodes: runs of RONI >= +0.5. Closed runs need MIN_SEASONS seasons; a run that reaches the end of
    the table is returned as open when it already has MIN_SEASONS seasons."""
    out, run = [], []

    def close(open_: bool):
        if len(run) >= MIN_SEASONS:
            peak = max(run, key=lambda r: r["anom"])  # the first season with the highest value
            out.append({"start": {"season": run[0]["season"], "year": run[0]["year"]},
                        "end": {"season": run[-1]["season"], "year": run[-1]["year"]},
                        "n_seasons": len(run), "peak": peak["anom"],
                        "peak_season": {"season": peak["season"], "year": peak["year"]}, "open": open_})

    for r in seasons:
        if r["anom"] >= EL_NINO_MIN - _EPS:
            run.append(r)
        else:
            close(False)
            run = []
    close(True)
    return out


def window(ep: dict) -> dict:
    """July before the episode's peak to June after it: 36 dekad dates."""
    y, m = central_month(ep["peak_season"]["season"], ep["peak_season"]["year"])
    y0 = y if m >= 7 else y - 1
    dates = [d for d in coverage.dekads_of(y0) if d >= f"{y0}-07-01"] + \
            [d for d in coverage.dekads_of(y0 + 1) if d < f"{y0 + 1}-07-01"]
    return {"first_year": y0, "from": dates[0], "to": dates[-1], "dates": dates}


def label(ep: dict) -> str:
    y0 = window(ep)["first_year"]
    return f"{y0}–{str(y0 + 1)[-2:]}"


def analogs(eps: list[dict], years: list[int]) -> list[dict]:
    """Closed episodes with a peak >= ANALOG_PEAK_MIN whose window is inside the package's years, oldest first."""
    out = []
    for ep in eps:
        if ep["open"] or ep["peak"] < ANALOG_PEAK_MIN - _EPS:
            continue
        w = window(ep)
        if w["first_year"] in years and w["first_year"] + 1 in years:
            out.append({"label": label(ep), "peak": ep["peak"], "peak_season": ep["peak_season"],
                        "start": ep["start"], "end": ep["end"],
                        "window": {"from": w["from"], "to": w["to"]}})
    return out


def season_text(season: str, year: int) -> str:
    """'septiembre–noviembre de 2026' (a season that crosses the year names both years)."""
    k = SEASONS.index(season)
    first, last = (k - 1) % 12, (k + 1) % 12
    y_first = year - 1 if k == 0 else year
    y_last = year + 1 if k == 11 else year
    if y_first == y_last:
        return f"{MONTHS_ES[first]}–{MONTHS_ES[last]} de {y_last}"
    return f"{MONTHS_ES[first]} de {y_first}–{MONTHS_ES[last]} de {y_last}"


def derive(seasons: list[dict], years: list[int]) -> dict:
    """Everything the package carries that is computed from the seasons: episodes, current episode, analogs."""
    eps = episodes(seasons)
    current = next((e for e in eps if e["open"]), None)
    return {
        "episodes": eps,
        "current": None if current is None else {**current, "label": label(current),
                                                 "window": {k: v for k, v in window(current).items() if k != "dates"}},
        "analogs": analogs(eps, years),
    }


# --- package ----------------------------------------------------------------------------------------------------

RULE = {"el_nino_min": EL_NINO_MIN, "min_seasons": MIN_SEASONS, "analog_peak_min": ANALOG_PEAK_MIN,
        "window": "julio antes del pico a junio después (36 dekads)"}

LIMITATIONS = [
    "Historia, no pronóstico: muestra qué pasó con la lluvia en años pasados, no qué pasará en 2027.",
    "ENSO explica solo una parte de la lluvia del Corredor Seco: según la ventana del año, entre 9 % y 27 % de su "
    "variación en 1982–2016 (Kowal et al. 2022, Int. J. Climatol. 42, 4953). El Atlántico y otros factores también "
    "pesan.",
    "Su efecto es más claro de julio a octubre (canícula y Postrera). De enero a junio, los meses que siguen al pico, "
    "la señal es más débil.",
    "Los episodios de El Niño fuertes no son iguales entre sí. Con pocos episodios, la muestra es pequeña.",
    "Los años análogos de 1991–2020 están dentro del periodo de referencia con el que el proveedor calcula el SPI.",
    "CPC puede revisar los valores recientes del RONI hasta dos meses después de publicarlos.",
]


def package_file(seasons: list[dict], meta: dict, years: list[int]) -> dict:
    return {"index": "RONI", "provider": PROVIDER,
            "source": {k: meta.get(k) for k in ("url", "file", "sha256", "bytes", "last_modified", "retrieved_utc",
                                                 "last_season")},
            "year_convention": "El año de cada trimestre es el de su mes central (DJF 1992 = diciembre de 1991 a "
                               "febrero de 1992).",
            "rule": RULE, "seasons": seasons, **derive(seasons, years)}


def catalog_section(pkg_file: dict | None) -> dict:
    if pkg_file is None:
        return {"status": "not_available",
                "note": "No hay un archivo del índice RONI guardado (gci-engine enso-fetch); no se muestran años "
                        "análogos."}
    cur, an = pkg_file["current"], pkg_file["analogs"]
    last = pkg_file["seasons"][-1]
    return {
        "status": "available",
        "index": "RONI",
        "provider": PROVIDER,
        "file": "enso/roni.json",
        "source": pkg_file["source"],
        "licence": {"text": "Datos de NOAA/NWS, de dominio público salvo que la página diga otra cosa. GCI no "
                            "tiene el aval de NOAA y no presenta valores derivados como oficiales.",
                    "url": DISCLAIMER_URL},
        "latest": {"season": last["season"], "year": last["year"], "anom": last["anom"],
                   "text": season_text(last["season"], last["year"])},
        "current": cur,
        "analogs": [a["label"] for a in an],
        "rule": RULE,
        "data_class_note": "Lluvia: SPI-3 observado (CHIRPS) o reanálisis (ERA5). Índice: análisis observado de la "
                           "temperatura del mar (CPC). No es un pronóstico.",
        "limitations": LIMITATIONS,
        "cenaos": {"text": "CENAOS (COPECO), el servicio nacional, también usa años análogos: en su perspectiva del "
                           "9 de septiembre de 2026 usó 1982, 1997, 2015 y 2023, con el índice ONI. Con el RONI, "
                           "2023–24 no llega a 1.5, y 1982 es anterior al historial de GCI. GCI no reproduce la "
                           "elección de CENAOS, que sigue siendo la autoridad nacional.",
                   "url": CENAOS_URL},
    }


def build(years: list[int], enso_dir: Path = ENSO_DIR, log=print) -> dict | None:
    """The package file from the latest stored RONI table, or None when none is stored."""
    found = latest_stored(enso_dir)
    if found is None:
        log("enso: no stored RONI file; analog years not available")
        return None
    p, meta = found
    seasons = parse(p.read_text(encoding="ascii"))
    out = package_file(seasons, meta, years)
    log(f"enso: RONI {meta['last_season']}, {len(out['episodes'])} El Niño episodes, analogs "
        f"{', '.join(a['label'] for a in out['analogs']) or 'none'}")
    return out
