"""ENSO analog years (ADR-0025): strict reading of the RONI table, CPC's episode rule, the analog rule and window,
storage of the file, the package section and its verification. Every table here is SYNTHETIC."""
import hashlib
import json
import shutil

import pytest

from gci_engine import config, enso, outlook, package, validate
from test_package_history import QUIET, _real_like, needs_boundaries


def table(values: dict[tuple[str, int], float], first=("DJF", 2020), last=("SON", 2026), default=0.0) -> str:
    """A synthetic RONI table from `first` to `last`, `default` except where `values` says otherwise."""
    rows, (s, y) = ["SEAS   YR  ANOM"], first
    while True:
        rows.append(f"{s:<4}{y:>6}{values.get((s, y), default):>6.2f}")
        if (s, y) == last:
            break
        k = enso.SEASONS.index(s)
        s = enso.SEASONS[(k + 1) % 12]
        y += 1 if s == "DJF" else 0
    return "\n".join(rows) + "\n"


def run(start: tuple[str, int], n: int, value=1.0, peak=None) -> dict:
    """`n` consecutive seasons at `value` from `start`; `peak` = (season, year, value) overrides one."""
    out, (s, y) = {}, start
    for _ in range(n):
        out[(s, y)] = value
        k = enso.SEASONS.index(s)
        s, y = enso.SEASONS[(k + 1) % 12], y + (1 if enso.SEASONS[(k + 1) % 12] == "DJF" else 0)
    if peak:
        out[(peak[0], peak[1])] = peak[2]
    return out


# --- reading ------------------------------------------------------------------------------------------------

def test_parse_reads_the_table_in_order():
    rows = enso.parse(table({("NDJ", 2020): 1.25}, first=("OND", 2020), last=("JFM", 2021)))
    assert rows == [{"season": "OND", "year": 2020, "anom": 0.0}, {"season": "NDJ", "year": 2020, "anom": 1.25},
                    {"season": "DJF", "year": 2021, "anom": 0.0}, {"season": "JFM", "year": 2021, "anom": 0.0}]


@pytest.mark.parametrize("text, match", [
    ("SEAS YR TOTAL ANOM\nDJF 2020 26.1 0.5\n", "header"),          # the ONI layout, not the RONI one
    ("SEAS YR ANOM\nDJF 2020 0.1\nMAM 2020 0.2\n", "expected JFM 2020"),  # a gap
    ("SEAS YR ANOM\nNDJ 2020 0.1\nDJF 2020 0.2\n", "expected DJF 2021"),  # the year does not move on at DJF
    ("SEAS YR ANOM\nDJF 2020 x\n", "line 2"),
    ("SEAS YR ANOM\nDJF 2020 12.0\n", "out of range"),
    ("SEAS YR ANOM\n", "no seasons"),
])
def test_parse_refuses_anything_else(text, match):
    with pytest.raises(enso.EnsoFormatError, match=match):
        enso.parse(text)


# --- episodes, analogs, window --------------------------------------------------------------------------------

def test_episodes_follow_cpc_rule_and_the_open_one_is_current():
    vals = {**run(("JJA", 2021), 4, 0.9),                                  # 4 seasons: not an episode
            **run(("JJA", 2022), 8, 1.0, peak=("NDJ", 2022, 1.5)),        # exactly at the analog threshold
            **run(("JJA", 2024), 6, 1.0, peak=("OND", 2024, 1.49)),       # just below
            **run(("MJJ", 2026), 5, 1.2, peak=("SON", 2026, 2.15))}       # reaches the end: open, current
    seasons = enso.parse(table(vals))
    eps = enso.episodes(seasons)
    assert [(e["start"], e["n_seasons"], e["peak"], e["open"]) for e in eps] == [
        ({"season": "JJA", "year": 2022}, 8, 1.5, False),
        ({"season": "JJA", "year": 2024}, 6, 1.49, False),
        ({"season": "MJJ", "year": 2026}, 5, 2.15, True)]
    d = enso.derive(seasons, list(range(2020, 2027)))
    assert d["current"]["label"] == "2026–27" and d["current"]["window"] == {"first_year": 2026, "from": "2026-07-01",
                                                                             "to": "2027-06-21"}
    assert [a["label"] for a in d["analogs"]] == ["2022–23"]
    assert d["analogs"][0]["window"] == {"from": "2022-07-01", "to": "2023-06-21"}


