"""Build inputs come from fetch_log.jsonl (D2): per product and year, the most recent retrieval whose
file exists and whose SHA-256 matches. Never the file-name order."""
import hashlib
import json
from types import SimpleNamespace

import pytest

from gci_engine import cli, fetchlog

# The real 1991 CHIRPS ETag (2026-12-16) and a hypothetical later revision with a SMALLER file. The
# ETag starts with the size in hex, so the newer extraction sorts first by name.
OLD_REL = "data/original/gdo/spc03/spc03_m_gdo_19910101_19911221_t__etag-225cb081-662c023273a09__hnd.h5"
NEW_REL = "data/original/gdo/spc03/spc03_m_gdo_19910101_19911221_t__etag-1fffffff-6630000000000__hnd.h5"


@pytest.fixture
def repo(tmp_path):
    gdo = tmp_path / "data" / "original" / "gdo"
    gdo.mkdir(parents=True)
    return tmp_path, gdo


def _put(root, rel, content: bytes) -> str:
    p = root / rel
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_bytes(content)
    return hashlib.sha256(content).hexdigest()


def _entry(pid, year, etag, retrieved, rel, sha):
    return {"product_id": pid, "synthetic": 0, "source_filename": f"{pid}_m_gdo_{year}0101_{year}1221_t.nc",
            "source_etag": f'"{etag}"', "retrieved_utc": retrieved, "path": rel, "sha256": sha,
            "dates": [f"{year}-01-01"]}


def _log(gdo, entries, tail: str = ""):
    with open(gdo / "fetch_log.jsonl", "a", encoding="utf-8") as f:
        for e in entries:
            f.write(json.dumps(e) + "\n")
        f.write(tail)


def _two_extractions(root):
    old = _entry("spc03", 1991, "225cb081-662c023273a09", "2026-12-17T09:00:00Z", OLD_REL,
                 _put(root, OLD_REL, b"old extraction"))
    new = _entry("spc03", 1991, "1fffffff-6630000000000", "2027-01-05T09:00:00Z", NEW_REL,
                 _put(root, NEW_REL, b"new extraction"))
    return old, new


@pytest.mark.parametrize("newest_first", [False, True])
def test_the_most_recent_retrieval_wins_not_the_file_name(repo, newest_first):
    root, gdo = repo
    old, new = _two_extractions(root)
    _log(gdo, [new, old] if newest_first else [old, new])
    assert sorted([OLD_REL, NEW_REL])[-1] == OLD_REL  # what sorting by name used to pick
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)
    assert sel.paths == {"spc03": root / NEW_REL}
    assert sel.entries["spc03"]["source_etag"] == '"1fffffff-6630000000000"'
    assert sel.problems == []


def test_a_sha256_mismatch_in_the_newest_entry_is_rejected_without_falling_back(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    _log(gdo, [old, new])
    (root / NEW_REL).write_bytes(b"tampered")
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)
    assert sel.paths == {}  # the older, verified extraction is a different provider revision: never used
    assert set(sel.rejected) == {"spc03"}
    assert "sha256" in sel.rejected["spc03"] and NEW_REL.rsplit("/", 1)[1] in sel.rejected["spc03"]
    assert len(sel.problems) == 1


def test_a_missing_newest_file_is_rejected_without_falling_back_but_other_products_are_selected(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    (root / NEW_REL).unlink()
    other_year = _entry("spc03", 1992, "x", "2027-02-01T00:00:00Z", "data/original/gdo/spc03/y1992.h5",
                        _put(root, "data/original/gdo/spc03/y1992.h5", b"1992"))
    era5 = _entry("spa03", 1991, "y", "2026-12-17T10:00:00Z", "data/original/gdo/spa03/y1991.h5",
                  _put(root, "data/original/gdo/spa03/y1991.h5", b"era5 1991"))
    _log(gdo, [old, new, other_year, era5])
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)
    assert sel.paths == {"spa03": root / "data/original/gdo/spa03/y1991.h5"}
    assert set(sel.rejected) == {"spc03"} and "missing" in sel.rejected["spc03"]


