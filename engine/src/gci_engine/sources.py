"""Discovery and pre-download verification of the provider's files (Copernicus GDO).

`plan()` checks, for each allowed product and year, BEFORE any data is read:
availability (listing, HEAD, Accept-Ranges, size, ETag, Last-Modified), provenance (folder and
version from config, filename pattern, NetCDF metadata read by Range: variable, grid, time axis),
and licence (the provider's product configuration and the files' own citation attributes).
"""
from __future__ import annotations

import datetime as dt
import json
import re
import urllib.request

import h5py
import numpy as np

from . import config
from .rangeio import HttpRangeFile, head

GDO_SITE = "https://drought.emergency.copernicus.eu"
PRODUCT_CFG_URL = GDO_SITE + "/services/productCfg?app=download"


def _get(url: str, timeout: int = 60) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": config.USER_AGENT})
    with urllib.request.urlopen(req, timeout=timeout) as r:
        return r.read()


def folder_url(product_id: str) -> str:
    return config.GDO_BASE + config.PRODUCTS[product_id].folder + "/"


def list_year_files(product_id: str, year: int) -> list[str]:
    html = _get(folder_url(product_id)).decode("utf-8", "replace")
    pat = re.compile(rf'href="({product_id}_m_gdo_{year}0101_{year}(\d{{4}})_t\.nc)"')
    return sorted({m.group(1) for m in pat.finditer(html)})


def _dec(v):
    if isinstance(v, bytes):
        return v.decode("utf-8", "replace")
    if isinstance(v, np.ndarray):
        if v.dtype.kind in "SO":
            return [_dec(x) for x in v.tolist()]
        return v.tolist() if v.size <= 8 else f"<array {v.shape}>"
    if isinstance(v, np.generic):
        return v.item()
    return v


def inspect_remote(url: str, variable: str) -> dict:
    """Metadata only (attributes, shapes, coordinates) via Range requests."""
    f = HttpRangeFile(url)
    with h5py.File(f, "r") as h:
        gattrs = {k: _dec(v) for k, v in h.attrs.items()}
        ds = h[variable]
        vattrs = {k: _dec(v) for k, v in ds.attrs.items() if k not in ("DIMENSION_LIST", "REFERENCE_LIST")}
        lat, lon, tm = h["lat"][:], h["lon"][:], h["time"][:]
        t_units = _dec(h["time"].attrs["units"])
        base = dt.datetime.strptime(t_units.split("since")[1].strip()[:19], "%Y-%m-%d %H:%M:%S")
        dates = [(base + dt.timedelta(days=int(d))).date().isoformat() for d in tm]
        out = {
            "global_attributes": gattrs,
            "variable_attributes": vattrs,
            "shape": list(ds.shape),
            "chunks": list(ds.chunks) if ds.chunks else None,
            "dtype": str(ds.dtype),
            "lat": [float(lat[0]), float(lat[-1]), int(lat.size)],
            "lon": [float(lon[0]), float(lon[-1]), int(lon.size)],
            "cell_deg": float(abs(lon[1] - lon[0])),
            "dates": dates,
        }
    out["bytes_for_metadata"] = f.bytes
    out["etag_at_inspect"] = f.etag
    return out


def provider_licence(product_cfg: dict, product_id: str) -> dict | None:
    """Find the product's entry in the provider configuration (structure varies; search by id)."""
    hits = []

    def walk(o, path):
        if isinstance(o, dict):
            if any(isinstance(v, str) and v == product_id for v in o.values()) or product_id in o:
                hits.append((path, o))
            for k, v in o.items():
                walk(v, path + [str(k)])
        elif isinstance(o, list):
            for i, v in enumerate(o):
                walk(v, path + [str(i)])

    walk(product_cfg, [])
    keys = ("licence", "license", "citation", "citation_statement", "name", "ftpUrl", "startDay", "endDay")
    for path, o in hits:
        sub = o.get(product_id, o) if isinstance(o.get(product_id), dict) else o
        found = {k: sub[k] for k in sub if any(x in k.lower() for x in keys)} if isinstance(sub, dict) else {}
        if found:
            return {"path": "/".join(path), **found}
    return None


def expected_dekads(year: int, through: str) -> list[str]:
    end = dt.date.fromisoformat(through)
    out = []
    for m in range(1, 13):
        for d in (1, 11, 21):
            x = dt.date(year, m, d)
            if x <= end:
                out.append(x.isoformat())
    return out


def plan(year: int) -> dict:
    report: dict = {"year": year, "checked_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
                    "products": {}, "issues": []}
    try:
        cfg = json.loads(_get(PRODUCT_CFG_URL))
        report["product_cfg_url"] = PRODUCT_CFG_URL
    except Exception as e:  # noqa: BLE001
        cfg = None
        report["issues"].append(f"product configuration not retrievable: {e}")
    for pid, prod in config.PRODUCTS.items():
        entry: dict = {"folder": folder_url(pid)}
        files = list_year_files(pid, year)
        entry["listing"] = files
        if not files:
            report["issues"].append(f"{pid}: no file for {year} in {entry['folder']}")
            report["products"][pid] = entry
            continue
        name = files[-1]
        url = entry["folder"] + name
        hd = head(url)
        meta = inspect_remote(url, pid)
        entry.update(file=name, url=url, head=hd, netcdf=meta)
        if cfg is not None:
            entry["provider_licence"] = provider_licence(cfg, pid)
        # Provenance checks against the audited configuration.
        if hd["accept_ranges"] != "bytes":
            report["issues"].append(f"{pid}: no Accept-Ranges")
        if abs(meta["cell_deg"] - prod.resolution_deg) > 1e-6:
            report["issues"].append(f"{pid}: grid {meta['cell_deg']} != expected {prod.resolution_deg}")
        exp = expected_dekads(year, meta["dates"][-1])
        if meta["dates"] != exp:
            report["issues"].append(f"{pid}: dekad sequence differs from 1/11/21 pattern")
        if meta["etag_at_inspect"] != hd["etag"]:
            report["issues"].append(f"{pid}: ETag changed between HEAD and inspect")
        # Estimated transfer: one stored chunk per dekad covers the Honduras window (docs/10 §3).
        entry["estimated_transfer_mb"] = round(
            (4.2 if pid == "spc03" else 4.0) * len(meta["dates"]), 0)
        report["products"][pid] = entry
    return report