def test_an_open_run_shorter_than_five_seasons_is_no_current_episode():
    seasons = enso.parse(table(run(("JJA", 2026), 3, 1.0)))
    assert enso.derive(seasons, [2026])["current"] is None


def test_window_runs_from_the_july_before_the_peak_to_the_june_after():
    for peak, first in ((("DJF", 1992), 1991), (("NDJ", 1997), 1997), (("SON", 2026), 2026), (("JAS", 2004), 2004),
                        (("AMJ", 2005), 2004)):
        w = enso.window({"peak_season": {"season": peak[0], "year": peak[1]}})
        assert w["first_year"] == first and len(w["dates"]) == 36
        assert w["dates"][0] == f"{first}-07-01" and w["dates"][-1] == f"{first + 1}-06-21"


def test_an_analog_needs_its_whole_window_inside_the_package():
    seasons = enso.parse(table(run(("JJA", 2020), 8, 1.0, peak=("NDJ", 2020, 2.0))))
    assert [a["label"] for a in enso.derive(seasons, list(range(2020, 2027)))["analogs"]] == ["2020–21"]
    assert enso.derive(seasons, list(range(2021, 2027)))["analogs"] == []


def test_season_text():
    assert enso.season_text("SON", 2026) == "septiembre–noviembre de 2026"
    assert enso.season_text("DJF", 1992) == "diciembre de 1991–febrero de 1992"
    assert enso.season_text("NDJ", 1997) == "noviembre de 1997–enero de 1998"


def test_the_texts_never_frame_the_analogs_as_a_forecast():
    sec = enso.catalog_section(enso.package_file(enso.parse(table({})), {"sha256": "x"}, [2026]))
    blob = json.dumps(sec, ensure_ascii=False).lower()
    assert "no es un pronóstico" in blob and "historia, no pronóstico" in blob
    for banned in ("pronostica", "pasará en 2027 será", "promedio de los", "récord", "más seco desde"):
        assert banned not in blob


# --- storage ----------------------------------------------------------------------------------------------------

def test_fetch_stores_the_file_verbatim_and_append_only(tmp_path, monkeypatch):
    monkeypatch.setattr(enso, "ENSO_DIR", tmp_path / "enso")
    bodies = iter([table({}).encode(), table({}).encode(), table({("SON", 2026): 0.7}).encode()])
    monkeypatch.setattr(outlook, "_download", lambda url: (next(bodies), {"last-modified": "Thu, 03 Dec 2026"}))
    first = enso.fetch(log=lambda *_: None)
    stored = tmp_path / "enso" / first["file"]
    assert stored.read_bytes() == table({}).encode() and first["sha256"] == hashlib.sha256(stored.read_bytes()).hexdigest()
    assert first["url"] == enso.RONI_URL and first["last_season"] == "SON 2026"
    again = enso.fetch(log=lambda *_: None)  # same content: nothing new
    assert again["file"] == first["file"] and len(list((tmp_path / "enso").glob("*.txt"))) == 1
    third = enso.fetch(log=lambda *_: None)  # new content: a new file, the old one kept
    assert third["file"] != first["file"] and len(list((tmp_path / "enso").glob("*.txt"))) == 2


