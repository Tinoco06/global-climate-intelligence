"""Command line: UTF-8 output on a cp1252 console (D1), `plan --years`, `fetch --years` options,
`check-revisions` without downloads. Provider calls are replaced by fakes: no network."""
import io
import json
import signal
import sys

import pytest

from gci_engine import backfill, cli, config, rangeio, sources


def _report(year: int) -> dict:
    products = {}
    for pid in ("spc03", "spa03"):
        name = f"{pid}_m_gdo_{year}0101_{year}1221_t.nc"
        url = f"https://provider.invalid/{name}"
        products[pid] = {
            "folder": "https://provider.invalid/", "listing": [name], "file": name, "url": url,
            "head": {"url": url, "status": 200, "content_length": 1000, "etag": f'"{pid}-{year}"',
                     "last_modified": "Wed, 16 Dec 2026 13:20:23 GMT", "accept_ranges": "bytes"},
            "netcdf": {"global_attributes": {"09_LICENSE": "Creative Commons Attribution v4",
                                             "28_PRODUCT_VERSION": "3.0.0", "10_CITATION_STATEMENT": "(c) EU"},
                       "cell_deg": 0.05, "lat": [59.975, -59.975, 2400], "lon": [-179.975, 179.975, 7200],
                       "chunks": [1, 1, 2048, 2048], "dates": [f"{year}-01-01"]},
            "estimated_transfer_mb": 151.0,
        }
    return {"year": year, "checked_utc": "2026-12-17T08:43:00Z", "products": products, "issues": []}


@pytest.fixture
def dirs(tmp_path, monkeypatch):
    monkeypatch.setattr(config, "ORIGINAL_DIR", tmp_path / "original")
    monkeypatch.setattr(config, "RUN_DIR", tmp_path / "run", raising=False)
    return tmp_path / "original" / "gdo"


def test_plan_does_not_fail_on_a_cp1252_console(dirs, monkeypatch):
    raw_out, raw_err = io.BytesIO(), io.BytesIO()
    monkeypatch.setattr(sys, "stdout", io.TextIOWrapper(raw_out, encoding="cp1252", errors="strict"))
    monkeypatch.setattr(sys, "stderr", io.TextIOWrapper(raw_err, encoding="cp1252", errors="strict"))
    monkeypatch.setattr(sources, "plan", lambda year, **kw: _report(year))
    assert cli.main(["plan", "--year", "1991"]) == 0
    sys.stdout.flush()
    text = raw_out.getvalue().decode("utf-8")
    assert "≈" in text and "spc03_m_gdo_19910101_19911221_t.nc" in text
    assert (dirs / "plan-1991.json").exists()


def test_plan_years_writes_one_plan_per_year_and_a_summary(dirs, monkeypatch):
    plans = {y: _report(y) for y in (1991, 1992, 1993)}
    monkeypatch.setattr(sources, "plan_years", lambda years, **kw: (
        {y: plans[y] for y in years}, sources.summarize_plans({y: plans[y] for y in years})))
    assert cli.main(["plan", "--years", "1991-1993"]) == 0
    assert sorted(p.name for p in dirs.glob("plan-1*.json")) == ["plan-1991.json", "plan-1992.json", "plan-1993.json"]
    summaries = list(dirs.glob("plan-summary-*.json"))
    assert len(summaries) == 1
    summary = json.loads(summaries[0].read_text(encoding="utf-8"))
    assert summary["years"] == [1991, 1992, 1993] and summary["issues"] == []


def test_plan_years_returns_1_when_years_are_heterogeneous(dirs, monkeypatch):
    plans = {y: _report(y) for y in (1991, 1992)}
    plans[1992]["products"]["spa03"]["netcdf"]["global_attributes"]["09_LICENSE"] = "Another licence"
    monkeypatch.setattr(sources, "plan_years", lambda years, **kw: (plans, sources.summarize_plans(plans)))
    assert cli.main(["plan", "--years", "1991-1992"]) == 1


class FakeBackfill:
    seen: dict = {}
    result = {"status": "complete", "stop_reason": None}

    def __init__(self, years, settings, **kw):
        FakeBackfill.seen = {"years": years, "settings": settings}
        self.stop_requested = False

    def request_stop(self, reason="interrupt"):
        self.stop_requested = True

    def run(self):
        return dict(FakeBackfill.result)


@pytest.fixture
def fake_backfill(monkeypatch, dirs):
    monkeypatch.setattr(backfill, "Backfill", FakeBackfill)
    monkeypatch.setattr(cli.boundaries, "ensure_archives", lambda *a, **k: None)
    FakeBackfill.result = {"status": "complete", "stop_reason": None}
    return FakeBackfill


def test_fetch_years_options_reach_the_backfill(fake_backfill):
    rc = cli.main(["fetch", "--years", "1991-1993", "--max-gb", "2", "--max-minutes", "90",
                   "--delay", "1.5", "--file-pause", "12"])
    assert rc == 0
    s = fake_backfill.seen["settings"]
    assert fake_backfill.seen["years"] == [1991, 1992, 1993]
    assert (s.max_gb, s.max_minutes, s.delay_s, s.file_pause_s) == (2.0, 90.0, 1.5, 12.0)


def test_fetch_year_still_works_with_the_provisional_defaults(fake_backfill):
    assert cli.main(["fetch", "--year", "2026"]) == 0
    s = fake_backfill.seen["settings"]
    assert fake_backfill.seen["years"] == [2026]
    assert (s.max_gb, s.max_minutes, s.delay_s, s.file_pause_s, s.block_bytes) == (None, None, 1.0, 10.0, 65536)


