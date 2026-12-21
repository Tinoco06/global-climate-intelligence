"""Schema 2.0.0, the multi-year package (ADR-0015 amendment): continuity across years, one stats and one values
file per product and year, coverage statuses and gaps, id and determinism, generated limitations, refusals.
SYNTHETIC extractions only (2024-2026, the last year partial); nothing here is real data."""
import json
import re
import shutil

import numpy as np
import pytest

from gci_engine import boundaries, config, coverage, outlook, package, synthetic, validate
from gci_engine.extract import read_extraction, write_extraction
from gci_engine.zonal import Grid, inside_fraction

needs_boundaries = pytest.mark.skipif(
    not all((config.BOUNDARY_DIR / s["file"]).exists() for s in config.BOUNDARY_SOURCES.values()),
    reason="Natural Earth archives not present (run `gci-engine synthetic`)",
)
QUIET = dict(log=lambda *_: None)
YEARS = [2024, 2025, 2026]


def _load(pkg, rel):
    return json.loads((pkg / rel).read_text(encoding="utf-8"))


def _by_id(items, key="id"):
    return {i[key]: i for i in items}


# --- coverage: pure functions ---------------------------------------------------------------------------

def test_analyse_year_statuses():
    full = coverage.dekads_of(2025)
    assert len(full) == 36 and full[:4] == ["2025-01-01", "2025-01-11", "2025-01-21", "2025-02-01"]
    assert coverage.analyse_year(full, 2025, is_last=False)["status"] == "complete"
    assert coverage.analyse_year(full, 2025, is_last=True)["status"] == "complete"
    ytd = coverage.analyse_year(coverage.dekads_of(2026)[:30], 2026, is_last=True)
    assert (ytd["status"], ytd["available"], ytd["expected"], ytd["missing_dates"]) == ("year_to_date", 30, 30, [])
    # a short year that is not the last one is incomplete: its missing end is listed, not assumed
    short = coverage.analyse_year(full[:30], 2025, is_last=False)
    assert short["status"] == "incomplete" and short["expected"] == 36 and short["missing_dates"] == full[30:]
    # a hole inside the year
    holey = [d for d in full if d not in ("2025-03-11", "2025-03-21")]
    info = coverage.analyse_year(holey, 2025, is_last=False)
    assert info["status"] == "incomplete" and info["missing_dates"] == ["2025-03-11", "2025-03-21"]
    assert info["available"] == 34 and info["expected"] == 36
    # the last year with a hole is incomplete too, and a missing 1 January counts as a hole
    last = [d for d in coverage.dekads_of(2026)[:20] if d != "2026-04-01"]
    assert coverage.analyse_year(last, 2026, is_last=True)["missing_dates"] == ["2026-04-01"]
    assert coverage.analyse_year(coverage.dekads_of(2026)[1:5], 2026, is_last=True)["missing_dates"] == ["2026-01-01"]


@pytest.mark.parametrize("dates", [[], ["2025-01-05"], ["2025-01-11", "2025-01-01"], ["2025-01-01", "2025-01-01"],
                                   ["2024-12-21"], ["2025-02-30"]])
def test_analyse_year_rejects_what_is_not_a_dekad_of_the_year(dates):
    with pytest.raises(ValueError):
        coverage.analyse_year(dates, 2025, is_last=False)


def test_year_ranges():
    assert coverage.year_ranges([1991, 1992, 1993, 2026]) == "1991–1993, 2026"
    assert coverage.year_ranges([2026]) == "2026"
    assert coverage.year_ranges(list(range(1991, 2021))) == "1991–2020"


def _gen(years, versions=None, missing=()):
    first_year = years[0]
    last = f"{years[-1]}-10-21"
    span = coverage.span_dekads(first_year, last)
    present = [d for d in span if d not in missing]
    per_year = []
    for y in years:
        per_year.append({**coverage.analyse_year([d for d in present if d.startswith(f"{y}-")], y,
                                                 is_last=y == years[-1]), "dates": [d for d in present if d.startswith(f"{y}-")]})
    cov = coverage.summarise_product(per_year)
    return [{"id": "spc03", "short_name": "SPI-3 CHIRPS", "coverage": cov, "software_versions": versions or {}}]


