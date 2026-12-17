#!/usr/bin/env python3
"""Inspect a remote NetCDF-4/HDF5 file using HTTP Range requests only.

Usage: python -I gci_inspect.py URL

Prints file size, global attributes, dimensions, variables (shape, dtype, chunks,
compression, attributes) and the first/last values of 1-D coordinate variables.
Reports how many bytes / requests were actually transferred.
No data variable is read in full: only metadata and coordinate arrays.
"""
import io
import sys
import urllib.request

import h5py
import numpy as np

UA = "GCI-validation/0.1 (documentation research; read-only)"


class HttpRangeFile(io.RawIOBase):
    """Read-only, seekable file object backed by HTTP Range requests with a block cache."""

    def __init__(self, url, block=1 << 20):
        self.url, self.block, self.pos = url, block, 0
        self.cache, self.requests, self.bytes = {}, 0, 0
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            self.size = int(r.headers["Content-Length"])
            if r.headers.get("Accept-Ranges") != "bytes":
                raise RuntimeError("server does not advertise Accept-Ranges: bytes")

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = {0: off, 1: self.pos + off, 2: self.size + off}[whence]
        return self.pos

    def _fetch_run(self, first, last):
        start, end = first * self.block, min((last + 1) * self.block, self.size) - 1
        req = urllib.request.Request(
            self.url, headers={"User-Agent": UA, "Range": f"bytes={start}-{end}"}
        )
        with urllib.request.urlopen(req, timeout=120) as r:
            if r.status != 206:
                raise RuntimeError(f"expected HTTP 206, got {r.status}")
            data = r.read()
        self.requests += 1
        self.bytes += len(data)
        for i in range(first, last + 1):
            self.cache[i] = data[(i - first) * self.block : (i - first + 1) * self.block]

    def readinto(self, buf):
        n = min(len(buf), max(0, self.size - self.pos))
        if n == 0:
            return 0
        b0, b1 = self.pos // self.block, (self.pos + n - 1) // self.block
        i = b0
        while i <= b1:  # fetch each contiguous run of missing blocks with ONE request
            if i in self.cache:
                i += 1
                continue
            j = i
            while j + 1 <= b1 and (j + 1) not in self.cache:
                j += 1
            self._fetch_run(i, j)
            i = j + 1
        out = b"".join(self.cache[k] for k in range(b0, b1 + 1))
        off = self.pos - b0 * self.block
        buf[:n] = out[off : off + n]
        self.pos += n
        return n


def dec(v):
    if isinstance(v, bytes):
        return v.decode("utf-8", "replace")
    if isinstance(v, np.ndarray) and v.dtype.kind in "SO":
        return [dec(x) for x in v.tolist()]
    if isinstance(v, np.ndarray):
        return v.tolist() if v.size <= 8 else f"<array {v.shape} {v.dtype}>"
    return v


def main(url):
    f = HttpRangeFile(url)
    print(f"URL: {url}\nfile size: {f.size:,} bytes ({f.size/1e6:.1f} MB)")
    with h5py.File(f, "r") as h:
        print("\n-- global attributes --")
        for k, v in h.attrs.items():
            print(f"  {k}: {str(dec(v))[:200]}")
        print("\n-- variables --")
        for name, ds in h.items():
            if not isinstance(ds, h5py.Dataset):
                print(f"  [group] {name}")
                continue
            print(f"  {name}: shape={ds.shape} dtype={ds.dtype} chunks={ds.chunks} "
                  f"compression={ds.compression}({ds.compression_opts}) shuffle={ds.shuffle}")
            for k, v in ds.attrs.items():
                if k in ("DIMENSION_LIST", "REFERENCE_LIST"):
                    continue
                print(f"      @{k} = {str(dec(v))[:160]}")
            if ds.ndim == 1 and ds.size > 1 and ds.dtype.kind in "fiu":
                a = ds[:]
                print(f"      first={a[0]!r} second={a[1]!r} last={a[-1]!r} n={a.size}")
    print(f"\nHTTP requests: {f.requests}; bytes transferred: {f.bytes:,} "
          f"({100*f.bytes/f.size:.3f}% of file)")


if __name__ == "__main__":
    main(sys.argv[1])
