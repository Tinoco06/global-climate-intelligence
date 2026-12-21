"""Package build: determinism, labelling, region geometry (audit figures), goldens on real data."""
import json

import pytest

from gci_engine import config, package, synthetic, validate

needs_boundaries = pytest.mark.skipif(
    not all((config.BOUNDARY_DIR / s["file"]).exists() for s in config.BOUNDARY_SOURCES.values()),
    reason="Natural Earth archives not present (run `gci-engine fetch` or `gci-engine synthetic`)",
)


@pytest.fixture(scope="module")
def synth_pkgs(tmp_path_factory):
    root = tmp_path_factory.mktemp("synth")
    ex = synthetic.make_history_extractions([2026], root / "original")
    a = package.build_package(ex, root / "a", synthetic=True, log=lambda *_: None)
    b = package.build_package(ex, root / "b", synthetic=True, log=lambda *_: None)
    return a, b


def _load(pkg, rel):
    return json.loads((pkg / rel).read_text(encoding="utf-8"))


@needs_boundaries
def test_build_is_deterministic(synth_pkgs):
    a, b = synth_pkgs
    assert a.name == b.name
    fa = {f["path"]: f["sha256"] for f in _load(a, "manifest.json")["files"]}
    fb = {f["path"]: f["sha256"] for f in _load(b, "manifest.json")["files"]}
    assert fa == fb


@needs_boundaries
def test_synthetic_is_labelled(synth_pkgs):
    a, _ = synth_pkgs
    man, cat = _load(a, "manifest.json"), _load(a, "catalog.json")
    assert man["synthetic"] is True and cat["synthetic"] is True
    assert a.name.startswith("synthetic-")
    assert all(p["title"].startswith("[SINTÉTICO]") and all(x == {"year": 2026, "synthetic": True} for x in p["sources"]) for p in cat["products"])
    assert cat["limitations"][0]["id"] == "synthetic"


def _coords(c):
    if isinstance(c[0], (int, float)):
        yield c
    else:
        for x in c:
            yield from _coords(x)


@needs_boundaries
def test_context_is_geometry_only(synth_pkgs):
    """Neighbouring countries are map context only (ADR-0018): no Honduras, no data, clipped to the map extent."""
    a, _ = synth_pkgs
    cat = _load(a, "catalog.json")
    ctx = cat["context"]
    assert ctx["file"] == "context.geojson"
    assert ctx["official"] is False and "contexto" in ctx["purpose"].lower()
    fc = _load(a, ctx["file"])
    ids = [f["properties"]["id"] for f in fc["features"]]
    assert "HND" not in ids
    assert {"GTM", "SLV", "NIC"} <= set(ids)
    assert [c["id"] for c in ctx["countries"]] == ids
    w, s, e, n = config.CONTEXT_BBOX
    for f in fc["features"]:
        assert set(f["properties"]) == {"id", "name", "level"}
        assert f["properties"]["level"] == "context"
        assert f["geometry"]["type"] in ("Polygon", "MultiPolygon")
        for lon, lat in _coords(f["geometry"]["coordinates"]):
            assert w - 1e-9 <= lon <= e + 1e-9 and s - 1e-9 <= lat <= n + 1e-9
    assert "context.geojson" in {x["path"] for x in _load(a, "manifest.json")["files"]}
    assert cat["schema_version"] == "2.3.0"


@needs_boundaries
def test_region_geometry_matches_audit(synth_pkgs):
    a, _ = synth_pkgs
    cat = _load(a, "catalog.json")
    areas = {r["id"]: r["area_km2"] for r in cat["regions"]}
    assert len(areas) == 19
    assert areas["HN"] == pytest.approx(112642, abs=5)     # docs/10 §5 (Natural Earth)
    assert areas["HN-CH"] == pytest.approx(4498, abs=5)    # ADR-0012
    assert areas["HN-VA"] == pytest.approx(1602, abs=5)
    chirps, era5 = _load(a, "stats/spc03_2026.json"), _load(a, "stats/spa03_2026.json")
    assert chirps["regions"]["HN-CH"]["full_cell_equivalents"] == pytest.approx(150, abs=1)
    assert era5["regions"]["HN-VA"]["full_cell_equivalents"] == pytest.approx(2.1, abs=0.1)
    assert era5["regions"]["HN-VA"]["coarse"] is True
    assert chirps["regions"]["HN-VA"]["coarse"] is False


@needs_boundaries
def test_values_align_with_cells_and_missing_stays_null(synth_pkgs):
    a, _ = synth_pkgs
    for pid in ("spc03", "spa03"):
        cells = _load(a, f"cells/{pid}.geojson")["features"]
        vals = _load(a, f"values/{pid}_2026.json")
        assert vals["cell_ids"] == [f["id"] for f in cells]
        assert all(len(row) == len(cells) for row in vals["values"])
        assert any(v is None for v in vals["values"][0])  # synthetic missing block -> null, not 0
        assert len(vals["classes"]) == len(vals["values"])
        for vrow, crow in zip(vals["values"], vals["classes"]):
            assert all((v is None) == (c is None) for v, c in zip(vrow, crow))


@needs_boundaries
def test_common_period(synth_pkgs):
    a, _ = synth_pkgs
    cp = _load(a, "catalog.json")["common_period"]
    assert cp["first"] == "2026-01-01" and cp["last"] == "2026-10-21" and len(cp["dates"]) == 30


def _real_extractions():
    out = {}
    for pid in config.PRODUCTS:
        files = sorted((config.ORIGINAL_DIR / "gdo" / pid).glob("*__hnd.h5"))
        if files:
            out[pid] = files[-1]
    return out


@needs_boundaries
@pytest.mark.skipif(len(_real_extractions()) < 2, reason="real extractions not downloaded")
def test_goldens_on_real_data(tmp_path):
    pkg = package.build_package({(pid, 2026): p for pid, p in _real_extractions().items()}, tmp_path, synthetic=False,
                                log=lambda *_: None)
    report = validate.check_goldens(pkg)
    assert report, "no golden evaluated"
    applicable = [r for r in report if "golden not applicable" not in r]
    if not applicable:
        pytest.skip("provider files changed (ETag); goldens not applicable: " + "; ".join(report))
    assert all(r.endswith("OK") for r in applicable), report


@needs_boundaries
def test_map_classes_match_statistics(tmp_path):
    """Class shares recomputed from the published per-cell classes must equal the statistics' class shares."""
    import numpy as np
    from gci_engine import boundaries
    from gci_engine.extract import read_extraction
    from gci_engine.zonal import Grid, inside_fraction
    ex = synthetic.make_extractions(2026, tmp_path / "original")
    pkg = package.build_package({(pid, 2026): p for pid, p in ex.items()}, tmp_path / "pkg", synthetic=True,
                                log=lambda *_: None)
    country = boundaries.load_regions()[0]
    for pid in ("spc03", "spa03"):
        e = read_extraction(ex[pid])
        g = Grid(e["lat"], e["lon"])
        frac = inside_fraction(g, country.geom)
        w = (frac * g.area_km2)[frac > 0]  # published cells, in published order
        vals = _load(pkg, f"values/{pid}_2026.json")
        recs = _load(pkg, f"stats/{pid}_2026.json")["regions"]["HN"]["records"]
        for t, rec in enumerate(recs):
            cls = np.array([-1 if c is None else c for c in vals["classes"][t]])
            ok = cls >= 0
            shares = [w[ok & (cls == k)].sum() / w[ok].sum() for k in range(7)]
            assert np.allclose(shares, rec["class_shares"], atol=2e-6), (pid, rec["date"])