def test_generated_limitations_are_conditional():
    texts, applies = coverage.generate(_gen([2025, 2026]), [2025, 2026])
    ids = [t["id"] for t in texts]
    assert ids == ["partial_history", "baseline_in_sample", "no_cross_year_statistics"]
    assert applies["spc03"] == ids
    one, applies_one = coverage.generate(_gen([2026]), [2026])
    assert [t["id"] for t in one] == ["partial_history", "baseline_in_sample"]
    assert "no_cross_year_statistics" not in applies_one["spc03"]
    sw, applies_sw = coverage.generate(_gen([2025, 2026], {2025: "v1", 2026: "v2"}), [2025, 2026])
    assert "software_versions_differ" in [t["id"] for t in sw] and "software_versions_differ" in applies_sw["spc03"]
    same, _ = coverage.generate(_gen([2025, 2026], {2025: "v1", 2026: "v1"}), [2025, 2026])
    assert "software_versions_differ" not in [t["id"] for t in same]


def test_baseline_text_only_names_years_in_the_package():
    t = coverage.baseline_text(list(range(2019, 2027)))
    assert "1991–2020" in t and "dentro de ese periodo: 2019–2020" in t and "fuera de él: 2021–2026" in t
    assert "1991–2018" not in t
    only_out = coverage.baseline_text([2025, 2026])
    assert "dentro" not in only_out and "fuera de él: 2025–2026" in only_out
    only_in = coverage.baseline_text([1991, 1992])
    assert "dentro de ese periodo: 1991–1992" in only_in and "fuera" not in only_in


# --- synthetic 2024-2026 package -------------------------------------------------------------------------

@pytest.fixture(scope="module")
def synth(tmp_path_factory):
    root = tmp_path_factory.mktemp("hist")
    ex = synthetic.make_history_extractions(YEARS, root / "original")
    a = package.build_package(ex, root / "a", synthetic=True, **QUIET)
    b = package.build_package(ex, root / "b", synthetic=True, **QUIET)
    return {"ex": ex, "a": a, "b": b, "root": root}


@needs_boundaries
def test_schema_years_and_no_top_level_year(synth):
    a = synth["a"]
    cat, man = _load(a, "catalog.json"), _load(a, "manifest.json")
    assert cat["schema_version"] == man["schema_version"] == config.SCHEMA_VERSION == "2.3.0"
    assert cat["years"] == man["years"] == YEARS and cat["default_year"] == man["default_year"] == 2026
    assert "year" not in cat and "year" not in man
    assert list(cat)[:5] == ["schema_version", "package_id", "synthetic", "years", "default_year"]


@needs_boundaries
def test_dates_are_continuous_across_years(synth):
    cat = _load(synth["a"], "catalog.json")
    for p in cat["products"]:
        dates = p["temporal"]["dates"]
        assert dates == sorted(set(dates))
        expected = coverage.dekads_of(2024) + coverage.dekads_of(2025) + coverage.dekads_of(2026)
        assert dates == expected[: len(dates)]
        assert len(dates) == 72 + synthetic.GRIDS[p["id"]]["n_dekads"]
    cp = cat["common_period"]
    assert cp["first"] == "2024-01-01" and cp["last"] == "2026-10-21" and len(cp["dates"]) == 72 + 30


@needs_boundaries
def test_one_stats_and_one_values_file_per_product_and_year(synth):
    a = synth["a"]
    listed = {f["path"] for f in _load(a, "manifest.json")["files"]}
    for pid in ("spc03", "spa03"):
        assert f"cells/{pid}.geojson" in listed
        for y in YEARS:
            assert f"stats/{pid}_{y}.json" in listed and f"values/{pid}_{y}.json" in listed
            st, va = _load(a, f"stats/{pid}_{y}.json"), _load(a, f"values/{pid}_{y}.json")
            assert st["year"] == va["year"] == y and st["product"] == va["product"] == pid
            assert st["dates"] == va["dates"] and all(d.startswith(f"{y}-") for d in st["dates"])
            assert [r["date"] for r in st["regions"]["HN"]["records"]] == st["dates"]
    assert not any(re.fullmatch(r"(stats|values)/[a-z0-9]+\.json", p) for p in listed)  # no un-yeared file
    assert len([p for p in listed if p.startswith("cells/")]) == 2
    assert len([p for p in listed if p.startswith(("stats/", "values/"))]) == 2 * 2 * len(YEARS)


