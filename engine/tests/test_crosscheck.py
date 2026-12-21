"""`gci-engine crosscheck`: past years against the verbatim reference script, offline. SYNTHETIC data; the
script is run for real (python -I, a temporary folder), so these tests also show it still accepts the .npz layout."""
import json
import shutil

import numpy as np
import pytest

from gci_engine import cli, config, crosscheck, package, synthetic

needs_boundaries = pytest.mark.skipif(
    not all((config.BOUNDARY_DIR / s["file"]).exists() for s in config.BOUNDARY_SOURCES.values()),
    reason="Natural Earth archives not present",
)


def _catalog(years, pids=("spc03", "spa03")):
    import datetime as dt
    return {"years": list(years), "products": [
        {"id": p, "temporal": {"dates": [dt.date(y, m, d).isoformat() for y in years for m in range(1, 13)
                                         for d in (1, 11, 21)]}} for p in pids]}


def test_sample_is_deterministic_spread_and_skips_2026():
    cat = _catalog(range(1991, 2027))
    s = crosscheck.pick_sample(cat, 6)
    assert s == crosscheck.pick_sample(cat, 6) and len(s) == 6
    assert {pid for pid, _, _ in s} == {"spc03", "spa03"}
    years = [y for _, y, _ in s]
    assert years == sorted(years) and years[0] == 1991 and years[-1] == 2025 and len(set(years)) == 6
    assert all(d.startswith(f"{y}-") for _, y, d in s)
    assert all(d[8:] in ("01", "11", "21") for _, _, d in s)


def test_sample_with_few_years_repeats_them_and_n_1_works():
    s = crosscheck.pick_sample(_catalog([2025, 2026]), 4)
    assert [y for _, y, _ in s] == [2025] * 4 and len({(p, d) for p, _, d in s}) == 4
    assert len(crosscheck.pick_sample(_catalog([2024, 2025]), 1)) == 1


def test_the_reference_script_is_the_verbatim_one(tmp_path):
    assert crosscheck.script_is_verbatim() is None
    script = tmp_path / "reference" / "validation-scripts" / "gci_zonal.py"
    script.parent.mkdir(parents=True)
    script.write_text("print('not the script')\n", encoding="utf-8")
    sums = tmp_path / "reference" / "SHA256SUMS"
    sums.write_text("0" * 64 + "  ./validation-scripts/gci_zonal.py\n", encoding="utf-8")
    assert "not the verbatim script" in crosscheck.script_is_verbatim(script, sums)
    assert "does not exist" in crosscheck.script_is_verbatim(tmp_path / "missing.py", sums)


def test_the_npz_has_the_layout_of_the_script(tmp_path):
    ex = synthetic.make_history_extractions([2025], tmp_path / "o")
    e = crosscheck.read_extraction(ex[("spa03", 2025)])
    crosscheck.write_npz(tmp_path / "s.npz", e, "spa03", [e["dates"][3], e["dates"][7]])
    z = np.load(tmp_path / "s.npz", allow_pickle=False)
    assert set(z.files) == {"data", "lat", "lon", "days", "meta"} and z["data"].shape == (2, 20, 26)
    meta = json.loads(str(z["meta"]))
    assert meta["variable"] == "spa03" and meta["dates_read"] == [e["dates"][3], e["dates"][7]]
    assert meta["fill_value"] is None and meta["scale_factor"] == 1.0 and meta["add_offset"] == 0.0
    assert np.array_equal(z["data"][1], e["data"][7], equal_nan=True)  # raw values, not masked or rounded


@pytest.fixture(scope="module")
def built(tmp_path_factory):
    root = tmp_path_factory.mktemp("cc")
    ex = synthetic.make_history_extractions([2025, 2026], root / "original")
    pkg = package.build_package(ex, root / "pkg", synthetic=True, log=lambda *_: None)
    return {"ex": ex, "pkg": pkg, "root": root}


@needs_boundaries
def test_crosscheck_passes_on_a_package_built_by_the_engine(built):
    rows = crosscheck.run(built["pkg"], built["ex"], n=2, log=lambda *_: None)
    assert {(r["product"], r["region"]) for r in rows} == {(p, r) for p in ("spc03", "spa03") for r in ("HN", "HN-CH")}
    assert all(r["year"] == 2025 for r in rows)
    assert all(r["ok"] and r["diff"] <= 1e-6 for r in rows), crosscheck.table(rows)
    assert "FAIL" not in crosscheck.table(rows)


@needs_boundaries
def test_crosscheck_detects_a_changed_statistic(built, tmp_path):
    pkg = tmp_path / "pkg"
    shutil.copytree(built["pkg"], pkg)
    pid, year, date = crosscheck.pick_sample(json.loads((pkg / "catalog.json").read_text(encoding="utf-8")), 1)[0]
    f = pkg / "stats" / f"{pid}_{year}.json"
    st = json.loads(f.read_text(encoding="utf-8"))
    rec = next(r for r in st["regions"]["HN"]["records"] if r["date"] == date)
    rec["mean"] += 2e-6
    f.write_text(json.dumps(st), encoding="utf-8")
    rows = crosscheck.run(pkg, built["ex"], n=1, log=lambda *_: None)
    assert [(r["region"], r["ok"]) for r in rows] == [("HN", False), ("HN-CH", True)]
    assert "FAIL" in crosscheck.table(rows)


@needs_boundaries
def test_cli_exit_codes(built, tmp_path, monkeypatch, capsys):
    monkeypatch.setattr(crosscheck, "resolve_extractions", lambda pkg: built["ex"])
    assert cli.main(["crosscheck", str(built["pkg"]), "--n", "1"]) == 0
    out = capsys.readouterr().out
    assert "PASS" in out and "gci_zonal.py M3" in out and "HN-CH" in out
    pkg = tmp_path / "pkg"
    shutil.copytree(built["pkg"], pkg)
    pid, year, date = crosscheck.pick_sample(json.loads((pkg / "catalog.json").read_text(encoding="utf-8")), 1)[0]
    f = pkg / "stats" / f"{pid}_{year}.json"
    st = json.loads(f.read_text(encoding="utf-8"))
    next(r for r in st["regions"]["HN-CH"]["records"] if r["date"] == date)["mean"] -= 1e-3
    f.write_text(json.dumps(st), encoding="utf-8")
    assert cli.main(["crosscheck", str(pkg), "--n", "1"]) == 1
    assert "FAIL" in capsys.readouterr().out


@needs_boundaries
def test_a_package_with_only_2026_has_nothing_to_cross_check(tmp_path, monkeypatch, capsys):
    ex = synthetic.make_history_extractions([2026], tmp_path / "o")
    pkg = package.build_package(ex, tmp_path / "p", synthetic=True, log=lambda *_: None)
    monkeypatch.setattr(crosscheck, "resolve_extractions", lambda p: ex)
    assert cli.main(["crosscheck", str(pkg)]) == 2
    assert "nothing to cross-check" in capsys.readouterr().err


def test_resolve_refuses_a_synthetic_extraction_that_no_longer_matches(built, tmp_path, monkeypatch):
    monkeypatch.setattr(config, "SYNTHETIC_DIR", tmp_path)  # no synthetic/original here
    with pytest.raises(crosscheck.CrosscheckError, match="missing or differs"):
        crosscheck.resolve_extractions(built["pkg"])
