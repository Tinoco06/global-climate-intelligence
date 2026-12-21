"""SYNTHETIC extractions for developing the web app without real data.

They use the same grids as the real partial extractions (docs/09 §8) so the whole pipeline is
exercised, but every value is artificial. Files are flagged synthetic=1 and live in
data/synthetic/, never in data/original/. Packages built from them are labelled synthetic.
"""
from __future__ import annotations

import datetime as dt
from pathlib import Path

import numpy as np

from . import config
from .extract import write_extraction

# Grids of the real extraction windows (cell centres), from the audited samples.
GRIDS = {
    "spc03": dict(lat0=17.775, n_lat=102, lon0=-89.575, n_lon=134, step=0.05, n_dekads=30),
    "spa03": dict(lat0=17.625, n_lat=20, lon0=-89.375, n_lon=26, step=0.25, n_dekads=34),
}


def _field(pid: str, lat: np.ndarray, lon: np.ndarray, n_t: int, seed: int, amp: float = 1.0) -> np.ndarray:
    rng = np.random.default_rng(seed)
    LON, LAT = np.meshgrid(lon, lat)
    out = np.empty((n_t, lat.size, lon.size), dtype="float32")
    for t in range(n_t):
        phase = t / max(n_t - 1, 1)
        # a dry anomaly growing over the south-west, a wet one in the north-east (artificial)
        south = -2.2 * amp * phase * np.exp(-(((LON + 87.2) / 1.1) ** 2 + ((LAT - 13.4) / 0.9) ** 2))
        north = 1.4 * amp * (1 - phase) * np.exp(-(((LON + 85.0) / 1.5) ** 2 + ((LAT - 15.8) / 1.0) ** 2))
        wave = 0.35 * np.sin(LON * 1.3 + t * 0.4) * np.cos(LAT * 1.1)
        noise = rng.normal(0, 0.12 if pid == "spc03" else 0.06, LON.shape)
        out[t] = (south + north + wave + noise).astype("float32")
    # a block of missing cells inside Honduras to exercise the "no data" path
    hole = (np.abs(LAT - 14.5) < 0.2) & (np.abs(LON + 87.0) < 0.2)
    out[:, hole] = np.nan
    return out


DEFAULT_YEARS = (2024, 2025, 2026)  # the last year is partial, as the provider's current year is


def _write_year(pid: str, year: int, n_dekads: int, i: int, out_dir: Path) -> Path:
    g = GRIDS[pid]
    epoch = dt.date(1970, 1, 1)
    lat = np.round(g["lat0"] - g["step"] * np.arange(g["n_lat"]), 6)
    lon = np.round(g["lon0"] + g["step"] * np.arange(g["n_lon"]), 6)
    dates = [dt.date(year, m, d).isoformat() for m in range(1, 13) for d in (1, 11, 21)][:n_dekads]
    time = np.array([(dt.date.fromisoformat(d) - epoch).days for d in dates], dtype="float64")
    # artificial and different every year, so that side-by-side views of the years can be developed
    data = _field(pid, lat, lon, len(dates), seed=1000 + i + 17 * (year - 2026), amp=1.0 + 0.12 * ((year - 2026) % 3))
    p = out_dir / f"{pid}_{year}_SYNTHETIC.h5"
    write_extraction(p, data=data, lat=lat, lon=lon, time=time, time_units="days since 1970-01-01 00:00:00",
                     dates=dates, attrs={"product_id": pid, "synthetic": 1,
                                         "extraction": "SYNTHETIC: artificial values for interface development",
                                         "fill_value": float("nan"), "scale_factor": 1.0, "add_offset": 0.0,
                                         "engine_version": config.ENGINE_VERSION})
    return p


def make_history_extractions(years=DEFAULT_YEARS, out_dir: Path = config.SYNTHETIC_DIR / "original"
                             ) -> dict[tuple[str, int], Path]:
    """SYNTHETIC extractions of consecutive years, keyed (product, year). Every year has the 36 dekads except
    the last, which has the partial length of GRIDS (as the current year of the real files)."""
    years = sorted(years)
    paths = {}
    for i, (pid, g) in enumerate(GRIDS.items()):
        for year in years:
            paths[(pid, year)] = _write_year(pid, year, g["n_dekads"] if year == years[-1] else 36, i, out_dir)
    return paths


def make_extractions(year: int = 2026, out_dir: Path = config.SYNTHETIC_DIR / "original") -> dict[str, Path]:
    """One partial synthetic year, keyed by product."""
    return {pid: p for (pid, _), p in make_history_extractions([year], out_dir).items()}
