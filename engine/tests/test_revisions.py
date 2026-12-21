"""Local difference between two extractions of the same provider file (design note §2.2 D10, §3.3,
DEC-35): a new ETag does not prove that the values changed, so the values themselves are compared."""
import json

import numpy as np

from gci_engine import extract, fetchlog, revisions

LAT, LON = np.array([15.0, 14.75]), np.array([-87.0, -86.75])
FILE = "spc03_m_gdo_19910101_19911221_t.nc"


def _write(path, values, dates, *, etag, fill=float("nan"), scale=1.0, lat=LAT, lon=LON):
    extract.write_extraction(
        path, data=np.asarray(values, dtype="f4"), lat=lat, lon=lon, time=np.arange(len(dates)) * 10.0,
        time_units="days since 1991-01-01 00:00:00", dates=list(dates),
        attrs={"product_id": "spc03", "source_filename": FILE, "source_etag": etag,
               "source_last_modified": "Wed, 16 Dec 2026 14:26:41 GMT", "source_file_bytes": 1000,
               "retrieved_utc": "2026-12-17T10:00:00Z", "fill_value": fill, "scale_factor": scale,
               "add_offset": 0.0})
    return path, fetchlog.sha256_file(path)


def _record(tmp_path, old, new):
    return revisions.record(product="spc03", year=1991, source_filename=FILE, old=old, new=new, run_id="r1",
                            repo_root=tmp_path)


def test_a_rewrite_with_the_same_values_is_identical_and_is_appended_to_revisions_jsonl(tmp_path):
    v = [[[0.5, np.nan], [-1.25, 2.0]]]
    old = _write(tmp_path / "old.h5", v, ["1991-01-01"], etag='"3e8-1"')
    new = _write(tmp_path / "new.h5", v, ["1991-01-01"], etag='"3e8-2"')
    r = _record(tmp_path, old, new)
    assert (r["identical"], r["cells_compared"], r["cells_changed"], r["max_abs_diff"]) == (True, 4, 0, 0.0)
    assert (r["old"]["source_etag"], r["new"]["source_etag"]) == ('"3e8-1"', '"3e8-2"')
    assert (r["old"]["path"], r["new"]["sha256"], r["run_id"]) == ("old.h5", new[1], "r1")
    out = revisions.append(r, tmp_path / "gdo")
    assert out == tmp_path / "gdo" / "revisions.jsonl"
    revisions.append(r, tmp_path / "gdo")
    lines = out.read_text(encoding="utf-8").splitlines()
    assert len(lines) == 2 and json.loads(lines[0]) == r  # append-only


def test_changed_values_missing_cells_and_new_dekads_are_counted(tmp_path):
    old = _write(tmp_path / "old.h5", [[[0.5, np.nan], [-1.25, 2.0]]], ["1991-01-01"], etag='"a-1"')
    new = _write(tmp_path / "new.h5", [[[0.5, 0.25], [-1.5, 2.0]], [[1.0, 1.0], [1.0, 1.0]]],
                 ["1991-01-01", "1991-01-11"], etag='"a-2"')
    r = _record(tmp_path, old, new)
    assert (r["dates_compared"], r["dates_only_old"], r["dates_only_new"]) == (1, [], ["1991-01-11"])
    assert (r["cells_compared"], r["cells_changed"], r["cells_missing_changed"]) == (4, 2, 1)
    assert r["max_abs_diff"] == 0.25 and r["identical"] is False  # NaN -> 0.25 is not a difference of 0.25


def test_the_fill_value_is_missing_data_not_a_number(tmp_path):
    old = _write(tmp_path / "old.h5", [[[-9999.0, 0.5], [1.0, -9999.0]]], ["1991-01-01"], etag='"a-1"', fill=-9999.0)
    new = _write(tmp_path / "new.h5", [[[0.3, 0.5], [1.0, -9999.0]]], ["1991-01-01"], etag='"a-2"', fill=-9999.0)
    r = _record(tmp_path, old, new)
    assert (r["cells_changed"], r["cells_missing_changed"], r["max_abs_diff"]) == (1, 1, 0.0)
    assert r["identical"] is False


def test_another_grid_or_encoding_is_reported_as_not_comparable(tmp_path):
    old = _write(tmp_path / "old.h5", [[[0.5, 0.5], [0.5, 0.5]]], ["1991-01-01"], etag='"a-1"')
    moved = _write(tmp_path / "moved.h5", [[[0.5, 0.5], [0.5, 0.5]]], ["1991-01-01"], etag='"a-2"',
                   lat=np.array([15.25, 15.0]))
    r = _record(tmp_path, old, moved)
    assert (r["grid_equal"], r["cells_changed"], r["max_abs_diff"], r["identical"]) == (False, None, None, False)
    rescaled = _write(tmp_path / "rescaled.h5", [[[0.5, 0.5], [0.5, 0.5]]], ["1991-01-01"], etag='"a-3"', scale=0.01)
    r = _record(tmp_path, old, rescaled)
    assert r["encoding_changed"] == ["scale_factor"] and r["cells_changed"] == 0 and r["identical"] is False


def test_a_comparison_that_fails_is_recorded_with_its_error(tmp_path):
    old = _write(tmp_path / "old.h5", [[[0.5, 0.5], [0.5, 0.5]]], ["1991-01-01"], etag='"a-1"', fill="n/a")
    new = _write(tmp_path / "new.h5", [[[0.5, 0.5], [0.5, 0.5]]], ["1991-01-01"], etag='"a-2"')
    r = _record(tmp_path, old, new)
    assert r["identical"] is None and "n/a" in r["error"] and r["new"]["source_etag"] == '"a-2"'


def test_an_unreadable_extraction_is_recorded_with_its_error(tmp_path):
    old = _write(tmp_path / "old.h5", [[[0.5, 0.5], [0.5, 0.5]]], ["1991-01-01"], etag='"a-1"')
    bad = tmp_path / "bad.h5"
    bad.write_bytes(b"not hdf5")
    r = _record(tmp_path, old, (bad, fetchlog.sha256_file(bad)))
    assert r["identical"] is None and "bad.h5" in r["error"] and r["new"]["path"] == "bad.h5"
