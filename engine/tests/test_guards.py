import hashlib
import json

import pytest

from gci_engine import validate


@pytest.mark.parametrize("pid", ["smang", "smian", "spc01", "spa06", "soil_moisture"])
def test_allow_list_rejects(pid):
    with pytest.raises(validate.GuardError):
        validate.guard_product_id(pid)


@pytest.mark.parametrize("pid", ["spc03", "spa03"])
def test_allow_list_accepts(pid):
    validate.guard_product_id(pid)


def test_dekad_sequence():
    validate.check_dekads(["2026-01-01", "2026-01-11", "2026-01-21", "2026-02-01"], 2026)
    with pytest.raises(ValueError):
        validate.check_dekads(["2026-01-01", "2026-01-21"], 2026)
    with pytest.raises(ValueError):
        validate.check_dekads(["2026-01-11"], 2026)


def _mini_package(tmp_path, files: dict[str, str]):
    for rel, text in files.items():
        p = tmp_path / rel
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding="utf-8")
    man = {"files": [{"path": rel, "sha256": hashlib.sha256(text.encode()).hexdigest()} for rel, text in files.items()]}
    (tmp_path / "manifest.json").write_text(json.dumps(man), encoding="utf-8")
    return tmp_path


def test_soil_moisture_guard_on_file_name(tmp_path):
    pkg = _mini_package(tmp_path, {"catalog.json": json.dumps({"products": [{"id": "spc03"}]}),
                                   "stats/smang.json": "{}"})
    with pytest.raises(validate.GuardError):
        validate.guard_package(pkg)


def test_soil_moisture_guard_on_content(tmp_path):
    pkg = _mini_package(tmp_path, {"catalog.json": json.dumps({"products": [{"id": "spc03", "note": "from SMANG"}]})})
    with pytest.raises(validate.GuardError):
        validate.guard_package(pkg)


def test_verify_detects_tampering_and_unlisted_files(tmp_path):
    pkg = _mini_package(tmp_path, {"catalog.json": "{}", "stats/spc03.json": "[1]"})
    validate.verify_package(pkg)
    (pkg / "stats" / "spc03.json").write_text("[2]", encoding="utf-8")
    with pytest.raises(validate.GuardError):
        validate.verify_package(pkg)
    (pkg / "stats" / "spc03.json").write_text("[1]", encoding="utf-8")
    (pkg / "extra.json").write_text("{}", encoding="utf-8")
    with pytest.raises(validate.GuardError):
        validate.verify_package(pkg)