def test_no_verified_extraction_means_no_input(repo):
    root, gdo = repo
    old, _ = _two_extractions(root)
    _log(gdo, [old])
    (root / OLD_REL).write_bytes(b"tampered")
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)
    assert sel.paths == {} and len(sel.problems) == 1 and set(sel.rejected) == {"spc03"}


def test_a_truncated_last_line_is_reported_not_fatal_and_blocks_what_it_may_hide(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    _log(gdo, [old, new], tail='{"product_id": "spa03", "sour')
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)  # no exception
    assert any("line 3" in p for p in sel.problems)
    assert sel.paths == {} and sel.damaged_after == {"spc03": [3], "spa03": [3]}


def test_verified_entry_requires_the_logged_checksum(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    _log(gdo, [old, new])
    assert fetchlog.verified_entry(root / NEW_REL, gdo_dir=gdo, repo_root=root)["sha256"] == new["sha256"]
    (root / NEW_REL).write_bytes(b"tampered")
    assert fetchlog.verified_entry(root / NEW_REL, gdo_dir=gdo, repo_root=root) is None
    assert fetchlog.verified_entry(root / "data/original/gdo/spc03/never.h5", gdo_dir=gdo, repo_root=root) is None


def test_inputs_from_a_package_manifest(repo, tmp_path):
    root, gdo = repo
    old, new = _two_extractions(root)
    _log(gdo, [old, new])
    man = tmp_path / "manifest.json"
    man.write_text(json.dumps({"year": 1991, "inputs": [{"product": "spc03", "sha256": old["sha256"]}]}),
                   encoding="utf-8")
    sel = fetchlog.inputs_from_manifest(man, gdo_dir=gdo, repo_root=root)
    assert sel.year == 1991 and sel.paths == {"spc03": root / OLD_REL}
    man.write_text(json.dumps({"year": 1991, "inputs": [{"product": "spc03", "sha256": "0" * 64}]}),
                   encoding="utf-8")
    with pytest.raises(fetchlog.InputError):
        fetchlog.inputs_from_manifest(man, gdo_dir=gdo, repo_root=root)


def _era5(root):
    rel = "data/original/gdo/spa03/y1991.h5"
    return rel, _entry("spa03", 1991, "y", "2026-12-17T10:00:00Z", rel, _put(root, rel, b"era5 1991"))


def _build_env(repo, monkeypatch, entries):
    root, gdo = repo
    _log(gdo, entries)
    monkeypatch.setattr(cli.config, "ORIGINAL_DIR", root / "data" / "original")
    monkeypatch.setattr(cli.config, "REPO_ROOT", root)
    seen = {}

    def fake_build(extractions, out_root, *, synthetic, **kw):
        seen.update(extractions=extractions)
        return root / "pkg"

    monkeypatch.setattr(cli.package, "build_package", fake_build)
    monkeypatch.setattr(cli.validate, "check_goldens", lambda pkg: [])
    return seen


def test_build_fails_closed_when_the_newest_extraction_is_rejected(repo, monkeypatch, capsys):
    root, gdo = repo
    old, new = _two_extractions(root)
    _, era5 = _era5(root)
    seen = _build_env(repo, monkeypatch, [old, new, era5])
    (root / NEW_REL).write_bytes(b"tampered")
    rc = cli.cmd_build(SimpleNamespace(year=1991, synthetic=False, inputs_from=None))
    err = capsys.readouterr().err
    assert rc == 2 and seen == {}  # nothing was built from the older revision
    assert "spc03" in err and NEW_REL.rsplit("/", 1)[1] in err and "sha256" in err
    assert "older" in err and "gci-engine fetch" in err


def test_build_fails_when_a_needed_product_has_no_extraction(repo, monkeypatch, capsys):
    root, gdo = repo
    old, new = _two_extractions(root)
    seen = _build_env(repo, monkeypatch, [old, new])  # no spa03 at all
    rc = cli.cmd_build(SimpleNamespace(year=1991, synthetic=False, inputs_from=None))
    err = capsys.readouterr().err
    assert rc == 2 and seen == {} and "spa03" in err and "no verified extraction" in err


def test_build_uses_the_fetch_log_selection(repo, monkeypatch):
    root, gdo = repo
    old, new = _two_extractions(root)
    era5_rel, era5 = _era5(root)
    _log(gdo, [old, new, era5])
    monkeypatch.setattr(cli.config, "ORIGINAL_DIR", root / "data" / "original")
    monkeypatch.setattr(cli.config, "REPO_ROOT", root)
    seen = {}

    def fake_build(extractions, out_root, *, synthetic, **kw):
        seen.update(extractions=extractions)
        return root / "pkg"

    monkeypatch.setattr(cli.package, "build_package", fake_build)
    monkeypatch.setattr(cli.validate, "check_goldens", lambda pkg: [])
    assert cli.cmd_build(SimpleNamespace(year=1991, synthetic=False, inputs_from=None)) == 0
    assert seen == {"extractions": {("spc03", 1991): root / NEW_REL, ("spa03", 1991): root / era5_rel}}


def test_an_entry_appended_after_a_line_cut_by_a_crash_is_kept(tmp_path):
    gdo = tmp_path / "gdo"
    gdo.mkdir()
    fetchlog.log_path(gdo).write_text('{"product_id": "spc03"}\n{"product_id": "spa0', encoding="utf-8")
    fetchlog.append({"product_id": "spa03", "sha256": "abc"}, gdo)
    entries, problems = fetchlog.read_entries(gdo)
    assert [e["product_id"] for e in entries] == ["spc03", "spa03"] and len(problems) == 1


def test_a_final_line_cut_mid_character_is_skipped_with_a_warning(tmp_path):
    gdo = tmp_path / "gdo"
    gdo.mkdir()
    cut = '{"product_id": "spa03", "note": "ñ"}'.encode("utf-8")[:-3]  # ends inside the 2-byte 'ñ'
    fetchlog.log_path(gdo).write_bytes(b'{"product_id": "spc03"}\n' + cut)
    entries, problems = fetchlog.read_entries(gdo)
    assert [e["product_id"] for e in entries] == ["spc03"]
    assert len(problems) == 1 and "line 2" in problems[0]


def test_an_undecodable_line_anywhere_is_a_problem_never_an_exception(tmp_path):
    gdo = tmp_path / "gdo"
    gdo.mkdir()
    fetchlog.log_path(gdo).write_bytes(b'{"product_id": "spc03"}\n\xff\xfe broken\n{"product_id": "spa03"}\n')
    entries, problems = fetchlog.read_entries(gdo)
    assert [e["product_id"] for e in entries] == ["spc03", "spa03"]
    assert len(problems) == 1 and "line 2" in problems[0]


def test_a_line_cut_mid_character_stays_readable_after_the_next_append(tmp_path):
    gdo = tmp_path / "gdo"
    gdo.mkdir()
    cut = '{"product_id": "spa03", "note": "ñ"}'.encode("utf-8")[:-3]
    fetchlog.log_path(gdo).write_bytes(b'{"product_id": "spc03"}\n' + cut)
    fetchlog.append({"product_id": "spa03", "sha256": "abc"}, gdo)  # the cut line is now in the middle
    entries, problems = fetchlog.read_entries(gdo)
    assert [e["product_id"] for e in entries] == ["spc03", "spa03"]
    assert len(problems) == 1 and "line 2" in problems[0]


def _damaged_between(root, gdo, entries_before, entries_after):
    _log(gdo, entries_before, tail='{"product_id": "spc03", "sour\n')
    _log(gdo, entries_after)


def test_a_damaged_line_after_the_newest_valid_record_of_a_product_blocks_it(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    _damaged_between(root, gdo, [old, new], [])  # line 3 may have been a newer spc03 entry
    sel = fetchlog.select_inputs(1991, products=["spc03"], gdo_dir=gdo, repo_root=root)
    assert sel.paths == {} and sel.damaged_after == {"spc03": [3]}


def test_a_damaged_line_followed_by_a_valid_record_of_the_product_is_only_a_warning(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    _damaged_between(root, gdo, [old], [new])
    sel = fetchlog.select_inputs(1991, products=["spc03"], gdo_dir=gdo, repo_root=root)
    assert sel.paths == {"spc03": root / NEW_REL} and sel.damaged_after == {}
    assert any("line 2" in p for p in sel.problems)


def test_build_refuses_when_a_damaged_line_may_hide_the_newest_entry(repo, monkeypatch, capsys):
    root, gdo = repo
    old, new = _two_extractions(root)
    _, era5 = _era5(root)
    seen = _build_env(repo, monkeypatch, [old, era5])
    _log(gdo, [], tail='{"product_id": "spc03", "sour\n')
    _log(gdo, [era5])  # a later valid record of ANOTHER product does not clear spc03
    rc = cli.cmd_build(SimpleNamespace(year=1991, synthetic=False, inputs_from=None))
    err = capsys.readouterr().err
    assert rc == 2 and seen == {}
    assert "spc03" in err and "line 3" in err and "gci-engine fetch" in err and "copy" in err


def test_build_accepts_a_damaged_line_that_every_needed_product_has_a_valid_record_after(repo, monkeypatch, capsys):
    root, gdo = repo
    old, new = _two_extractions(root)
    _, era5 = _era5(root)
    seen = _build_env(repo, monkeypatch, [])
    _log(gdo, [old], tail='{"product_id": "spc03", "sour\n')
    _log(gdo, [new, era5])
    assert cli.cmd_build(SimpleNamespace(year=1991, synthetic=False, inputs_from=None)) == 0
    assert seen["extractions"][("spc03", 1991)] == root / NEW_REL
    assert "line 2" in capsys.readouterr().err  # still reported as a warning


# --- schema 2.0.0: several years -------------------------------------------------------------------

def _year_entries(root, years, products=("spc03", "spa03")):
    out = []
    for y in years:
        for pid in products:
            rel = f"data/original/gdo/{pid}/{pid}_{y}.h5"
            out.append(_entry(pid, y, f"e{y}", "2026-12-19T09:00:00Z", rel, _put(root, rel, f"{pid} {y}".encode())))
    return out


def test_build_years_selects_every_year_and_product(repo, monkeypatch):
    root, gdo = repo
    seen = _build_env(repo, monkeypatch, _year_entries(root, [1991, 1992, 1993]))
    assert cli.cmd_build(SimpleNamespace(years=[1991, 1992, 1993], year=None, synthetic=False, inputs_from=None)) == 0
    assert seen["extractions"] == {(pid, y): root / f"data/original/gdo/{pid}/{pid}_{y}.h5"
                                   for pid in ("spc03", "spa03") for y in (1991, 1992, 1993)}


def test_build_years_refuses_when_a_year_has_no_extraction_and_names_it(repo, monkeypatch, capsys):
    root, gdo = repo
    seen = _build_env(repo, monkeypatch, _year_entries(root, [1991, 1993]))
    rc = cli.cmd_build(SimpleNamespace(years=[1991, 1992, 1993], year=None, synthetic=False, inputs_from=None))
    err = capsys.readouterr().err
    assert rc == 2 and seen == {}  # nothing is built with a hole in the years
    assert "no verified extraction for spc03, spa03 in 1992" in err and "fetch --years 1992" in err
    assert "1991" not in err.replace("fetch_log", "")  # the years that are fine are not reported


def test_build_years_reports_every_year_that_cannot_be_used(repo, monkeypatch, capsys):
    root, gdo = repo
    seen = _build_env(repo, monkeypatch, _year_entries(root, [1992]))
    rc = cli.cmd_build(SimpleNamespace(years=[1991, 1992, 1993], year=None, synthetic=False, inputs_from=None))
    err = capsys.readouterr().err
    assert rc == 2 and seen == {} and " in 1991;" in err and " in 1993;" in err


def test_single_year_default_is_2026(repo, monkeypatch):
    root, gdo = repo
    seen = _build_env(repo, monkeypatch, _year_entries(root, [2026]))
    assert cli.cmd_build(SimpleNamespace(year=None, synthetic=False, inputs_from=None)) == 0
    assert sorted(seen["extractions"]) == [("spa03", 2026), ("spc03", 2026)]


def test_inputs_from_a_2_0_manifest_rebuilds_every_year(repo, monkeypatch, tmp_path):
    root, gdo = repo
    entries = _year_entries(root, [1991, 1992])
    seen = _build_env(repo, monkeypatch, entries)
    man = tmp_path / "manifest.json"
    man.write_text(json.dumps({"schema_version": "2.0.0", "years": [1991, 1992], "inputs": [
        {"product": e["product_id"], "year": int(e["source_filename"].split("_")[3][:4]), "sha256": e["sha256"],
         "etag": e["source_etag"]} for e in entries]}), encoding="utf-8")
    sel = fetchlog.inputs_from_manifest(man, gdo_dir=gdo, repo_root=root)
    assert sorted(sel.by_year) == [(p, y) for p in ("spa03", "spc03") for y in (1991, 1992)] and sel.paths == {}
    assert cli.cmd_build(SimpleNamespace(year=None, years=None, synthetic=False, inputs_from=str(man))) == 0
    assert sorted(seen["extractions"]) == sorted(sel.by_year)
    # asking for other years than the manifest's is refused, not silently ignored
    seen.clear()
    assert cli.cmd_build(SimpleNamespace(year=None, years=[1991], synthetic=False, inputs_from=str(man))) == 2
    assert seen == {}


def test_inputs_from_a_2_0_manifest_checks_each_inputs_year(repo, tmp_path):
    root, gdo = repo
    entries = _year_entries(root, [1991, 1992], products=("spc03",))
    _log(gdo, entries)
    man = tmp_path / "manifest.json"
    # the SHA-256 of the 1992 file claimed for 1991: refused
    man.write_text(json.dumps({"inputs": [{"product": "spc03", "year": 1991, "sha256": entries[1]["sha256"]}]}),
                   encoding="utf-8")
    with pytest.raises(fetchlog.InputError):
        fetchlog.inputs_from_manifest(man, gdo_dir=gdo, repo_root=root)


def test_inputs_from_a_1_x_manifest_still_works_as_one_year(repo, tmp_path):
    root, gdo = repo
    entries = _year_entries(root, [1991], products=("spc03",))
    _log(gdo, entries)
    man = tmp_path / "manifest.json"
    man.write_text(json.dumps({"year": 1991, "inputs": [{"product": "spc03", "sha256": entries[0]["sha256"]}]}),
                   encoding="utf-8")
    sel = fetchlog.inputs_from_manifest(man, gdo_dir=gdo, repo_root=root)
    assert sel.year == 1991 and sel.by_year == {("spc03", 1991): root / "data/original/gdo/spc03/spc03_1991.h5"}


def test_build_parser_years_and_year_are_exclusive():
    a = cli._parser().parse_args(["build", "--years", "1991-1993"])
    assert a.years == [1991, 1992, 1993] and a.year is None
    assert cli._parser().parse_args(["build", "--year", "2026"]).years is None
    with pytest.raises(SystemExit):
        cli._parser().parse_args(["build", "--year", "2026", "--years", "1991-1993"])
    s = cli._parser().parse_args(["synthetic"])
    assert s.year is None and s.years is None and s.publish is True
    assert cli._parser().parse_args(["crosscheck", "--n", "3"]).n == 3
