"""Zonal statistics, method M3 (exact area-weighted mean over valid cells).

Ported from the validated script gci_zonal.py (docs/09 appendix, SHA-256 in docs/10 §3.1).
M3 weight of a cell for a region = (fraction of the cell inside the region) x (spherical cell area).
Cell area on a sphere of radius R: A = R^2 * dlon(rad) * |sin(lat_n) - sin(lat_s)|.
The method is PROVISIONAL until the owner confirms DEC-05. Percentiles are not computed (DEC-39).
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
import shapely

from . import config


@dataclass
class Grid:
    """Regular lon/lat grid; lat/lon hold cell CENTRES (any order). Cells are flattened row-major (lat, lon)."""

    lat: np.ndarray
    lon: np.ndarray

    def __post_init__(self):
        self.lat = np.asarray(self.lat, dtype="float64")
        self.lon = np.asarray(self.lon, dtype="float64")
        self.dlat = float(abs(self.lat[1] - self.lat[0]))
        self.dlon = float(abs(self.lon[1] - self.lon[0]))
        lon2, lat2 = np.meshgrid(self.lon, self.lat)
        self.clon, self.clat = lon2.ravel(), lat2.ravel()
        self.boxes = shapely.box(
            self.clon - self.dlon / 2, self.clat - self.dlat / 2,
            self.clon + self.dlon / 2, self.clat + self.dlat / 2,
        )
        r = config.EARTH_RADIUS_KM
        self.area_km2 = (r**2) * np.radians(self.dlon) * np.abs(
            np.sin(np.radians(self.clat + self.dlat / 2)) - np.sin(np.radians(self.clat - self.dlat / 2))
        )

    @property
    def n(self) -> int:
        return self.clon.size

    def check_covers(self, geom: shapely.Geometry) -> None:
        minx, miny, maxx, maxy = geom.bounds
        if not (self.lon.min() - self.dlon / 2 <= minx and self.lon.max() + self.dlon / 2 >= maxx):
            raise ValueError("grid window does not cover the region in longitude")
        if not (self.lat.min() - self.dlat / 2 <= miny and self.lat.max() + self.dlat / 2 >= maxy):
            raise ValueError("grid window does not cover the region in latitude")


def inside_fraction(grid: Grid, geom: shapely.Geometry) -> np.ndarray:
    """Fraction (0..1, planar in degrees) of each cell that lies inside the geometry."""
    shapely.prepare(geom)
    touched = shapely.intersects(geom, grid.boxes)
    inside = shapely.contains(geom, grid.boxes)
    frac = np.zeros(grid.n)
    frac[inside] = 1.0
    partial = touched & ~inside
    if partial.any():
        frac[partial] = shapely.area(shapely.intersection(geom, grid.boxes[partial])) / (grid.dlon * grid.dlat)
    return np.clip(frac, 0.0, 1.0)


def mask_missing(raw: np.ndarray, fill_value: float | None, scale: float = 1.0, offset: float = 0.0) -> np.ndarray:
    """Raw stored values -> physical values with NaN for missing (NaN, fill, or |v| >= 1e19)."""
    v = np.asarray(raw, dtype="float64")
    bad = np.isnan(v) | (np.abs(v) >= 1e19)
    if fill_value is not None and not np.isnan(fill_value):
        bad |= v == fill_value
    return np.where(bad, np.nan, v * scale + offset)


def classify(v: np.ndarray) -> np.ndarray:
    """Legend class index (0..6) per config.LEGEND_CLASSES convention; -1 for missing."""
    c = np.full(v.shape, -1, dtype=int)
    with np.errstate(invalid="ignore"):
        c[v <= -2] = 0
        c[(v > -2) & (v <= -1.5)] = 1
        c[(v > -1.5) & (v <= -1)] = 2
        c[(v > -1) & (v < 1)] = 3
        c[(v >= 1) & (v < 1.5)] = 4
        c[(v >= 1.5) & (v < 2)] = 5
        c[v >= 2] = 6
    return c


def region_record(values: np.ndarray, weight: np.ndarray) -> dict:
    """M3 statistics for one dekad. `values`: physical values per cell (NaN = missing)."""
    ok = ~np.isnan(values) & (weight > 0)
    wv = np.where(ok, weight, 0.0)
    total = float(weight.sum())
    valid = float(wv.sum())
    rec = {
        "mean": None, "min": None, "max": None,
        "share_le_minus1": None, "share_le_minus2": None,
        "class_shares": None,
        "valid_area_fraction": valid / total if total > 0 else 0.0,
        "valid_area_km2": valid,
    }
    if valid <= 0:
        return rec
    v = values[ok]
    w = wv[ok]
    cls = classify(v)
    rec.update(
        mean=float((w * v).sum() / valid),
        min=float(v.min()),
        max=float(v.max()),
        share_le_minus1=float(w[v <= -1].sum() / valid),
        share_le_minus2=float(w[v <= -2].sum() / valid),
        class_shares=[float(w[cls == k].sum() / valid) for k in range(len(config.LEGEND_CLASSES))],
    )
    return rec
