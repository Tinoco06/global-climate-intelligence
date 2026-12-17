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


def test_a_sha256_mismatch_is_rejected(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    _log(gdo, [old, new])
    (root / NEW_REL).write_bytes(b"tampered")
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)
    assert sel.paths == {"spc03": root / OLD_REL}
    assert len(sel.problems) == 1 and "sha256" in sel.problems[0] and NEW_REL.rsplit("/", 1)[1] in sel.problems[0]


def test_missing_files_other_years_and_other_products_are_ignored(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    (root / NEW_REL).unlink()
    other_year = _entry("spc03", 1992, "x", "2027-02-01T00:00:00Z", "data/original/gdo/spc03/y1992.h5",
                        _put(root, "data/original/gdo/spc03/y1992.h5", b"1992"))
    era5 = _entry("spa03", 1991, "y", "2026-12-17T10:00:00Z", "data/original/gdo/spa03/y1991.h5",
                  _put(root, "data/original/gdo/spa03/y1991.h5", b"era5 1991"))
    _log(gdo, [old, new, other_year, era5])
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)
    assert sel.paths == {"spc03": root / OLD_REL, "spa03": root / "data/original/gdo/spa03/y1991.h5"}
    assert any("missing" in p for p in sel.problems)


def test_no_verified_extraction_means_no_input(repo):
    root, gdo = repo
    old, _ = _two_extractions(root)
    _log(gdo, [old])
    (root / OLD_REL).write_bytes(b"tampered")
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)
    assert sel.paths == {} and len(sel.problems) == 1


def test_a_truncated_last_line_is_reported_not_fatal(repo):
    root, gdo = repo
    old, new = _two_extractions(root)
    _log(gdo, [old, new], tail='{"product_id": "spa03", "sour')
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=root)
    assert sel.paths == {"spc03": root / NEW_REL}
    assert any("line 3" in p for p in sel.problems)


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


def test_build_uses_the_fetch_log_selection(repo, monkeypatch):
    root, gdo = repo
    old, new = _two_extractions(root)
    _log(gdo, [old, new])
    monkeypatch.setattr(cli.config, "ORIGINAL_DIR", root / "data" / "original")
    monkeypatch.setattr(cli.config, "REPO_ROOT", root)
    seen = {}

    def fake_build(extractions, out_root, *, synthetic, year, **kw):
        seen.update(extractions=extractions, year=year)
        return root / "pkg"

    monkeypatch.setattr(cli.package, "build_package", fake_build)
    monkeypatch.setattr(cli.validate, "check_goldens", lambda pkg: [])
    assert cli.cmd_build(SimpleNamespace(year=1991, synthetic=False, inputs_from=None)) == 0
    assert seen == {"extractions": {"spc03": root / NEW_REL}, "year": 1991}


def test_an_entry_appended_after_a_line_cut_by_a_crash_is_kept(tmp_path):
    gdo = tmp_path / "gdo"
    gdo.mkdir()
    fetchlog.log_path(gdo).write_text('{"product_id": "spc03"}\n{"product_id": "spa0', encoding="utf-8")
    fetchlog.append({"product_id": "spa03", "sha256": "abc"}, gdo)
    entries, problems = fetchlog.read_entries(gdo)
    assert [e["product_id"] for e in entries] == ["spc03", "spa03"] and len(problems) == 1
