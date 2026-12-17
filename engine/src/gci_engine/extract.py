"""Partial extractions (ADR-0006, ADR-0015): read the Honduras window of every dekad of a
provider's yearly file by HTTP Range, and store the values VERBATIM (float32, unmasked) in a
NetCDF-4/HDF5 file with provenance attributes. data/original/ is append-only: files are named by
source file and ETag, and an existing file is never overwritten.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import re
from pathlib import Path

import h5py
import numpy as np

from . import config
from .rangeio import HttpRangeFile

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


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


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
    tmp.replace(path)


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


def original_path(product_id: str, filename: str, etag: str | None) -> Path:
    tag = re.sub(r"[^A-Za-z0-9-]", "", etag or "noetag")
    return config.ORIGINAL_DIR / "gdo" / product_id / f"{filename[:-3]}__etag-{tag}__hnd.h5"


def extract_remote(product_id: str, url: str, filename: str, log=print) -> Path:
    if product_id not in config.ALLOWED_PRODUCTS:
        raise ValueError(f"{product_id} is not in the allow-list (ADR-0008)")
    f = HttpRangeFile(url)
    out = original_path(product_id, filename, f.etag)
    if out.exists():
        log(f"{product_id}: {out.name} already exists (same source file and ETag); not overwritten")
        return out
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
        data = np.concatenate(parts, axis=0)
        t_units = _dec(h["time"].attrs["units"])
        base = dt.datetime.strptime(t_units.split("since")[1].strip()[:19], "%Y-%m-%d %H:%M:%S")
        dates = [(base + dt.timedelta(days=int(d))).date().isoformat() for d in tm]
        fill = ds.attrs.get("_FillValue")
        attrs = {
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
            "source_shape": list(ds.shape),
            "source_chunks": list(ds.chunks) if ds.chunks else [],
            "source_dtype": str(ds.dtype),
            "window_index_lat": [i0, i1],
            "window_index_lon": [j0, j1],
            "fill_value": float(np.ravel(fill)[0]) if fill is not None else float("nan"),
            "scale_factor": float(np.ravel(ds.attrs.get("scale_factor", [1.0]))[0]),
            "add_offset": float(np.ravel(ds.attrs.get("add_offset", [0.0]))[0]),
            "engine_version": config.ENGINE_VERSION,
        }
    write_extraction(out, data=data, lat=lat[i0:i1], lon=lon[j0:j1], time=tm, time_units=t_units,
                     dates=dates, attrs=attrs, source_attrs=src_attrs)
    digest = sha256_file(out)
    log_entry = {**{k: v for k, v in attrs.items() if k != "extraction"}, "path": str(out.relative_to(config.REPO_ROOT)),
                 "sha256": digest, "dates": dates}
    with open(config.ORIGINAL_DIR / "gdo" / "fetch_log.jsonl", "a") as fl:
        fl.write(json.dumps(log_entry, ensure_ascii=False) + "\n")
    log(f"{product_id}: wrote {out.name} sha256={digest}  ({f.bytes / 1e6:.1f} MB transferred)")
    return out