@needs_boundaries
def test_coverage_complete_and_year_to_date(synth):
    cat = _load(synth["a"], "catalog.json")
    for p in cat["products"]:
        n_last = synthetic.GRIDS[p["id"]]["n_dekads"]
        cov = p["coverage"]
        assert list(cov) == ["status", "first", "last", "available_dekads", "expected_dekads", "missing_dates", "years"]
        assert cov["status"] == "complete" and cov["missing_dates"] == []
        assert cov["first"] == "2024-01-01"
        assert cov["available_dekads"] == cov["expected_dekads"] == 72 + n_last
        assert cov["years"] == [
            {"year": 2024, "available": 36, "expected": 36, "status": "complete"},
            {"year": 2025, "available": 36, "expected": 36, "status": "complete"},
            {"year": 2026, "available": n_last, "expected": n_last, "status": "year_to_date"}]
        assert "year" not in p and "source" not in p
        assert p["sources"] == [{"year": y, "synthetic": True} for y in YEARS]
        assert p["licence"] is None
    man = _load(synth["a"], "manifest.json")
    assert man["products"]["spc03"] == {"coverage_status": "complete", "first_date": "2024-01-01",
                                        "last_date": "2026-10-21", "available_dekads": 102, "expected_dekads": 102,
                                        "missing_dates": []}
    assert [(i["product"], i["year"]) for i in man["inputs"]] == [
        (pid, y) for pid in ("spa03", "spc03") for y in YEARS]
    assert all(set(i) == {"product", "year", "sha256", "etag"} for i in man["inputs"])


@needs_boundaries
def test_id_has_the_year_range_and_the_build_is_deterministic(synth):
    a, b = synth["a"], synth["b"]
    assert re.fullmatch(r"synthetic-hnd-2024-2026-[0-9a-f]{10}", a.name) and a.name == b.name
    fa = {f["path"]: f["sha256"] for f in _load(a, "manifest.json")["files"]}
    fb = {f["path"]: f["sha256"] for f in _load(b, "manifest.json")["files"]}
    assert fa == fb and "catalog.json" in fa
    ma, mb = _load(a, "manifest.json"), _load(b, "manifest.json")
    ma.pop("created_utc"), mb.pop("created_utc")
    assert ma == mb
    for rel in fa:  # byte-identical, not just the same hash recorded
        assert (a / rel).read_bytes() == (b / rel).read_bytes()


@needs_boundaries
def test_single_year_package_is_also_2_0_0(tmp_path):
    ex = synthetic.make_history_extractions([2026], tmp_path / "original")
    pkg = package.build_package(ex, tmp_path / "pkg", synthetic=True, **QUIET)
    assert re.fullmatch(r"synthetic-hnd-2026-[0-9a-f]{10}", pkg.name)
    cat = _load(pkg, "catalog.json")
    assert cat["schema_version"] == "2.3.0" and cat["years"] == [2026] and cat["default_year"] == 2026
    assert "no_cross_year_statistics" not in [x["id"] for x in cat["limitations"]]
    assert [y["status"] for y in cat["products"][0]["coverage"]["years"]] == ["year_to_date"]


