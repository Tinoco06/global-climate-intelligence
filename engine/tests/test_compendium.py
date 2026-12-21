"""The cross-year compendium (ADR-0024): band of the reference years and position of the subject year, per region
and dekad; the 30-year minimum; reproduction from the package's own stats files. SYNTHETIC values only."""
import json
import shutil

import numpy as np
import pytest

from gci_engine import compendium, config, coverage, package, synthetic, validate

needs_boundaries = pytest.mark.skipif(
    not all((config.BOUNDARY_DIR / s["file"]).exists() for s in config.BOUNDARY_SOURCES.values()),
    reason="Natural Earth archives not present (run `gci-engine synthetic`)",
)
QUIET = dict(log=lambda *_: None)


def _means(values_by_year: dict[int, float | None], last_dates: int = 36) -> dict:
    """One region "R", the same value at every dekad of a year; the last year has `last_dates` dekads."""
    last = max(values_by_year)
    out = {}
    for y, v in values_by_year.items():
        dates = coverage.dekads_of(y)[: last_dates if y == last else 36]
        out[y] = {"R": {d: v for d in dates}}
    return out


def _statuses(years, last="year_to_date", overrides=None):
    st = {y: "complete" for y in years}
    st[max(years)] = last
    st.update(overrides or {})
    return st


REF = list(range(1991, 2021))  # 30 complete years


def test_no_compendium_below_thirty_reference_years():
    years = list(range(1992, 2022))  # 29 complete years before the subject
    means = _means({y: 0.0 for y in years})
    assert compendium.build("spc03", means, _statuses(years)) is None
    section = compendium.catalog_section({"spc03": None, "spa03": None})
    assert section["status"] == "not_available" and "30" in section["note"]


def test_band_and_position_from_the_reference_years():
    vals = {y: (y - 1991) / 10 for y in REF}  # 0.0, 0.1, ... 2.9
    vals[2021] = 0.25
    c = compendium.build("spc03", _means(vals, last_dates=30), _statuses(REF + [2021]))
    assert c["subject_year"] == 2021 and c["reference_years"] == REF
    rows = c["regions"]["R"]
    assert [r["dekad"] for r in rows] == compendium.MONTH_DAYS and len(rows) == 36
    first = rows[0]
    ref_vals = np.array([vals[y] for y in REF])
    q25, q75 = np.quantile(ref_vals, [0.25, 0.75], method="linear")
    assert first["n"] == 30 and first["min"] == 0.0 and first["max"] == 2.9
    assert first["q25"] == round(float(q25), 6) and first["q75"] == round(float(q75), 6)
    # equal to or lower than 0.25: 0.0, 0.1, 0.2 (1991, 1992, 1993), listed by year
    assert first["subject"] == {"date": "2021-01-01", "mean": 0.25, "n_le": 3, "years_le": [1991, 1992, 1993]}
    # the subject has 30 dekads: no position after its last one, but the band is still there
    assert rows[29]["subject"] is not None and rows[30]["subject"] is None and rows[30]["n"] == 30


def test_ties_count_as_equal_or_lower_and_years_are_listed_in_year_order():
    vals = {y: 1.0 for y in REF}
    vals[2000], vals[1995] = -0.5, -0.5
    vals[2021] = -0.5
    row = compendium.build("spc03", _means(vals), _statuses(REF + [2021]))["regions"]["R"][0]
    assert row["subject"]["n_le"] == 2 and row["subject"]["years_le"] == [1995, 2000]


def test_missing_values_leave_the_year_out_of_that_dekad_only():
    vals = {y: 0.0 for y in REF}
    vals[2021] = 0.0
    means = _means(vals)
    means[1991]["R"]["1991-01-01"] = None  # a region without a valid cell at one dekad
    rows = compendium.build("spc03", means, _statuses(REF + [2021]))["regions"]["R"]
    assert rows[0]["n"] == 29 and rows[0]["subject"]["n_le"] == 29 and 1991 not in rows[0]["subject"]["years_le"]
    assert rows[1]["n"] == 30


def test_incomplete_years_are_not_reference_years():
    years = REF + [2021, 2022]
    st = _statuses(years, overrides={2021: "incomplete"})
    vals = {y: 0.0 for y in years}
    c = compendium.build("spc03", _means(vals), st)
    assert c["subject_year"] == 2022 and 2021 not in c["reference_years"] and len(c["reference_years"]) == 30


def test_a_complete_last_year_is_the_subject_and_not_a_reference():
    years = REF + [2021]
    vals = {y: 0.0 for y in years}
    c = compendium.build("spc03", _means(vals), _statuses(years, last="complete"))
    assert c["subject_year"] == 2021 and 2021 not in c["reference_years"]


