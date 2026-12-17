"""Seasonal outlook reading and summaries. Code verification with hand-built NetCDF-3 files."""
import struct

import numpy as np
import pytest
import shapely

from gci_engine import outlook
from gci_engine.boundaries import Region
from gci_engine.netcdf3 import open_nc3
from gci_engine.zonal import Grid


def _name(s: str) -> bytes:
    b = s.encode()
    return struct.pack(">i", len(b)) + b + b"\0" * ((4 - len(b) % 4) % 4)


def write_nc3(dims: dict, variables: dict) -> bytes:
    """Minimal CDF-1 writer: float32 variables, non-record, no attributes except a units string."""
    dnames = list(dims)
    head = b"CDF\x01" + struct.pack(">i", 0)
    head += struct.pack(">ii", 10, len(dims)) + b"".join(_name(d) + struct.pack(">i", n) for d, n in dims.items())
    head += struct.pack(">ii", 0, 0)  # no global attributes
    entries = []
    for name, (vd, arr) in variables.items():
        entries.append((name, vd, np.asarray(arr, dtype=">f4")))

    def var_header(begin_offsets):
        h = struct.pack(">ii", 11, len(entries))
        for (name, vd, arr), b in zip(entries, begin_offsets):
            h += _name(name) + struct.pack(">i", len(vd)) + b"".join(struct.pack(">i", dnames.index(d)) for d in vd)
            h += struct.pack(">ii", 0, 0) + struct.pack(">i", 5) + struct.pack(">i", arr.nbytes) + struct.pack(">i", b)
        return h

    size0 = len(head) + len(var_header([0] * len(entries)))
    offs, pos = [], size0
    for _, _, arr in entries:
        offs.append(pos)
        pos += arr.nbytes
    return head + var_header(offs) + b"".join(arr.tobytes() for _, _, arr in entries)


def test_netcdf3_reader_roundtrip():
    lat = np.array([14.0, 13.0], dtype="f4")
    data = np.arange(6, dtype="f4").reshape(1, 2, 3)
    buf = write_nc3({"t": 1, "lat": 2, "lon": 3}, {"lat": (["lat"], lat), "v": (["t", "lat", "lon"], data)})
    nc = open_nc3(buf)
    assert nc.dims == {"t": 1, "lat": 2, "lon": 3}
    assert np.array_equal(nc.read("lat"), lat)
    assert np.array_equal(nc.read("v"), data)


def _nmme_file(target_first_months: list[int], below: float, normal: float, above: float) -> bytes:
    lat = np.arange(90, -91, -1, dtype="f4")
    lon = np.arange(0, 360, 1, dtype="f4")
    T = len(target_first_months)
    shape = (T, lat.size, lon.size)
    return write_nc3(
        {"lon": 360, "lat": 181, "target": T},
        {"lon": (["lon"], lon), "lat": (["lat"], lat), "target": (["target"], np.array(target_first_months, "f4")),
         "prob_above": (["target", "lat", "lon"], np.full(shape, above)),
         "prob_norm": (["target", "lat", "lon"], np.full(shape, normal)),
         "prob_below": (["target", "lat", "lon"], np.full(shape, below))})


def test_nmme_target_is_selected_by_first_month_and_fractions_become_percent(tmp_path):
    jfm = outlook.months_since_1960(2027, 1)
    p = tmp_path / "prate.202612.prob.seas.nc"
    p.write_bytes(_nmme_file([jfm - 1, jfm, jfm + 1], 0.5, 0.3, 0.2))
    f = outlook.read_nmme(p, 2027, 1)
    assert np.allclose(f.probs["below"], 50.0) and np.allclose(f.probs["above"], 20.0)
    with pytest.raises(ValueError):
        outlook.read_nmme(p, 2027, 9)


def test_nmme_rejects_probabilities_that_do_not_sum_to_one(tmp_path):
    p = tmp_path / "bad.nc"
    p.write_bytes(_nmme_file([outlook.months_since_1960(2027, 1)], 0.5, 0.5, 0.5))
    with pytest.raises(ValueError):
        outlook.read_nmme(p, 2027, 1)


def test_dominant_category_needs_40_percent():
    assert outlook.dominant(45, 30, 25) == ("below", 45)
    assert outlook.dominant(36, 33, 31) == (None, 36)  # no clear tilt
    assert outlook.dominant(float("nan"), 30, 30) == (None, None)


def test_region_summary_is_area_weighted_and_skips_masked_cells():
    g = Grid(lat=[14.0, 13.0], lon=[-88.0, -87.0])
    probs = {"below": np.array([60.0, 40.0, np.nan, 20.0]),
             "normal": np.array([30.0, 30.0, np.nan, 30.0]),
             "above": np.array([10.0, 30.0, np.nan, 50.0])}
    country = Region("HN", "Test", "country", shapely.box(-88.5, 12.5, -86.5, 14.5))
    small = Region("HN-XX", "Small", "department", shapely.box(-88.4, 13.6, -88.2, 13.8))  # inside cell (14,-88)
    cells, regs = outlook.summarize(outlook.Field(g, probs), [country, small])
    assert len(cells) == 4 and cells[2]["below"] is None
    assert regs["HN-XX"]["below"] == 60.0 and regs["HN-XX"]["coarse"] is True
    assert regs["HN"]["covered_fraction"] < 1.0  # masked cell excluded, never counted as zero
    total = regs["HN"]["below"] + regs["HN"]["normal"] + regs["HN"]["above"]
    assert total == pytest.approx(100.0, abs=0.2)
