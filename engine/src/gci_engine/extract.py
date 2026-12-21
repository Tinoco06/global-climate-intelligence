"""Partial extractions (ADR-0006, ADR-0015): read the Honduras window of every dekad of a
provider's yearly file by HTTP Range, and store the values VERBATIM (float32, unmasked) in a
NetCDF-4/HDF5 file with provenance attributes. data/original/ is append-only: files are named by
source file and ETag, and an existing file is never overwritten.
"""
from __future__ import annotations

import datetime as dt
import json
import os
import re
import time
from dataclasses import dataclass
from pathlib import Path

import h5py
import numpy as np

from . import config, fetchlog
from .fetchlog import sha256_file  # noqa: F401  (re-exported: package.py imports it from here)
from .rangeio import HttpRangeFile

REPLACE_ATTEMPTS = 5  # Windows: OneDrive or an antivirus may hold the new file for a moment
REPLACE_BACKOFF_S = 0.2

PARTIAL_STATEMENT = (
    "PARTIAL EXTRACTION: lon/lat window over Honduras of the provider's yearly file; "
    "values copied verbatim (no masking, rescaling or resampling). Not the complete file."
)


def _window(coord: np.ndarray, lo: float, hi: float) -> tuple[int, int]:
    idx = np.where((coord >= lo) & (coord <= hi))[0]
    return int(idx.min()), int(idx.max()) + 1


def _dec(v):
    if isinstance(v, bytes):
        return v.decode("utf-8", "replace")
    if isinstance(v, np.ndarray) and v.dtype.kind in "SO":
        return [_dec(x) for x in v.tolist()]
    if isinstance(v, np.ndarray):
        return v.tolist()
    if isinstance(v, np.generic):
        return v.item()
    return v


@dataclass(frozen=True)
class Extraction:
    """What one partial extraction wrote and cost."""
    path: Path
    sha256: str
    bytes: int  # bytes transferred from the provider (metadata included)
    requests: int  # HTTP Range requests
    etag: str | None