def test_revised_files_are_only_re_extracted_on_request(fake_backfill, capsys):
    fake_backfill.result = {"status": "complete", "stop_reason": None, "skipped": 2, "revised": 1}
    assert cli.main(["fetch", "--year", "1991"]) == 0
    assert fake_backfill.seen["settings"].reextract_revised is False  # DEC-35 is open: report only
    out = capsys.readouterr().out
    assert "1 file(s) were rewritten by the provider after their extraction" in out and "check-revisions" in out
    assert cli.main(["fetch", "--years", "1991-1992", "--reextract-revised"]) == 0
    assert fake_backfill.seen["settings"].reextract_revised is True


@pytest.mark.parametrize("result,rc", [({"status": "stopped", "stop_reason": "max_gb"}, 3),
                                       ({"status": "stopped", "stop_reason": "interrupt"}, 3),
                                       ({"status": "stopped", "stop_reason": "fatal_error"}, 1),
                                       ({"status": "stopped", "stop_reason": "max_gb_too_small"}, 4),
                                       ({"status": "errors", "stop_reason": None}, 1)])
def test_fetch_exit_codes(fake_backfill, result, rc):
    fake_backfill.result = result
    assert cli.main(["fetch", "--year", "1991"]) == rc


@pytest.mark.parametrize("argv", [["fetch", "--years", "1993-1991"], ["fetch", "--years", "19x1-1993"],
                                  ["fetch", "--years", "1991-"], ["fetch", "--year", "1991", "--years", "1991-1992"],
                                  ["fetch", "--year", "1991", "--max-gb", "0"], ["fetch", "--year", "1991", "--delay", "-1"],
                                  ["fetch", "--year", "1991", "--max-gb", "inf"],
                                  ["fetch", "--year", "1991", "--delay", "inf"]])
def test_bad_arguments_are_rejected(argv, capsys):
    with pytest.raises(SystemExit) as e:
        cli.main(argv)
    assert e.value.code == 2


def test_first_ctrl_c_asks_for_a_clean_stop_and_the_second_aborts():
    bf = FakeBackfill([1991], None)
    handler = cli._sigint_handler(bf)
    handler(signal.SIGINT, None)
    assert bf.stop_requested
    with pytest.raises(KeyboardInterrupt):
        handler(signal.SIGINT, None)


def test_check_revisions_heads_planned_files_and_downloads_nothing(dirs, monkeypatch):
    dirs.mkdir(parents=True)
    for y in (1991, 1992):
        (dirs / f"plan-{y}.json").write_text(json.dumps(_report(y)), encoding="utf-8")
    heads = []

    def fake_head(url, **kw):
        heads.append(url)
        name = url.rsplit("/", 1)[1]
        pid, year = name[:5], int(name[12:16])
        if (year, pid) == (1991, "spc03"):
            raise rangeio.HttpStatusError(url, 404)  # renamed or removed by the provider
        etag = '"spa03-1992-v2"' if (year, pid) == (1992, "spa03") else f'"{pid}-{year}"'
        return {"url": url, "status": 200, "content_length": 1000, "etag": etag,
                "last_modified": "Thu, 17 Dec 2026 10:00:00 GMT", "accept_ranges": "bytes"}

    def no_download(*a, **k):
        raise AssertionError("check-revisions must not read file contents")

    monkeypatch.setattr(rangeio, "head", fake_head)
    monkeypatch.setattr(rangeio, "HttpRangeFile", no_download)
    monkeypatch.setattr(rangeio, "request", no_download)
    assert cli.main(["check-revisions"]) == 1
    assert len(heads) == 4
    reports = list(dirs.glob("check-revisions-*.json"))
    assert len(reports) == 1
    rows = {(r["year"], r["product"]): r for r in json.loads(reports[0].read_text(encoding="utf-8"))["files"]}
    assert rows[(1991, "spc03")]["status"] == "missing"
    assert rows[(1992, "spa03")]["status"] == "changed" and rows[(1992, "spa03")]["current_etag"] == '"spa03-1992-v2"'
    assert rows[(1991, "spa03")]["status"] == rows[(1992, "spc03")]["status"] == "unchanged"


def test_a_budget_smaller_than_one_file_says_so_and_has_its_own_exit_code(fake_backfill, capsys):
    fake_backfill.result = {"status": "stopped", "stop_reason": "max_gb_too_small",
                            "stop_info": {"limit_gb": 0.1, "next_file_estimate_bytes": 151_000_000}}
    assert cli.main(["fetch", "--year", "1991", "--max-gb", "0.1"]) == 4
    err = capsys.readouterr().err
    assert "0.1" in err and "151" in err and "smaller" in err and "no progress" in err


def test_a_budget_smaller_than_the_next_file_after_progress_does_not_claim_no_progress(fake_backfill, capsys):
    fake_backfill.result = {"status": "stopped", "stop_reason": "max_gb_too_small", "done": 2, "skipped": 0,
                            "stop_info": {"limit_gb": 0.3, "next_file_estimate_bytes": 500_000_000}}
    assert cli.main(["fetch", "--year", "1991", "--max-gb", "0.3"]) == 4
    err = capsys.readouterr().err
    assert "0.3" in err and "500" in err and "smaller" in err and "no progress" not in err
    assert "2 file" in err


def test_a_run_log_failure_is_reported_without_a_traceback(fake_backfill, capsys, monkeypatch):
    def run(self):
        raise backfill.RunLogError("cannot write the run log x.jsonl: disk full")

    monkeypatch.setattr(FakeBackfill, "run", run)
    assert cli.main(["fetch", "--year", "1991"]) == 1
    assert "run log" in capsys.readouterr().err
