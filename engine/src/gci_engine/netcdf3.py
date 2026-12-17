"""Minimal reader for NetCDF-3 files (classic CDF-1 and 64-bit offset CDF-2), numpy only.

Written to read the NOAA CPC NMME probability files without adding SciPy. Follows the NetCDF
classic format specification (header grammar: magic, numrecs, dim_list, gatt_list, var_list;
big-endian; 4-byte padding). Supports non-record and record variables.
"""
from __future__ import annotations

import struct
from dataclasses import dataclass, field

import numpy as np

NC_DIMENSION, NC_VARIABLE, NC_ATTRIBUTE = 10, 11, 12
TYPES = {1: ">i1", 2: "S1", 3: ">i2", 4: ">i4", 5: ">f4", 6: ">f8"}


@dataclass
class Variable:
    name: str
    dims: list[str]
    shape: tuple[int, ...]
    attrs: dict
    dtype: str
    begin: int
    vsize: int
    is_record: bool


@dataclass
class NC3:
    dims: dict[str, int]
    attrs: dict
    variables: dict[str, Variable] = field(default_factory=dict)
    numrecs: int = 0
    record_size: int = 0
    _buf: bytes = b""

    def read(self, name: str) -> np.ndarray:
        v = self.variables[name]
        dt = np.dtype(v.dtype)
        if not v.is_record:
            n = int(np.prod(v.shape)) if v.shape else 1
            a = np.frombuffer(self._buf, dtype=dt, count=n, offset=v.begin)
            return a.reshape(v.shape).astype(dt.newbyteorder("="))
        per = int(np.prod(v.shape[1:])) if len(v.shape) > 1 else 1
        out = np.empty((self.numrecs, per), dtype=dt.newbyteorder("="))
        for r in range(self.numrecs):
            out[r] = np.frombuffer(self._buf, dtype=dt, count=per, offset=v.begin + r * self.record_size)
        return out.reshape((self.numrecs,) + tuple(v.shape[1:]))


class _Cursor:
    def __init__(self, buf: bytes, version: int):
        self.b, self.p, self.v = buf, 4, version

    def i4(self) -> int:
        x = struct.unpack_from(">i", self.b, self.p)[0]
        self.p += 4
        return x

    def off(self) -> int:
        if self.v == 2:
            x = struct.unpack_from(">q", self.b, self.p)[0]
            self.p += 8
            return x
        return self.i4()

    def name(self) -> str:
        n = self.i4()
        s = self.b[self.p:self.p + n].decode("utf-8")
        self.p += (n + 3) // 4 * 4
        return s

    def values(self, nc_type: int, n: int):
        dt = np.dtype(TYPES[nc_type])
        size = dt.itemsize * n
        raw = self.b[self.p:self.p + size]
        self.p += (size + 3) // 4 * 4
        if nc_type == 2:
            return raw.decode("utf-8", "replace").rstrip("\x00")
        a = np.frombuffer(raw, dtype=dt).astype(dt.newbyteorder("="))
        return a.item() if n == 1 else a.tolist()

    def attrs(self) -> dict:
        tag, n = self.i4(), self.i4()
        if tag == 0 and n == 0:
            return {}
        if tag != NC_ATTRIBUTE:
            raise ValueError("bad attribute list")
        out = {}
        for _ in range(n):
            name = self.name()
            t, cnt = self.i4(), self.i4()
            out[name] = self.values(t, cnt)
        return out


def open_nc3(buf: bytes) -> NC3:
    if buf[:3] != b"CDF" or buf[3] not in (1, 2):
        raise ValueError("not a NetCDF-3 classic or 64-bit offset file")
    c = _Cursor(buf, buf[3])
    numrecs = c.i4()
    dims: dict[str, int] = {}
    dim_names: list[str] = []
    tag, n = c.i4(), c.i4()
    if tag == NC_DIMENSION:
        for _ in range(n):
            nm = c.name()
            dims[nm] = c.i4()
            dim_names.append(nm)
    gattrs = c.attrs()
    nc = NC3(dims=dims, attrs=gattrs, numrecs=numrecs, _buf=buf)
    tag, n = c.i4(), c.i4()
    record_vars = []
    if tag == NC_VARIABLE:
        for _ in range(n):
            nm = c.name()
            nd = c.i4()
            ids = [c.i4() for _ in range(nd)]
            vattrs = c.attrs()
            t = c.i4()
            vsize = c.i4()
            begin = c.off()
            vdims = [dim_names[i] for i in ids]
            is_rec = bool(vdims) and dims[vdims[0]] == 0
            shape = tuple(numrecs if (k == 0 and is_rec) else dims[d] for k, d in enumerate(vdims))
            v = Variable(nm, vdims, shape, vattrs, TYPES[t], begin, vsize, is_rec)
            nc.variables[nm] = v
            if is_rec:
                record_vars.append(v)
    nc.record_size = sum(v.vsize for v in record_vars) if len(record_vars) > 1 else (
        record_vars[0].vsize if record_vars else 0)
    if len(record_vars) == 1:
        # single record variable: no padding between records (spec)
        v = record_vars[0]
        nc.record_size = int(np.prod(v.shape[1:]) if len(v.shape) > 1 else 1) * np.dtype(v.dtype).itemsize
    return nc
