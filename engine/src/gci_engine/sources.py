"""Discovery and pre-download verification of the provider's files (Copernicus GDO).

`plan()` checks, for each allowed product and year, BEFORE any data is read:
availability (listing, HEAD, Accept-Ranges, size, ETag, Last-Modified), provenance (folder and
version from config, filename pattern, NetCDF metadata read by Range: variable, grid, time axis),
and licence (the provider's product configuration and the files' own citation attributes).

`plan_years()` does the same for a range of years with one listing per product, and
`summarize_plans()` records the provider's run metadata per year and flags what must not change
between years (`heterogeneity()`).
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
from pathlib import Path

import h5py
import numpy as np

from . import config, fetchlog
from .rangeio import FileChangedError, HttpRangeFile, head, request

GDO_SITE = "https://drought.emergency.copernicus.eu"
PRODUCT_CFG_URL = GDO_SITE + "/services/productCfg?app=download"


def _get(url: str, timeout: int = 60, *, pacer=None) -> bytes:
    _, _, body = request(url, timeout=timeout, pacer=pacer)
    return body


def _utc_now() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def folder_url(product_id: str) -> str:
    return config.GDO_BASE + config.PRODUCTS[product_id].folder + "/"


def fetch_listing(product_id: str, *, pacer=None) -> str:
    return _get(folder_url(product_id), pacer=pacer).decode("utf-8", "replace")


def year_files(html: str, product_id: str, year: int) -> list[str]:
    """The product's files for one year in a folder listing, oldest end date first (last = newest)."""
    pat = re.compile(rf'href="({product_id}_m_gdo_{year}0101_{year}(\d{{4}})_t\.nc)"')
    return sorted({m.group(1) for m in pat.finditer(html)})


def list_year_files(product_id: str, year: int, *, pacer=None) -> list[str]:
    return year_files(fetch_listing(product_id, pacer=pacer), product_id, year)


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


def inspect_remote(url: str, variable: str, *, pacer=None, head_meta: dict | None = None) -> dict:
    """Metadata only (attributes, shapes, coordinates) via Range requests."""
    f = HttpRangeFile(url, pacer=pacer, head_meta=head_meta)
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


def provider_run(global_attributes: dict) -> dict:
    """The provider's version and processing record of one yearly file (design note D11)."""
    ga = global_attributes or {}
    return {"product_version": ga.get("28_PRODUCT_VERSION"), "sw_version": ga.get("29_SW_VERSION"),
            "sw_run_time": ga.get("30_SW_RUN_TIME"), "update_status": ga.get("31_UPDATE_STATUS")}


def expected_dekads(year: int, through: str) -> list[str]:
    end = dt.date.fromisoformat(through)
    out = []
    for m in range(1, 13):
        for d in (1, 11, 21):
            x = dt.date(year, m, d)
            if x <= end:
                out.append(x.isoformat())
    return out


def load_product_cfg(*, pacer=None) -> tuple[dict | None, str | None]:
    """The provider's product configuration, or the issue that prevented reading it."""
    try:
        return json.loads(_get(PRODUCT_CFG_URL, pacer=pacer)), None
    except Exception as e:  # noqa: BLE001 - recorded as a plan issue, as before
        return None, f"product configuration not retrievable: {e}"


def plan(year: int, *, listings: dict[str, str] | None = None,
         product_cfg: tuple[dict | None, str | None] | None = None, pacer=None) -> dict:
    """Check one year. `listings` (product -> folder HTML) and `product_cfg` let `plan_years` read
    them once for all years."""
    report: dict = {"year": year, "checked_utc": _utc_now(), "products": {}, "issues": []}
    cfg, cfg_issue = product_cfg if product_cfg is not None else load_product_cfg(pacer=pacer)
    if cfg_issue:
        report["issues"].append(cfg_issue)
    else:
        report["product_cfg_url"] = PRODUCT_CFG_URL
    for pid, prod in config.PRODUCTS.items():
        entry: dict = {"folder": folder_url(pid)}
        html = listings[pid] if listings is not None else fetch_listing(pid, pacer=pacer)
        files = year_files(html, pid, year)
        entry["listing"] = files
        report["products"][pid] = entry
        if not files:
            report["issues"].append(f"{pid}: no file for {year} in {entry['folder']}")
            continue
        name = files[-1]
        url = entry["folder"] + name
        hd = head(url, pacer=pacer)
        entry.update(file=name, url=url, head=hd)
        if hd["accept_ranges"] != "bytes":
            report["issues"].append(f"{pid}: no Accept-Ranges")
            continue
        if not hd.get("etag"):  # no If-Range and no way to tell that the provider rewrote the file
            report["issues"].append(f"{pid}: the server sent no ETag, so changes to the file cannot be detected")
            continue
        try:
            meta = inspect_remote(url, pid, pacer=pacer, head_meta=hd)
        except FileChangedError as e:
            report["issues"].append(f"{pid}: ETag changed between HEAD and inspect ({e})")
            continue
        entry.update(netcdf=meta, provider_run=provider_run(meta["global_attributes"]))
        if cfg is not None:
            entry["provider_licence"] = provider_licence(cfg, pid)
        # Provenance checks against the audited configuration.
        if abs(meta["cell_deg"] - prod.resolution_deg) > 1e-6:
            report["issues"].append(f"{pid}: grid {meta['cell_deg']} != expected {prod.resolution_deg}")
        exp = expected_dekads(year, meta["dates"][-1])
        if meta["dates"] != exp:
            report["issues"].append(f"{pid}: dekad sequence differs from 1/11/21 pattern")
        if meta["etag_at_inspect"] != hd["etag"]:
            report["issues"].append(f"{pid}: ETag changed between HEAD and inspect")
        # Estimated transfer: one stored chunk per dekad covers the Honduras window (docs/10 §3).
        # Measured with 1 MiB blocks, so an upper bound with smaller blocks.
        entry["estimated_transfer_mb"] = round(
            (4.2 if pid == "spc03" else 4.0) * len(meta["dates"]), 0)
    return report


