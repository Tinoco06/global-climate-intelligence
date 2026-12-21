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


# --- several seasons per issue (schema 2.1, ADR-0017 amendment) ----------------------------------------------
import hashlib  # noqa: E402
import json  # noqa: E402

ISSUE = (2026, 12)


def test_season_labels_and_leads_cross_the_year_boundary():
    assert outlook.season_label(2027, 1) == "enero–marzo de 2027"
    assert outlook.season_label(2027, 11) == "noviembre de 2027–enero de 2028"
    assert outlook.add_months(2026, 12, 1) == (2027, 1)
    assert outlook.lead_months(ISSUE, (2027, 6)) == 6


def _nmme_issue_file(targets: list[tuple[int, int]], issue=ISSUE, below=0.5, normal=0.3, above=0.2) -> bytes:
    lat = np.arange(90, -91, -1, dtype="f4")
    lon = np.arange(0, 360, 1, dtype="f4")
    T = len(targets)
    shape = (T, lat.size, lon.size)
    return write_nc3(
        {"lon": 360, "lat": 181, "target": T, "initial_time": 1},
        {"lon": (["lon"], lon), "lat": (["lat"], lat),
         "initial_time": (["initial_time"], np.array([outlook.months_since_1960(*issue)], "f4")),
         "target": (["target"], np.array([outlook.months_since_1960(*t) for t in targets], "f4")),
         "prob_above": (["target", "lat", "lon"], np.full(shape, above)),
         "prob_norm": (["target", "lat", "lon"], np.full(shape, normal)),
         "prob_below": (["target", "lat", "lon"], np.full(shape, below))})


def test_stored_targets_skip_the_season_already_under_way_and_check_the_issue(tmp_path):
    p = tmp_path / "prate.202612.prob.seas.nc"
    p.write_bytes(_nmme_issue_file([(2026, 12), (2027, 1), (2027, 2)]))
    assert outlook.stored_targets("nmme", p, ISSUE) == [(2027, 1), (2027, 2)]  # lead 0 (DJF) is left out
    with pytest.raises(ValueError, match="initial_time"):
        outlook.stored_targets("nmme", p, (2026, 11))


def test_iri_leads_count_from_the_issue_month(tmp_path):
    p = tmp_path / "iri.nc"
    f = outlook.months_since_1960(*ISSUE) + 0.5
    p.write_bytes(write_nc3({"F": 1, "L": 4}, {"F": (["F"], np.array([f], "f4")),
                                                "L": (["L"], np.array([1, 2, 3, 4], "f4"))}))
    assert outlook.stored_targets("iri", p, ISSUE) == [(2027, 1), (2027, 2), (2027, 3), (2027, 4)]
    with pytest.raises(ValueError, match="issue"):
        outlook.stored_targets("iri", p, (2027, 1))


def _store(root, source, filename, body: bytes):
    d = root / source
    d.mkdir(parents=True, exist_ok=True)
    (d / filename).write_bytes(body)
    meta = {"sha256": hashlib.sha256(body).hexdigest(), "last_modified": "Mon, 07 Dec 2026 12:00:00 GMT",
            "retrieved_utc": "2026-12-16T00:00:00Z"}
    (d / (filename + ".json")).write_text(json.dumps(meta), encoding="utf-8")


def test_build_makes_one_file_per_season_and_lists_only_the_sources_that_forecast_it(tmp_path, monkeypatch):
    monkeypatch.setattr(outlook, "OUTLOOK_DIR", tmp_path)
    _store(tmp_path, "nmme", "prate.202612.prob.seas.nc",
           _nmme_issue_file([(2026, 12), (2027, 1), (2027, 4), (2027, 5), (2027, 6)]))
    hn = Region("HN", "Honduras", "country", shapely.box(-88.5, 13.5, -86.5, 15.5))
    ol = outlook.build([hn], ISSUE, log=lambda m: None)
    sec = ol["section"]
    assert [s["target"] for s in sec["seasons"]] == ["2027-01", "2027-04", "2027-05", "2027-06"]
    assert sec["default_target"] == "2027-01" and sec["issue"] == "2026-12"
    assert all(s["sources"] == ["nmme"] for s in sec["seasons"])
    assert [s.get("predictability_note", False) for s in sec["seasons"]] == [False, True, True, False]
    assert sec["seasons"][3]["valid"] == {"from": "2027-06", "to": "2027-08", "label": "junio–agosto de 2027"}
    assert {r["file"] for r in sec["sources"]} == {f"outlook/nmme_precip_{t}.json"
                                                   for t in ("2027-01", "2027-04", "2027-05", "2027-06")}
    f = ol["files"]["outlook/nmme_precip_2027-05.json"]
    assert f["target"] == "2027-05" and f["lead_months"] == 5 and f["regions"]["HN"]["below"] == 50.0
    assert "outlook/cells_nmme.geojson" in ol["files"]
    assert "iri" not in sec["source_meta"]["nmme"]["lead_note"].lower()
    assert "junio–agosto de 2027" in sec["source_meta"]["nmme"]["lead_note"]


def test_build_refuses_a_stored_file_that_changed(tmp_path, monkeypatch):
    monkeypatch.setattr(outlook, "OUTLOOK_DIR", tmp_path)
    _store(tmp_path, "nmme", "prate.202612.prob.seas.nc", _nmme_issue_file([(2027, 1)]))
    (tmp_path / "nmme" / "prate.202612.prob.seas.nc").write_bytes(_nmme_issue_file([(2027, 2)]))
    hn = Region("HN", "Honduras", "country", shapely.box(-88.5, 13.5, -86.5, 15.5))
    with pytest.raises(RuntimeError, match="SHA-256"):
        outlook.build([hn], ISSUE, log=lambda m: None)
