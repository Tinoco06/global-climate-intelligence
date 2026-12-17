#!/usr/bin/env python3
"""Extract a lon/lat window for selected time steps from a remote GDO NetCDF-4 file
using HTTP Range requests only (no full download).

Usage:
  python -I gci_extract.py URL VAR MINLON MINLAT MAXLON MAXLAT LAST_N OUT.npz

  LAST_N  number of most recent time steps to read (contiguous, at the end of the file)

Output: compressed .npz with arrays data[T,Y,X] (raw values, fill NOT yet masked),
lat[Y], lon[X], days[T] and a JSON string `meta` with provenance and accounting.
Also prints a short summary. Run with `python -I` and pass paths as arguments.
"""
import datetime as dt
import importlib.util
import json
import sys

import h5py
import numpy as np

# Re-use HttpRangeFile from gci_inspect.py (isolated mode does not add the script dir to sys.path)
spec = importlib.util.spec_from_file_location("gci_inspect", "/tmp/gci-scripts/gci_inspect.py")
gi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gi)


def window_indices(coord, lo, hi):
    """Indices of cells whose CENTRE lies in [lo, hi]; works for ascending or descending axes."""
    idx = np.where((coord >= lo) & (coord <= hi))[0]
    return int(idx.min()), int(idx.max()) + 1


def main(url, var, minlon, minlat, maxlon, maxlat, last_n, out):
    f = gi.HttpRangeFile(url)
    with h5py.File(f, "r") as h:
        ds = h[var]
        lat, lon, days = h["lat"][:], h["lon"][:], h["time"][:]
        i0, i1 = window_indices(lat, minlat, maxlat)
        j0, j1 = window_indices(lon, minlon, maxlon)
        T = ds.shape[0]
        t0 = T - last_n
        sl = [slice(t0, T)] + [slice(None)] * (ds.ndim - 3) + [slice(i0, i1), slice(j0, j1)]
        data = ds[tuple(sl)]
        data = data.reshape(data.shape[0], i1 - i0, j1 - j0)  # drop singleton band axis if any
        fill = ds.attrs.get("_FillValue")
        scale = float(np.ravel(ds.attrs.get("scale_factor", [1.0]))[0])
        offset = float(np.ravel(ds.attrs.get("add_offset", [0.0]))[0])
        t_units = gi.dec(h["time"].attrs["units"])
        base = dt.datetime.strptime(t_units.split("since")[1].strip(), "%Y-%m-%d %H:%M:%S")
        dates = [(base + dt.timedelta(days=int(d))).date().isoformat() for d in days[t0:]]
        meta = dict(
            url=url, variable=var, file_bytes=f.size, shape_full=list(ds.shape),
            chunks=list(ds.chunks) if ds.chunks else None, dtype=str(ds.dtype),
            fill_value=None if fill is None else float(np.ravel(fill)[0]),
            scale_factor=scale, add_offset=offset, time_units=t_units,
            time_steps_read=list(range(t0, T)), dates_read=dates,
            window_lon=[float(lon[j0]), float(lon[j1 - 1])],
            window_lat=[float(lat[i0]), float(lat[i1 - 1])],
            window_shape=list(data.shape[1:]),
            cell_size_lon=float(abs(lon[1] - lon[0])), cell_size_lat=float(abs(lat[1] - lat[0])),
            http_requests=f.requests, bytes_transferred=f.bytes,
            fraction_of_file=f.bytes / f.size,
            retrieved_utc=dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )
    np.savez_compressed(out, data=data, lat=lat[i0:i1], lon=lon[j0:j1], days=days[t0:], meta=json.dumps(meta))
    print(json.dumps({k: meta[k] for k in (
        "variable", "dates_read", "window_shape", "window_lon", "window_lat", "cell_size_lon",
        "chunks", "fill_value", "http_requests", "bytes_transferred", "file_bytes")}, indent=1))
    print(f"bytes transferred = {f.bytes:,} ({100*f.bytes/f.size:.2f}% of the {f.size/1e6:.0f} MB file)")


if __name__ == "__main__":
    a = sys.argv
    main(a[1], a[2], *map(float, a[3:7]), int(a[7]), a[8])