@needs_boundaries
def test_per_cell_classes_reproduce_each_years_class_shares(synth):
    a, ex = synth["a"], synth["ex"]
    country = boundaries.load_regions()[0]
    for pid in ("spc03", "spa03"):
        e = read_extraction(ex[(pid, 2024)])
        g = Grid(e["lat"], e["lon"])
        frac = inside_fraction(g, country.geom)
        w = (frac * g.area_km2)[frac > 0]  # published cells, in published order
        for y in YEARS:
            vals = _load(a, f"values/{pid}_{y}.json")
            recs = _load(a, f"stats/{pid}_{y}.json")["regions"]["HN"]["records"]
            assert len(vals["classes"]) == len(recs)
            for t, rec in enumerate(recs):
                cls = np.array([-1 if c is None else c for c in vals["classes"][t]])
                ok = cls >= 0
                shares = [w[ok & (cls == k)].sum() / w[ok].sum() for k in range(7)]
                assert np.allclose(shares, rec["class_shares"], atol=2e-6), (pid, y, rec["date"])


FORBIDDEN_WORDS = ("rank", "record_", "records_", "difference", "diff", "anomal", "percentile", "period_mean",
                   "trend", "delta", "average", "ranking")


def _keys(obj):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield k
            yield from _keys(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _keys(v)


@needs_boundaries
def test_no_cross_year_statistic_fields_in_the_catalog(synth):
    cat = _load(synth["a"], "catalog.json")
    keys = {k.lower() for k in _keys({k: v for k, v in cat.items() if k not in ("legend",)})}
    assert not [k for k in keys if any(w in k for w in FORBIDDEN_WORDS)]
    # the years are only listed; nothing is a number that spans them (the one common_period is a list of dates)
    assert set(cat["common_period"]) == {"dates", "first", "last"}
    man = _load(synth["a"], "manifest.json")
    assert not [k for k in _keys(man) if any(w in k.lower() for w in FORBIDDEN_WORDS)]


@needs_boundaries
def test_synthetic_limitations_generated_from_the_coverage(synth):
    cat = _load(synth["a"], "catalog.json")
    lim = _by_id(cat["limitations"])
    assert cat["limitations"][0]["id"] == "synthetic"
    assert "Solo se procesó 2026" not in json.dumps(cat, ensure_ascii=False)
    text = lim["partial_history"]["text"]
    assert "SPI-3 CHIRPS: 2024-01-01 a 2026-10-21" in text and "SPI-3 ERA5: 2024-01-01 a 2026-12-01" in text
    assert "El año 2026 está incompleto" in text
    assert "dentro" not in lim["baseline_in_sample"]["text"] and "2024–2026" in lim["baseline_in_sample"]["text"]
    assert "1991–2020" in lim["baseline_in_sample"]["text"] and "no figura en los archivos" in lim["baseline_in_sample"]["text"]
    assert "software_versions_differ" not in lim  # a synthetic package has no provider software versions
    assert "no_cross_year_statistics" in lim and "lado a lado" in lim["no_cross_year_statistics"]["text"]
    for kept in ("partial_extraction", "not_official_boundaries", "no_municipal", "products_not_independent",
                 "era5_no_sea_mask", "chirps_grid_scale", "actualized_undefined", "values_revisable",
                 "spatial_mean_not_spi", "provisional_method", "no_forecast"):
        assert kept in lim
    for p in cat["products"]:  # every limitation a product points to exists
        assert set(p["limitations"]) <= set(lim)
        assert "baseline_in_sample" in p["limitations"] and "no_cross_year_statistics" in p["limitations"]


@needs_boundaries
def test_verify_and_guard_cover_every_file(synth, tmp_path):
    pkg = tmp_path / "copy"
    shutil.copytree(synth["a"], pkg)
    validate.verify_package(pkg)
    validate.guard_package(pkg)
    assert validate.check_goldens(pkg) == []  # synthetic: no goldens
    victim = pkg / "stats" / "spc03_2025.json"
    victim.write_text(victim.read_text(encoding="utf-8").replace("\"mean\"", "\"mean \"", 1), encoding="utf-8")
    with pytest.raises(validate.GuardError, match="checksum mismatch: stats/spc03_2025.json"):
        validate.verify_package(pkg)


@needs_boundaries
def test_verify_requires_stats_and_values_of_every_year(synth, tmp_path):
    pkg = tmp_path / "copy"
    shutil.copytree(synth["a"], pkg)
    man = _load(pkg, "manifest.json")
    man["files"] = [f for f in man["files"] if f["path"] != "values/spa03_2024.json"]
    (pkg / "values" / "spa03_2024.json").unlink()
    (pkg / "manifest.json").write_text(json.dumps(man), encoding="utf-8")
    with pytest.raises(validate.GuardError, match="values/spa03_2024.json"):
        validate.verify_package(pkg)


@needs_boundaries
def test_each_product_is_read_year_by_year_in_ascending_order(synth, monkeypatch, tmp_path):
    seen = []
    real = package.read_extraction
    monkeypatch.setattr(package, "read_extraction", lambda p: (seen.append(p.name), real(p))[1])
    package.build_package(synth["ex"], tmp_path, synthetic=True, **QUIET)
    for pid in ("spc03", "spa03"):
        assert [n for n in seen if n.startswith(pid)] == [f"{pid}_{y}_SYNTHETIC.h5" for y in YEARS]


# --- provider-like extractions (not synthetic packages): provenance, gaps and refusals ---------------------

CITATION = "Copyright notice (c) European Union, 2026."


def _real_like(root, years, *, last_dekads=36, drop=None, sw=None, version="3.0.0", licence="Creative Commons Attribution v4",
               citation=CITATION, lat_shift=None, flag=None, etags=None, dates_override=None):
    """Extractions flagged as provider data (synthetic=0) with the attributes the build reads; the VALUES are
    artificial, drawn on the 0.25 degree grid of GRIDS for both products, only to exercise the build."""
    g = synthetic.GRIDS["spa03"]
    lat = np.round(g["lat0"] - g["step"] * np.arange(g["n_lat"]), 6)
    lon = np.round(g["lon0"] + g["step"] * np.arange(g["n_lon"]), 6)
    drop, sw, lat_shift, flag, etags = drop or {}, sw or {}, lat_shift or {}, flag or {}, etags or {}
    out = {}
    for i, pid in enumerate(("spc03", "spa03")):
        for y in years:
            n = last_dekads if y == years[-1] else 36
            dates = [d for d in coverage.dekads_of(y)[:n] if d not in drop.get((pid, y), ())]
            dates = (dates_override or {}).get((pid, y), dates)
            data = np.random.default_rng(100 * i + y).normal(0, 1, (len(dates), lat.size, lon.size)).astype("float32")
            p = root / f"{pid}_{y}.h5"
            write_extraction(
                p, data=data, lat=lat + lat_shift.get((pid, y), 0.0), lon=lon, time=np.arange(len(dates), dtype="f8"),
                time_units="days since 2000-01-01 00:00:00", dates=dates,
                attrs={"product_id": pid, "synthetic": flag.get((pid, y), 0), "source_url": f"https://provider.invalid/{pid}_{y}.nc",
                       "source_filename": f"{pid}_{y}.nc", "source_etag": etags.get((pid, y), f'"etag-{pid}-{y}"'),
                       "source_last_modified": "Wed, 16 Dec 2026 14:26:41 GMT", "retrieved_utc": "2026-12-19T10:00:00Z",
                       "source_file_bytes": 1000 + y, "bytes_transferred": 500 + y,
                       "fill_value": float("nan"), "scale_factor": 1.0, "add_offset": 0.0},
                source_attrs={"04_TITLE": f"title {pid}", "08_VALUES_LEGEND": "legend", "09_LICENSE": licence,
                              "10_CITATION_STATEMENT": citation, "28_PRODUCT_VERSION": version if isinstance(version, str)
                              else version.get((pid, y), "3.0.0"), "29_SW_VERSION": sw.get((pid, y), "v1.0"),
                              "30_SW_RUN_TIME": f"{y}-02-01 10:00:00", "31_UPDATE_STATUS": "final"})
            out[(pid, y)] = p
    return out


@pytest.fixture
def empty_outlook(tmp_path, monkeypatch):
    monkeypatch.setattr(outlook, "OUTLOOK_DIR", tmp_path / "no-outlook")


def _build(ex, tmp_path, synthetic_flag=False):
    return package.build_package(ex, tmp_path / "pkg", synthetic=synthetic_flag, **QUIET)


@needs_boundaries
def test_provenance_is_inline_per_year_and_software_versions_are_listed(tmp_path, empty_outlook):
    ex = _real_like(tmp_path / "ex", [2025, 2026], last_dekads=30, sw={("spc03", 2026): "v2.0", ("spa03", 2025): "v1.5"})
    pkg = _build(ex, tmp_path)
    cat, man = _load(pkg, "catalog.json"), _load(pkg, "manifest.json")
    assert not (pkg / "sources").exists()
    spc = _by_id(cat["products"])["spc03"]
    assert [s["year"] for s in spc["sources"]] == [2025, 2026]
    assert list(spc["sources"][0]) == ["year", "url", "filename", "etag", "last_modified", "retrieved_utc", "file_bytes",
                                       "bytes_transferred", "extraction_sha256", "product_version", "software_version",
                                       "software_run_time", "update_status", "extraction", "provider_values_legend"]
    s26 = spc["sources"][1]
    assert s26["etag"] == '"etag-spc03-2026"' and s26["software_version"] == "v2.0" and s26["product_version"] == "3.0.0"
    assert s26["extraction_sha256"] == next(i["sha256"] for i in man["inputs"] if (i["product"], i["year"]) == ("spc03", 2026))
    assert man["inputs"][0] == {"product": "spa03", "year": 2025, "sha256": man["inputs"][0]["sha256"],
                                "etag": '"etag-spa03-2025"'}
    assert spc["licence"]["file_licence"] == "Creative Commons Attribution v4" and spc["licence"]["citation_statement"] == CITATION
    assert spc["title"] == "title spc03" and not cat["synthetic"] and "limitations" in spc
    assert re.fullmatch(r"hnd-2025-2026-[0-9a-f]{10}", pkg.name)
    lim = _by_id(cat["limitations"])
    text = lim["software_versions_differ"]["text"]
    assert "SPI-3 CHIRPS: v1.0 (2025), v2.0 (2026)" in text and "SPI-3 ERA5: v1.5 (2025), v1.0 (2026)" in text
    assert "software_versions_differ" in spc["limitations"]
    report = validate.check_goldens(pkg)  # 2026 is in the package, but its ETags are not the audited ones
    assert len(report) == 2 and all("golden not applicable" in line for line in report)


@needs_boundaries
def test_software_limitation_is_absent_when_every_year_has_the_same_version(tmp_path, empty_outlook):
    pkg = _build(_real_like(tmp_path / "ex", [2025, 2026], last_dekads=30), tmp_path)
    cat = _load(pkg, "catalog.json")
    assert "software_versions_differ" not in _by_id(cat["limitations"])
    assert all("software_versions_differ" not in p["limitations"] for p in cat["products"])


@needs_boundaries
def test_a_package_without_2026_has_no_golden_to_check(tmp_path, empty_outlook):
    pkg = _build(_real_like(tmp_path / "ex", [2024, 2025]), tmp_path)
    assert validate.check_goldens(pkg) == []
    cat = _load(pkg, "catalog.json")
    assert [y["status"] for y in cat["products"][0]["coverage"]["years"]] == ["complete", "complete"]
    assert "está incompleto" not in _by_id(cat["limitations"])["partial_history"]["text"]


@needs_boundaries
def test_golden_applies_to_2026_when_the_etag_is_the_audited_one(tmp_path, empty_outlook):
    etags = {("spc03", 2026): validate.GOLDENS["spc03"]["etag"], ("spa03", 2026): validate.GOLDENS["spa03"]["etag"]}
    pkg = _build(_real_like(tmp_path / "ex", [2025, 2026], last_dekads=30, etags=etags), tmp_path)
    report = validate.check_goldens(pkg)
    assert len(report) == 2 and all("golden not applicable" not in r for r in report)  # evaluated (random values: FAIL)
    assert all(r.endswith("FAIL") for r in report)


@needs_boundaries
def test_a_gap_makes_the_year_incomplete_and_is_never_filled(tmp_path, empty_outlook):
    gap = ("2025-03-11", "2025-03-21")
    ex = _real_like(tmp_path / "ex", [2024, 2025, 2026], last_dekads=30, drop={("spc03", 2025): gap})
    pkg = _build(ex, tmp_path)
    cat, man = _load(pkg, "catalog.json"), _load(pkg, "manifest.json")
    spc, spa = (_by_id(cat["products"])[p] for p in ("spc03", "spa03"))
    assert spc["coverage"]["status"] == "partial" and spc["coverage"]["missing_dates"] == list(gap)
    assert spc["coverage"]["available_dekads"] == 72 + 30 - 2 and spc["coverage"]["expected_dekads"] == 72 + 30
    assert spc["coverage"]["years"][1] == {"year": 2025, "available": 34, "expected": 36, "status": "incomplete"}
    assert [y["status"] for y in spc["coverage"]["years"]] == ["complete", "incomplete", "year_to_date"]
    assert not set(gap) & set(spc["temporal"]["dates"])
    assert spa["coverage"]["status"] == "complete" and spa["coverage"]["missing_dates"] == []
    assert man["products"]["spc03"]["missing_dates"] == list(gap) and man["products"]["spc03"]["coverage_status"] == "partial"
    st = _load(pkg, "stats/spc03_2025.json")
    assert len(st["dates"]) == 34 and not set(gap) & set(st["dates"])
    assert len(_load(pkg, "values/spc03_2025.json")["values"]) == 34
    text = _by_id(cat["limitations"])["partial_history"]["text"]
    assert "Faltan 2 dekads en SPI-3 CHIRPS (2025-03-11, 2025-03-21); no se rellenan." in text


@needs_boundaries
def test_only_the_last_year_may_end_early(tmp_path, empty_outlook):
    ex = _real_like(tmp_path / "ex", [2024, 2025], last_dekads=20,
                    drop={("spa03", 2024): ()}, dates_override={("spa03", 2024): coverage.dekads_of(2024)[:30]})
    cat = _load(_build(ex, tmp_path), "catalog.json")
    spa = _by_id(cat["products"])["spa03"]
    assert [y["status"] for y in spa["coverage"]["years"]] == ["incomplete", "year_to_date"]
    assert spa["coverage"]["missing_dates"] == coverage.dekads_of(2024)[30:]


@needs_boundaries
def test_a_last_year_with_a_hole_is_incomplete(tmp_path, empty_outlook):
    ex = _real_like(tmp_path / "ex", [2026], last_dekads=20, drop={("spa03", 2026): ("2026-02-01",)})
    spa = _by_id(_load(_build(ex, tmp_path), "catalog.json")["products"])["spa03"]
    assert spa["coverage"]["years"] == [{"year": 2026, "available": 19, "expected": 20, "status": "incomplete"}]
    assert spa["coverage"]["missing_dates"] == ["2026-02-01"]


@needs_boundaries
@pytest.mark.parametrize("kwargs, message", [
    ({"lat_shift": {("spc03", 2025): 0.25}}, "lat/lon window differs"),
    ({"version": {("spa03", 2025): "9.9.9"}}, "product version differs"),
])
def test_heterogeneous_inputs_are_refused(tmp_path, empty_outlook, kwargs, message):
    ex = _real_like(tmp_path / "ex", [2024, 2025], **kwargs)
    with pytest.raises(ValueError, match=message):
        _build(ex, tmp_path)
    assert not list((tmp_path / "pkg").glob("*/manifest.json"))  # nothing was published


@needs_boundaries
def test_a_different_licence_or_citation_between_years_is_refused(tmp_path, empty_outlook):
    ex = _real_like(tmp_path / "ex", [2024, 2025])
    other = _real_like(tmp_path / "other", [2025], licence="Another licence")
    with pytest.raises(ValueError, match="licence differs"):
        _build({**ex, **{k: v for k, v in other.items()}}, tmp_path)
    other = _real_like(tmp_path / "other2", [2025], citation="(c) somebody else")
    with pytest.raises(ValueError, match="citation statement differs"):
        _build({**ex, **{k: v for k, v in other.items()}}, tmp_path)


@needs_boundaries
def test_a_different_window_between_years_is_refused_for_synthetic_too(tmp_path):
    ex = synthetic.make_history_extractions([2024, 2025], tmp_path / "original")
    e = read_extraction(ex[("spa03", 2025)])
    write_extraction(ex[("spa03", 2025)], data=e["data"][:, :, :-1], lat=e["lat"], lon=e["lon"][:-1],
                     time=np.zeros(len(e["dates"])), time_units="days since 1970-01-01 00:00:00", dates=e["dates"],
                     attrs=e["attrs"])
    with pytest.raises(ValueError, match="lat/lon window differs from 2024"):
        package.build_package(ex, tmp_path / "pkg", synthetic=True, **QUIET)


def test_missing_years_and_bad_inputs_are_refused_before_any_work(tmp_path):
    p = tmp_path / "x.h5"
    with pytest.raises(ValueError, match="no extraction for year"):
        package.build_package({("spc03", 2024): p, ("spc03", 2025): p, ("spa03", 2025): p}, tmp_path, synthetic=True, **QUIET)
    with pytest.raises(ValueError, match="not consecutive"):
        package.build_package({("spc03", 2024): p, ("spc03", 2026): p}, tmp_path, synthetic=True, **QUIET)
    with pytest.raises(ValueError, match="no extractions"):
        package.build_package({}, tmp_path, synthetic=True, **QUIET)
    with pytest.raises(validate.GuardError):
        package.build_package({("smang", 2025): p}, tmp_path, synthetic=True, **QUIET)


@needs_boundaries
def test_dekads_that_are_not_a_consecutive_series_of_the_year_are_refused(tmp_path, empty_outlook):
    ex = _real_like(tmp_path / "ex", [2025], dates_override={("spc03", 2025): ["2025-01-01", "2025-01-12"]})
    with pytest.raises(ValueError, match="not dekads"):
        _build(ex, tmp_path)
    ex = _real_like(tmp_path / "ex2", [2025], dates_override={("spc03", 2025): ["2024-12-21", "2025-01-01"]})
    with pytest.raises(ValueError, match="not dekads"):
        _build(ex, tmp_path)


@needs_boundaries
def test_the_synthetic_flag_must_match_the_package_type(tmp_path, empty_outlook):
    ex = _real_like(tmp_path / "ex", [2025], flag={("spa03", 2025): 1})
    with pytest.raises(ValueError, match="synthetic flag"):
        _build(ex, tmp_path)
    with pytest.raises(ValueError, match="synthetic flag"):
        _build(_real_like(tmp_path / "ex2", [2025]), tmp_path, synthetic_flag=True)


@needs_boundaries
def test_the_id_changes_with_the_inputs_and_not_with_the_output_folder(tmp_path, empty_outlook):
    ex = _real_like(tmp_path / "ex", [2025, 2026], last_dekads=10)
    a = package.build_package(ex, tmp_path / "a", synthetic=False, **QUIET)
    b = package.build_package(ex, tmp_path / "b", synthetic=False, **QUIET)
    assert a.name == b.name
    revised = _real_like(tmp_path / "ex3", [2025], etags={("spc03", 2025): '"changed"'})[("spc03", 2025)]
    c = package.build_package({**ex, ("spc03", 2025): revised}, tmp_path / "c", synthetic=False, **QUIET)
    assert c.name != a.name and c.name.startswith("hnd-2025-2026-")


def test_a_literal_none_software_version_is_quoted_as_written():
    v = coverage.software_versions({1991: "None", 1992: "None", 2023: "1.2.1", 2024: None})
    assert v == {"«None», tal como figura en el archivo": [1991, 1992], "1.2.1": [2023], "sin dato": [2024]}