def plan_years(years, *, pacer=None, log=print) -> tuple[dict[int, dict], dict]:
    """One plan per year, reading the product configuration once and each folder listing once."""
    product_cfg = load_product_cfg(pacer=pacer)
    listings = {pid: fetch_listing(pid, pacer=pacer) for pid in config.PRODUCTS}
    plans: dict[int, dict] = {}
    for y in sorted(set(years)):
        log(f"plan {y}: {', '.join(config.PRODUCTS)}")
        plans[y] = plan(y, listings=listings, product_cfg=product_cfg, pacer=pacer)
    return plans, summarize_plans(plans)


def _sha12(text) -> str | None:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:12] if isinstance(text, str) else None


# What must be identical across years for one product (design note §3.1). The provider's software
# version and run time are recorded per year but not flagged: they are known to vary (D11).
_HOMOGENEOUS = (
    ("product version", lambda ga, nc: ga.get("28_PRODUCT_VERSION")),
    ("licence", lambda ga, nc: ga.get("09_LICENSE")),
    ("citation", lambda ga, nc: ga.get("10_CITATION_STATEMENT")),
    ("grid", lambda ga, nc: {"cell_deg": nc.get("cell_deg"), "lat": nc.get("lat"), "lon": nc.get("lon")}),
    ("chunks", lambda ga, nc: nc.get("chunks")),
)


def _span(years: list[int]) -> str:
    """[1991, 1992, 1993, 1995] -> '1991-1993, 1995'."""
    runs: list[list[int]] = []
    for y in years:
        if runs and y == runs[-1][1] + 1:
            runs[-1][1] = y
        else:
            runs.append([y, y])
    return ", ".join(f"{a}-{b}" if b > a else str(a) for a, b in runs)


def heterogeneity(plans: dict[int, dict]) -> list[str]:
    """One issue per product and property that differs between the planned years."""
    issues = []
    for pid in config.PRODUCTS:
        for label, get in _HOMOGENEOUS:
            groups: dict[str, list[int]] = {}
            for y in sorted(plans):
                nc = ((plans[y].get("products") or {}).get(pid) or {}).get("netcdf")
                if not nc:
                    continue
                value = get(nc.get("global_attributes") or {}, nc)
                groups.setdefault(json.dumps(value, sort_keys=True, ensure_ascii=False), []).append(y)
            if len(groups) > 1:
                shown = []
                for key, ys in groups.items():
                    value = json.loads(key)
                    text = f"sha256:{_sha12(value)}" if label == "citation" and isinstance(value, str) else key
                    shown.append(f"{text} in {_span(ys)}")
                issues.append(f"{pid}: {label} differs across years: " + "; ".join(shown))
    return issues


def summarize_plans(plans: dict[int, dict]) -> dict:
    """Per product and year: file, ETag, dekads and the provider's run record; all issues."""
    years = sorted(plans)
    out: dict = {"checked_utc": _utc_now(), "years": years, "products": {}, "issues": [], "heterogeneity": []}
    for y in years:
        out["issues"] += [f"{y}: {i}" for i in plans[y].get("issues", [])]
    for pid in config.PRODUCTS:
        rows = {}
        for y in years:
            e = (plans[y].get("products") or {}).get(pid) or {}
            nc, hd = e.get("netcdf") or {}, e.get("head") or {}
            ga, dates = nc.get("global_attributes") or {}, nc.get("dates") or []
            rows[str(y)] = {
                "file": e.get("file"), "etag": hd.get("etag"), "content_length": hd.get("content_length"),
                "last_modified": hd.get("last_modified"), "dekads": len(dates),
                "first_date": dates[0] if dates else None, "last_date": dates[-1] if dates else None,
                **provider_run(ga), "licence": ga.get("09_LICENSE"),
                "citation_sha256_12": _sha12(ga.get("10_CITATION_STATEMENT")),
                "cell_deg": nc.get("cell_deg"), "chunks": nc.get("chunks"),
                "estimated_transfer_mb": e.get("estimated_transfer_mb"),
            }
        out["products"][pid] = {"years": rows}
    out["heterogeneity"] = heterogeneity(plans)
    out["issues"] += out["heterogeneity"]
    return out


def plan_path(year: int, gdo_dir=None) -> Path:
    return fetchlog.gdo_path(gdo_dir) / f"plan-{year}.json"


def write_plan(report: dict, gdo_dir=None) -> Path:
    p = plan_path(report["year"], gdo_dir)
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_name(p.name + ".part")  # a crash mid-write must never leave a truncated plan-YYYY.json
    with open(tmp, "w", encoding="utf-8") as f:
        f.write(json.dumps(report, indent=1, ensure_ascii=False))
        f.flush()
        os.fsync(f.fileno())
    tmp.replace(p)
    return p


def write_summary(summary: dict, gdo_dir=None) -> Path:
    stamp = dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    p = fetchlog.gdo_path(gdo_dir) / f"plan-summary-{stamp}.json"
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(summary, indent=1, ensure_ascii=False), encoding="utf-8")
    return p