def write_extraction(path: Path, *, data: np.ndarray, lat: np.ndarray, lon: np.ndarray,
                     time: np.ndarray, time_units: str, dates: list[str], attrs: dict,
                     source_attrs: dict | None = None) -> None:
    """CF-style NetCDF-4/HDF5 file. Lossless compression keeps values bit-identical."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".part")
    with h5py.File(tmp, "w", track_order=True) as h:
        t = h.create_dataset("time", data=time, track_times=False)
        t.attrs["units"] = time_units
        t.attrs["standard_name"] = "time"
        y = h.create_dataset("lat", data=lat, track_times=False)
        y.attrs["units"] = "degrees_north"
        y.attrs["standard_name"] = "latitude"
        x = h.create_dataset("lon", data=lon, track_times=False)
        x.attrs["units"] = "degrees_east"
        x.attrs["standard_name"] = "longitude"
        for d in (t, y, x):
            d.make_scale(d.name.strip("/"))
        v = h.create_dataset("data", data=data, compression="gzip", compression_opts=4, shuffle=True,
                             track_times=False)
        for i, d in enumerate((t, y, x)):
            v.dims[i].attach_scale(d)
        for k, val in attrs.items():
            h.attrs[k] = val if isinstance(val, (int, float, str)) else json.dumps(val, ensure_ascii=False)
        h.attrs["dates"] = json.dumps(dates)
        if source_attrs:
            h.attrs["source_global_attributes"] = json.dumps(source_attrs, ensure_ascii=False)
    with open(tmp, "rb+") as fh:  # on disk before it takes the final name
        os.fsync(fh.fileno())
    _replace_with_retry(tmp, path)


def _replace_with_retry(tmp: Path, path: Path) -> None:
    for attempt in range(1, REPLACE_ATTEMPTS + 1):
        try:
            tmp.replace(path)
            return
        except PermissionError:
            if attempt == REPLACE_ATTEMPTS:
                raise
            time.sleep(REPLACE_BACKOFF_S * attempt)


def read_extraction(path: Path) -> dict:
    with h5py.File(path, "r") as h:
        attrs = {k: _dec(v) for k, v in h.attrs.items()}
        out = {
            "data": h["data"][:],
            "lat": h["lat"][:],
            "lon": h["lon"][:],
            "dates": json.loads(attrs.pop("dates")),
            "attrs": attrs,
        }
    src = attrs.get("source_global_attributes")
    out["source_attrs"] = json.loads(src) if src else {}
    return out


def original_path(product_id: str, filename: str, etag: str | None, gdo_dir=None) -> Path:
    tag = re.sub(r"[^A-Za-z0-9-]", "", etag or "noetag")
    return fetchlog.gdo_path(gdo_dir) / product_id / f"{filename[:-3]}__etag-{tag}__hnd.h5"


def _read_window(f: HttpRangeFile, product_id: str, log) -> dict:
    """The Honduras window of every dekad, read verbatim, with what describes the source dataset."""
    w = config.HND_WINDOW
    with h5py.File(f, "r") as h:
        src_attrs = {k: _dec(v) for k, v in h.attrs.items()}
        ds = h[product_id]
        lat, lon, tm = h["lat"][:], h["lon"][:], h["time"][:]
        i0, i1 = _window(lat, w["minlat"], w["maxlat"])
        j0, j1 = _window(lon, w["minlon"], w["maxlon"])
        T = ds.shape[0]
        parts = []
        for t in range(T):  # one dekad at a time, to report progress and bound memory
            sl = (slice(t, t + 1),) + (slice(None),) * (ds.ndim - 3) + (slice(i0, i1), slice(j0, j1))
            parts.append(np.asarray(ds[sl]).reshape(1, i1 - i0, j1 - j0))
            log(f"{product_id}: dekad {t + 1}/{T}  transferred {f.bytes / 1e6:.1f} MB in {f.requests} requests")
        t_units = _dec(h["time"].attrs["units"])
        base = dt.datetime.strptime(t_units.split("since")[1].strip()[:19], "%Y-%m-%d %H:%M:%S")
        fill = ds.attrs.get("_FillValue")
        return {
            "data": np.concatenate(parts, axis=0), "lat": lat[i0:i1], "lon": lon[j0:j1], "time": tm,
            "time_units": t_units, "src_attrs": src_attrs,
            "dates": [(base + dt.timedelta(days=int(d))).date().isoformat() for d in tm],
            "source": {
                "source_shape": list(ds.shape),
                "source_chunks": list(ds.chunks) if ds.chunks else [],
                "source_dtype": str(ds.dtype),
                "window_index_lat": [i0, i1],
                "window_index_lon": [j0, j1],
                "fill_value": float(np.ravel(fill)[0]) if fill is not None else float("nan"),
                "scale_factor": float(np.ravel(ds.attrs.get("scale_factor", [1.0]))[0]),
                "add_offset": float(np.ravel(ds.attrs.get("add_offset", [0.0]))[0]),
            },
        }


def extract_remote(product_id: str, url: str, filename: str, log=print, *, expected_etag: str | None = None,
                   head_meta: dict | None = None, pacer=None, block: int | None = None, on_retry=None,
                   gdo_dir=None, repo_root=None) -> Extraction:
    """Extract the Honduras window of every dekad. `expected_etag` (from the plan) refuses a file
    that changed since it was checked; an existing extraction is never overwritten (append-only).
    If anything fails after the download started, the exception carries `transferred`
    ({"bytes", "requests"}) for the budget."""
    if product_id not in config.ALLOWED_PRODUCTS:
        raise ValueError(f"{product_id} is not in the allow-list (ADR-0008)")
    f = HttpRangeFile(url, block=block, pacer=pacer, expected_etag=expected_etag, head_meta=head_meta,
                      on_retry=on_retry)
    out = original_path(product_id, filename, f.etag, gdo_dir)
    if out.exists():
        raise FileExistsError(f"{out} already exists (same source file and ETag); data/original is append-only")
    root = Path(repo_root) if repo_root is not None else config.REPO_ROOT
    try:  # decided before writing, so that a written file is always logged
        logged_path = out.relative_to(root).as_posix()
    except ValueError:
        logged_path = str(out)  # outside the repository: absolute (fetchlog.resolve() accepts both)
    try:  # whatever fails from here on, the bytes already downloaded count toward the budget
        win = _read_window(f, product_id, log)
        attrs = _attrs(product_id, url, filename, f, win)
        write_extraction(out, data=win["data"], lat=win["lat"], lon=win["lon"], time=win["time"],
                         time_units=win["time_units"], dates=win["dates"], attrs=attrs,
                         source_attrs=win["src_attrs"])
        digest = sha256_file(out)
        fetchlog.append({**{k: v for k, v in attrs.items() if k != "extraction"},
                         "path": logged_path, "sha256": digest, "dates": win["dates"]}, gdo_dir)
    except Exception as e:
        e.transferred = {"bytes": f.bytes, "requests": f.requests}
        raise
    log(f"{product_id}: wrote {out.name} sha256={digest}  ({f.bytes / 1e6:.1f} MB transferred)")
    return Extraction(path=out, sha256=digest, bytes=f.bytes, requests=f.requests, etag=f.etag)


def _attrs(product_id: str, url: str, filename: str, f: HttpRangeFile, win: dict) -> dict:
    return {
        "product_id": product_id,
        "extraction": PARTIAL_STATEMENT,
        "synthetic": 0,
        "source_url": url,
        "source_filename": filename,
        "source_etag": f.etag or "",
        "source_last_modified": f.last_modified or "",
        "source_file_bytes": f.size,
        "retrieved_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "bytes_transferred": f.bytes,
        "http_requests": f.requests,
        **win["source"],
        "engine_version": config.ENGINE_VERSION,
    }
