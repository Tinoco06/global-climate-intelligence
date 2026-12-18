"""Discovery for many years without network: each year's file from one listing, one listing per
product, provider run metadata per year, and heterogeneity across years flagged as an issue."""
import copy
import re

import pytest

from gci_engine import config, rangeio, sources

CITATION = ("Copyright notice (c) European Union, 2026. This dataset is licensed under the Creative "
            "Commons Attribution 4.0 International (CC BY 4.0) license.")


def _row(name: str) -> str:
    return (f'<tr><td valign="top"><img src="/icons/unknown.gif" alt="[   ]"></td><td><a href="{name}">{name}</a>'
            f'</td><td align="right">2026-12-16 13:20  </td><td align="right">550M</td><td>&nbsp;</td></tr>\n')


def _listing(pid: str, years, extra=()) -> str:
    names = [f"{pid}_m_gdo_{y}0101_{y}1221_t.nc" for y in years] + list(extra)
    return "<html><body><table>\n" + "".join(_row(n) for n in names) + "</table></body></html>"


def test_a_36_year_listing_gives_each_year_its_own_file():
    html = _listing("spc03", range(1991, 2026), extra=[
        "spc03_m_gdo_20260101_20261011_t.nc",  # an older name of the growing current-year file
        "spc03_m_gdo_20260101_20261021_t.nc",
        "spc03_m_gdo_19910101_19911221_t.nc.md5",
        "spa03_m_gdo_19910101_19911221_t.nc",
        "spc01_m_gdo_19910101_19911221_t.nc",
    ])
    for y in range(1991, 2026):
        assert sources.year_files(html, "spc03", y) == [f"spc03_m_gdo_{y}0101_{y}1221_t.nc"]
    assert sources.year_files(html, "spc03", 2026) == ["spc03_m_gdo_20260101_20261011_t.nc",
                                                       "spc03_m_gdo_20260101_20261021_t.nc"]
    assert sources.year_files(html, "spc03", 1990) == []


def _dates(year):
    return [f"{year}-{m:02d}-{d:02d}" for m in range(1, 13) for d in (1, 11, 21)]


def _ga(pid, year):
    return {"01_PROD_CODE": pid, "09_LICENSE": "Creative Commons Attribution v4", "10_CITATION_STATEMENT": CITATION,
            "28_PRODUCT_VERSION": "3.0.0" if pid == "spc03" else "2.0.0",
            "29_SW_VERSION": "1.0.3" if year < 2026 else "v2.0.2",
            "30_SW_RUN_TIME": f"2025-05-19 11:{year % 60:02d}:00", "31_UPDATE_STATUS": "final"}


def _fake_head(url, **kw):
    year = int(re.search(r"_m_gdo_(\d{4})0101_", url).group(1))
    return {"url": url, "status": 200, "content_length": 576_000_000 + year, "etag": f'"{year:x}-662c0"',
            "last_modified": "Wed, 16 Dec 2026 13:20:23 GMT", "accept_ranges": "bytes",
            "content_type": "application/x-netcdf"}


def _fake_inspect(url, variable, **kw):
    year = int(re.search(r"_m_gdo_(\d{4})0101_", url).group(1))
    fine = variable == "spc03"
    return {"global_attributes": _ga(variable, year), "variable_attributes": {},
            "shape": [36, 1, 2400, 7200] if fine else [36, 1, 720, 1440],
            "chunks": [1, 1, 2048, 2048] if fine else [1, 1, 720, 1440], "dtype": "float32",
            "lat": [59.975, -59.975, 2400] if fine else [89.875, -89.875, 720],
            "lon": [-179.975, 179.975, 7200] if fine else [-179.875, 179.875, 1440],
            "cell_deg": 0.05 if fine else 0.25, "dates": _dates(year), "bytes_for_metadata": 65536,
            "etag_at_inspect": _fake_head(url)["etag"]}


def _fake_network(monkeypatch, years):
    calls = []

    def fake_get(url, **kw):
        calls.append(url)
        if url == sources.PRODUCT_CFG_URL:
            return b"{}"
        pid = "spc03" if "CHIRPS" in url else "spa03"
        return _listing(pid, years).encode()

    monkeypatch.setattr(sources, "_get", fake_get)
    monkeypatch.setattr(sources, "head", _fake_head)
    monkeypatch.setattr(sources, "inspect_remote", _fake_inspect)
    return calls


def test_plan_years_reads_each_listing_once_and_records_the_provider_run(monkeypatch):
    calls = _fake_network(monkeypatch, range(1991, 1994))
    plans, summary = sources.plan_years([1991, 1992, 1993], log=lambda *a: None)
    assert sorted(plans) == [1991, 1992, 1993]
    assert calls.count(sources.PRODUCT_CFG_URL) == 1
    assert sorted(c for c in calls if c != sources.PRODUCT_CFG_URL) == sorted(
        sources.folder_url(p) for p in config.PRODUCTS)
    assert all(p["issues"] == [] for p in plans.values()) and summary["issues"] == []
    e = plans[1992]["products"]["spc03"]
    assert e["file"] == "spc03_m_gdo_19920101_19921221_t.nc"
    assert e["provider_run"] == {"product_version": "3.0.0", "sw_version": "1.0.3",
                                 "sw_run_time": "2025-05-19 11:12:00", "update_status": "final"}
    row = summary["products"]["spc03"]["years"]["1992"]
    assert (row["sw_version"], row["sw_run_time"], row["update_status"]) == ("1.0.3", "2025-05-19 11:12:00", "final")
    assert row["file"] == e["file"] and row["etag"] == e["head"]["etag"] and row["dekads"] == 36
    assert summary["years"] == [1991, 1992, 1993] and summary["heterogeneity"] == []