def _store(d, text, retrieved="2026-12-19T10:00:00Z"):
    d.mkdir(parents=True, exist_ok=True)
    body = text.encode()
    sha = hashlib.sha256(body).hexdigest()
    p = d / f"RONI_{sha[:12]}.ascii.txt"
    p.write_bytes(body)
    (d / (p.name + ".json")).write_text(json.dumps({
        "index": "RONI", "url": enso.RONI_URL, "file": p.name, "sha256": sha, "bytes": len(body),
        "last_modified": "Thu, 03 Dec 2026 19:31:55 GMT", "etag": None, "retrieved_utc": retrieved,
        "last_season": "SON 2026"}), encoding="utf-8")
    return p


def test_latest_stored_takes_the_newest_and_refuses_a_changed_file(tmp_path):
    old = _store(tmp_path, table({}), "2026-11-01T00:00:00Z")
    new = _store(tmp_path, table({("SON", 2026): 0.6}), "2026-12-19T00:00:00Z")
    assert enso.latest_stored(tmp_path)[0] == new and old.exists()
    new.write_text(table({}), encoding="ascii")
    with pytest.raises(enso.EnsoFormatError, match="SHA-256"):
        enso.latest_stored(tmp_path)


# --- package ------------------------------------------------------------------------------------------------------

@pytest.fixture
def stored_roni(tmp_path, monkeypatch):
    d = tmp_path / "enso"
    _store(d, table({**run(("JJA", 2024), 8, 1.0, peak=("NDJ", 2024, 1.8)),
                     **run(("MJJ", 2026), 5, 1.2, peak=("SON", 2026, 2.15))}))
    monkeypatch.setattr(enso, "ENSO_DIR", d)
    monkeypatch.setattr(outlook, "OUTLOOK_DIR", tmp_path / "no-outlook")


@needs_boundaries
def test_package_carries_the_index_and_verify_recomputes_it(tmp_path, stored_roni):
    ex = _real_like(tmp_path / "ex", [2024, 2025, 2026], last_dekads=30)
    pkg = package.build_package(ex, tmp_path / "pkg", synthetic=False, **QUIET)
    cat = json.loads((pkg / "catalog.json").read_text(encoding="utf-8"))
    assert cat["schema_version"] == config.SCHEMA_VERSION == "2.3.0"
    sec = cat["enso"]
    assert sec["status"] == "available" and sec["file"] == "enso/roni.json" and sec["analogs"] == ["2024–25"]
    assert sec["latest"] == {"season": "SON", "year": 2026, "anom": 2.15, "text": "septiembre–noviembre de 2026"}
    assert sec["current"]["label"] == "2026–27" and sec["cenaos"]["url"].startswith("https://")
    f = json.loads((pkg / "enso" / "roni.json").read_text(encoding="utf-8"))
    assert f["source"]["sha256"] == enso.latest_stored(enso.ENSO_DIR)[1]["sha256"]
    validate.verify_package(pkg)

    bad = tmp_path / "bad"
    shutil.copytree(pkg, bad)
    victim = bad / "enso" / "roni.json"
    f["analogs"] = []
    victim.write_text(json.dumps(f), encoding="utf-8")
    man = json.loads((bad / "manifest.json").read_text(encoding="utf-8"))
    for e in man["files"]:
        if e["path"] == "enso/roni.json":
            e["sha256"], e["bytes"] = package.sha256_file(victim), victim.stat().st_size
    (bad / "manifest.json").write_text(json.dumps(man), encoding="utf-8")
    with pytest.raises(validate.GuardError, match="enso/roni.json does not match"):
        validate.verify_package(bad)


@needs_boundaries
def test_without_a_stored_file_the_package_says_so(tmp_path, monkeypatch):
    monkeypatch.setattr(outlook, "OUTLOOK_DIR", tmp_path / "no-outlook")
    ex = _real_like(tmp_path / "ex", [2025, 2026], last_dekads=30)
    pkg = package.build_package(ex, tmp_path / "pkg", synthetic=False, **QUIET)
    cat = json.loads((pkg / "catalog.json").read_text(encoding="utf-8"))
    assert cat["enso"]["status"] == "not_available" and not (pkg / "enso").exists()
    validate.verify_package(pkg)