def test_scope_text_names_what_is_and_is_not_computed():
    vals = {y: 0.0 for y in REF + [2021]}
    c = compendium.build("spc03", _means(vals), _statuses(REF + [2021]))
    section = compendium.catalog_section({"spc03": c, "spa03": c})
    assert section["status"] == "available" and section["subject_year"] == 2021
    assert [p["id"] for p in section["products"]] == ["spc03", "spa03"]
    text = compendium.scope_text(section)
    assert "1991–2020" in text and "igual o más baja que 2021" in text and "No se calculan récords" in text
    for word in ("récord ", "más seco desde", "peor año", "ranking", "percentil"):
        assert word not in text.replace("No se calculan récords", "")


def test_generate_uses_the_scope_text_when_there_is_a_compendium():
    gen = [{"id": "spc03", "short_name": "SPI-3 CHIRPS", "software_versions": {},
            "coverage": coverage.summarise_product([
                {**coverage.analyse_year(coverage.dekads_of(y), y, is_last=False), "dates": coverage.dekads_of(y)}
                for y in (2024, 2025)])}]
    texts, applies = coverage.generate(gen, [2024, 2025], cross_year_scope="Entre años solo se calculan X.")
    ids = [t["id"] for t in texts]
    assert "cross_year_scope" in ids and "no_cross_year_statistics" not in ids
    assert applies["spc03"][-1] == "cross_year_scope"


# --- a synthetic package with the minimum lowered to 2 years ------------------------------------------------

@pytest.fixture(scope="module")
def small_compendium(tmp_path_factory):
    mp = pytest.MonkeyPatch()
    mp.setattr(compendium, "MIN_REFERENCE_YEARS", 2)
    try:
        root = tmp_path_factory.mktemp("comp")
        ex = synthetic.make_history_extractions([2024, 2025, 2026], root / "original")
        pkg = package.build_package(ex, root / "pkg", synthetic=True, **QUIET)
        yield pkg
    finally:
        mp.undo()


@needs_boundaries
def test_package_writes_and_verifies_the_compendium(small_compendium, monkeypatch):
    monkeypatch.setattr(compendium, "MIN_REFERENCE_YEARS", 2)
    pkg = small_compendium
    cat = json.loads((pkg / "catalog.json").read_text(encoding="utf-8"))
    assert cat["schema_version"] == "2.3.0"
    sec = cat["compendium"]
    assert sec["status"] == "available" and sec["subject_year"] == 2026
    assert [p["id"] for p in sec["products"]] == ["spc03", "spa03"]
    for p in sec["products"]:
        assert p["reference_years"] == [2024, 2025]
        c = json.loads((pkg / p["file"]).read_text(encoding="utf-8"))
        st = json.loads((pkg / "stats" / f"{p['id']}_2024.json").read_text(encoding="utf-8"))
        assert set(c["regions"]) == set(st["regions"])
    lim = {l["id"]: l for l in cat["limitations"]}
    assert "cross_year_scope" in lim and "no_cross_year_statistics" not in lim
    assert all("cross_year_scope" in p["limitations"] for p in cat["products"])
    # CHIRPS ends on 2026-10-21 in the synthetic history: no position for November and December
    chirps = json.loads((pkg / "compendium" / "spc03.json").read_text(encoding="utf-8"))["regions"]["HN"]
    assert chirps[29]["subject"]["date"] == "2026-10-21" and chirps[30]["subject"] is None
    validate.verify_package(pkg)


@needs_boundaries
def test_verify_refuses_a_compendium_that_does_not_match_the_stats(small_compendium, monkeypatch, tmp_path):
    monkeypatch.setattr(compendium, "MIN_REFERENCE_YEARS", 2)
    pkg = tmp_path / "copy"
    shutil.copytree(small_compendium, pkg)
    victim = pkg / "compendium" / "spc03.json"
    c = json.loads(victim.read_text(encoding="utf-8"))
    c["regions"]["HN"][0]["max"] = 9.0
    victim.write_text(json.dumps(c), encoding="utf-8")
    man = json.loads((pkg / "manifest.json").read_text(encoding="utf-8"))  # re-sign so only the content check fails
    for f in man["files"]:
        if f["path"] == "compendium/spc03.json":
            f["sha256"] = package.sha256_file(victim)
            f["bytes"] = victim.stat().st_size
    (pkg / "manifest.json").write_text(json.dumps(man), encoding="utf-8")
    with pytest.raises(validate.GuardError, match="compendium/spc03.json does not match"):
        validate.verify_package(pkg)