def _plans(monkeypatch, years):
    _fake_network(monkeypatch, years)
    plans, _ = sources.plan_years(list(years), log=lambda *a: None)
    return plans


def test_heterogeneous_version_licence_citation_grid_and_chunks_are_flagged(monkeypatch):
    plans = _plans(monkeypatch, range(1991, 1996))
    p = copy.deepcopy(plans)
    p[1992]["products"]["spc03"]["netcdf"]["global_attributes"]["28_PRODUCT_VERSION"] = "3.1.0"
    p[1993]["products"]["spa03"]["netcdf"]["global_attributes"]["09_LICENSE"] = "Another licence"
    p[1994]["products"]["spc03"]["netcdf"]["global_attributes"]["10_CITATION_STATEMENT"] = CITATION + " Changed."
    p[1995]["products"]["spa03"]["netcdf"]["cell_deg"] = 0.1
    p[1995]["products"]["spc03"]["netcdf"]["chunks"] = [1, 1, 1024, 1024]
    issues = sources.heterogeneity(p)
    assert len(issues) == 5

    def flagged(pid, label, year):
        return any(i.startswith(f"{pid}: {label} differs") and str(year) in i for i in issues)

    assert flagged("spc03", "product version", 1992)
    assert flagged("spa03", "licence", 1993)
    assert flagged("spc03", "citation", 1994)
    assert flagged("spa03", "grid", 1995)
    assert flagged("spc03", "chunks", 1995)
    summary = sources.summarize_plans(p)
    assert all(i in summary["issues"] for i in issues)


def test_software_version_changes_are_recorded_but_not_flagged(monkeypatch):
    plans = _plans(monkeypatch, [2025, 2026])
    assert sources.heterogeneity(plans) == []
    rows = sources.summarize_plans(plans)["products"]["spc03"]["years"]
    assert (rows["2025"]["sw_version"], rows["2026"]["sw_version"]) == ("1.0.3", "v2.0.2")


def test_inspect_remote_reads_metadata_only_and_reuses_the_plan_head(range_server, provider_h5):
    data, _ = provider_h5("spa03", 1991)
    range_server.put("/spa03.nc", data, '"v1"')
    url = range_server.url("/spa03.nc")
    pacer = rangeio.Pacer(0.0)
    info = sources.inspect_remote(url, "spa03", pacer=pacer, head_meta=rangeio.head(url, pacer=pacer))
    assert len(range_server.requests("HEAD")) == 1  # the HEAD given by the plan is not repeated
    assert (info["etag_at_inspect"], info["cell_deg"], info["lat"]) == ('"v1"', 0.25, [19.875, 10.125, 40])
    assert info["dates"] == ["1991-01-01", "1991-01-11", "1991-01-21"] and info["chunks"] == [1, 1, 40, 48]
    assert info["global_attributes"]["09_LICENSE"] == "Creative Commons Attribution v4"
    assert 0 < info["bytes_for_metadata"] <= len(data)


def test_a_server_that_sends_no_etag_is_a_plan_issue(range_server, provider_h5):
    data, _ = provider_h5("spa03", 1991)
    range_server.put("/spa03.nc", data, None)
    assert rangeio.head(range_server.url("/spa03.nc"), pacer=rangeio.Pacer(0.0))["etag"] is None


def test_a_file_without_etag_blocks_the_plan_like_any_other_issue(monkeypatch):
    _fake_network(monkeypatch, [1991])
    monkeypatch.setattr(sources, "head", lambda url, **kw: {**_fake_head(url), "etag": None})
    rep = sources.plan(1991)
    assert any("spc03" in i and "ETag" in i for i in rep["issues"])
    assert any("spa03" in i and "ETag" in i for i in rep["issues"])
    assert "netcdf" not in rep["products"]["spc03"]  # no change detection, so nothing is built on it


def test_write_plan_is_atomic_and_leaves_no_temp_file(tmp_path, monkeypatch):
    sources.write_plan({"year": 1991, "issues": []}, tmp_path)
    before = sources.plan_path(1991, tmp_path).read_text(encoding="utf-8")

    def boom(self, target):
        raise OSError("crash before the rename")

    monkeypatch.setattr(sources.Path, "replace", boom)
    with pytest.raises(OSError):
        sources.write_plan({"year": 1991, "issues": ["new"]}, tmp_path)
    assert sources.plan_path(1991, tmp_path).read_text(encoding="utf-8") == before  # the old plan is intact


def test_write_plan_flushes_before_it_replaces(tmp_path, monkeypatch):
    order, real_fsync, real_replace = [], sources.os.fsync, sources.Path.replace
    monkeypatch.setattr(sources.os, "fsync", lambda fd: (order.append("fsync"), real_fsync(fd))[1])
    monkeypatch.setattr(sources.Path, "replace", lambda self, t: (order.append("replace"), real_replace(self, t))[1])
    sources.write_plan({"year": 1991, "issues": []}, tmp_path)
    assert order == ["fsync", "replace"]
