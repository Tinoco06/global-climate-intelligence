"""Serial, resumable, logged download of many years (design note §3.1, D3-D6) with a fake provider,
a fake extractor and a fake clock: no network and no real sleeping. One end-to-end test runs the
real extractor against a local HTTP server."""
import hashlib
import json
import os
import subprocess
import sys
import textwrap
from pathlib import Path

import numpy as np
import pytest

from gci_engine import backfill, config, extract, fetchlog, rangeio
from gci_engine.backfill import Backfill, FetchSettings

EVENTS = {"run_start", "head", "skip", "extract_done", "retry", "file_changed", "error", "budget_stop", "run_end"}
GA = {"09_LICENSE": "Creative Commons Attribution v4", "10_CITATION_STATEMENT": "(c) European Union, 2026. CC BY 4.0.",
      "29_SW_VERSION": "1.0.3", "30_SW_RUN_TIME": "2025-05-19 11:47:19", "31_UPDATE_STATUS": "final"}
ALL4 = [(1991, "spc03"), (1991, "spa03"), (1992, "spc03"), (1992, "spa03")]


def _name(pid: str, year: int, end: str = "1221") -> str:
    return f"{pid}_m_gdo_{year}0101_{year}{end}_t.nc"


class World:
    """A fake provider (file name -> ETag), a fake extractor that writes small files and fetch_log
    entries, and a fake clock, around one temporary data directory."""

    def __init__(self, root: Path, years, *, bytes_per_file=100_000_000, seconds_per_file=60.0):
        self.root = root
        self.gdo = root / "data" / "original" / "gdo"
        self.gdo.mkdir(parents=True)
        self.lock = root / "data" / "run" / "fetch.lock"
        self.files = {_name(pid, y): f'"{pid}-{y}-v1"' for y in years for pid in ("spc03", "spa03")}
        self.bytes_per_file, self.seconds_per_file = bytes_per_file, seconds_per_file
        self.now = 0.0
        self.sleeps, self.heads, self.calls, self.replans = [], [], [], []
        self.written = 0  # never reset, so every extraction has a later retrieved_utc than the previous one
        self.active = self.max_active = 0
        self.fail: dict[tuple[int, str], list[Exception]] = {}
        self.on_extract = None
        for y in years:
            self.write_plan(self.plan(y))

    # --- provider
    def plan(self, year: int) -> dict:
        products = {}
        for pid in ("spc03", "spa03"):
            names = sorted(n for n in self.files if n.startswith(f"{pid}_m_gdo_{year}0101_"))
            if not names:
                continue
            fine = pid == "spc03"
            url = f"https://provider.invalid/{pid}/{names[-1]}"
            products[pid] = {
                "folder": f"https://provider.invalid/{pid}/", "listing": names, "file": names[-1], "url": url,
                "head": self._head_dict(url, self.files[names[-1]]),
                "netcdf": {"global_attributes": {**GA, "28_PRODUCT_VERSION": "3.0.0" if fine else "2.0.0"},
                           "cell_deg": 0.05 if fine else 0.25,
                           "lat": [59.975, -59.975, 2400] if fine else [89.875, -89.875, 720],
                           "lon": [-179.975, 179.975, 7200] if fine else [-179.875, 179.875, 1440],
                           "chunks": [1, 1, 2048, 2048] if fine else [1, 1, 720, 1440],
                           "dates": [f"{year}-01-01"], "bytes_for_metadata": 65536},
                "estimated_transfer_mb": 151.0,
            }
        return {"year": year, "checked_utc": "2026-12-17T08:43:00Z", "products": products, "issues": []}

    def write_plan(self, plan: dict) -> None:
        (self.gdo / f"plan-{plan['year']}.json").write_text(json.dumps(plan), encoding="utf-8")

    @staticmethod
    def _head_dict(url, etag):
        return {"url": url, "status": 200, "content_length": 1000, "etag": etag,
                "last_modified": "Wed, 16 Dec 2026 14:26:41 GMT", "accept_ranges": "bytes",
                "content_type": "application/x-netcdf"}

    def head(self, url, **kw):
        name = url.rsplit("/", 1)[1]
        self.heads.append(name)
        if name not in self.files:
            raise rangeio.HttpStatusError(url, 404)
        return self._head_dict(url, self.files[name])

    def replan(self, year):
        self.replans.append(year)
        return self.plan(year)

    # --- extractor
    def extract(self, pid, url, filename, *, expected_etag, gdo_dir, repo_root, **kw):
        year = int(filename[12:16])
        self.calls.append((year, pid))
        self.active += 1
        self.max_active = max(self.max_active, self.active)
        try:
            if self.on_extract:
                self.on_extract(year, pid)
            queue = self.fail.get((year, pid))
            if queue:
                raise queue.pop(0)
            self.now += self.seconds_per_file
            out = extract.original_path(pid, filename, expected_etag, gdo_dir=gdo_dir)
            # a tiny real extraction: one cell differs between versions v1 and v2 of the source file
            data = np.full((1, 2, 2), 0.5, dtype="f4")
            data[0, 0, 0] = 0.75 if expected_etag.endswith('-v2"') else 0.5
            extract.write_extraction(out, data=data, lat=np.array([15.0, 14.0]), lon=np.array([-87.0, -86.0]),
                                     time=np.array([0.0]), time_units=f"days since {year}-01-01 00:00:00",
                                     dates=[f"{year}-01-01"], attrs={"product_id": pid, "source_etag": expected_etag})
            sha = hashlib.sha256(out.read_bytes()).hexdigest()
            self.written += 1
            fetchlog.append({"product_id": pid, "synthetic": 0, "source_filename": filename,
                             "source_etag": expected_etag, "retrieved_utc": f"2026-12-17T10:{self.written // 60:02d}:{self.written % 60:02d}Z",
                             "path": out.relative_to(repo_root).as_posix(), "sha256": sha, "dates": []},
                            gdo_dir=gdo_dir)
            return extract.Extraction(path=out, sha256=sha, bytes=self.bytes_per_file, requests=37,
                                      etag=expected_etag)
        finally:
            self.active -= 1

    # --- time
    def clock(self):
        return self.now

    def sleep(self, s):
        self.sleeps.append(s)
        self.now += s

    def backfill(self, years, **settings) -> Backfill:
        settings.setdefault("file_pause_s", 10.0)
        return Backfill(years, FetchSettings(**settings), gdo_dir=self.gdo, repo_root=self.root,
                        lock_path=self.lock, head=self.head, extract=self.extract, replan=self.replan,
                        sleep=self.sleep, clock=self.clock,
                        pacer=rangeio.Pacer(0.0, clock=self.clock, sleep=self.sleep), log=lambda *a: None)

    @staticmethod
    def events(bf, name=None) -> list[dict]:
        ev = [json.loads(line) for line in bf.run_log_path.read_text(encoding="utf-8").splitlines()]
        return [e for e in ev if name is None or e["event"] == name]


def test_files_are_fetched_one_at_a_time_in_order_and_every_event_is_valid_json(tmp_path):
    w = World(tmp_path, [1991, 1992])
    bf = w.backfill([1992, 1991])
    res = bf.run()
    assert res["status"] == "complete" and res["done"] == 4
    assert w.calls == ALL4 and w.max_active == 1  # ascending year, CHIRPS then ERA5, never two at once
    ev = w.events(bf)
    assert ev[0]["event"] == "run_start" and ev[-1]["event"] == "run_end"
    assert {e["event"] for e in ev} <= EVENTS
    assert all(e["run_id"] == bf.run_id and e["utc"].endswith("Z") for e in ev)
    assert bf.run_log_path.parent == w.gdo / "runs"
    done = w.events(bf, "extract_done")
    assert [(e["year"], e["product"]) for e in done] == ALL4
    for e in done:
        assert {"path", "etag", "bytes", "requests", "seconds", "sha256"} <= e.keys()
        assert (e["bytes"], e["requests"], e["seconds"]) == (w.bytes_per_file, 37, 60.0)
    assert len(w.events(bf, "head")) == 4
    assert ev[-1]["status"] == "complete" and ev[-1]["bytes"] == 4 * w.bytes_per_file


def test_files_are_paused_between_but_not_before_the_first_or_after_the_last(tmp_path):
    w = World(tmp_path, [1991, 1992])
    w.backfill([1991, 1992]).run()
    assert w.sleeps == [10.0, 10.0, 10.0]


def test_completed_files_are_skipped_on_the_next_run(tmp_path):
    w = World(tmp_path, [1991])
    w.backfill([1991]).run()
    w.calls.clear()
    w.sleeps.clear()
    bf = w.backfill([1991])
    res = bf.run()
    assert w.calls == [] and w.sleeps == []
    assert [e["product"] for e in w.events(bf, "skip")] == ["spc03", "spa03"]
    assert res["status"] == "complete" and res["skipped"] == 2


def test_an_existing_file_that_fails_its_checksum_is_neither_skipped_nor_overwritten(tmp_path):
    w = World(tmp_path, [1991])
    w.backfill([1991]).run()
    p = extract.original_path("spa03", _name("spa03", 1991), '"spa03-1991-v1"', gdo_dir=w.gdo)
    p.write_bytes(b"corrupted")
    w.calls.clear()
    bf = w.backfill([1991])
    res = bf.run()
    assert w.calls == [] and p.read_bytes() == b"corrupted"
    errors = w.events(bf, "error")
    assert len(errors) == 1 and errors[0]["product"] == "spa03" and "sha256" in errors[0]["error"]
    assert res["status"] == "errors"


def test_a_cut_run_resumes_where_it_stopped(tmp_path):
    w = World(tmp_path, [1991, 1992])

    def cut(year, pid):
        if (year, pid) == (1992, "spc03"):
            raise KeyboardInterrupt  # hard abort in the middle of a file

    w.on_extract = cut
    bf = w.backfill([1991, 1992])
    with pytest.raises(KeyboardInterrupt):
        bf.run()
    end = w.events(bf)[-1]
    assert end["event"] == "run_end" and end["status"] == "aborted"
    w.on_extract = None
    w.calls.clear()
    bf2 = w.backfill([1991, 1992])  # the aborted run released the lock
    res = bf2.run()
    assert w.calls == [(1992, "spc03"), (1992, "spa03")]
    assert len(w.events(bf2, "skip")) == 2 and res["status"] == "complete"


def test_an_etag_change_re_plans_the_year_before_extracting(tmp_path):
    w = World(tmp_path, [1991])
    w.files[_name("spa03", 1991)] = '"spa03-1991-v2"'  # rewritten by the provider after `plan`
    bf = w.backfill([1991])
    res = bf.run()
    assert w.replans == [1991]
    changed = w.events(bf, "file_changed")
    assert len(changed) == 1
    c = changed[0]
    assert (c["product"], c["stage"], c["plan_etag"], c["head_etag"]) == (
        "spa03", "head", '"spa03-1991-v1"', '"spa03-1991-v2"')
    assert c["replanned"] is True and c["issues"] == []
    saved = json.loads((w.gdo / "plan-1991.json").read_text(encoding="utf-8"))
    assert saved["products"]["spa03"]["head"]["etag"] == '"spa03-1991-v2"'
    done = {e["product"]: e for e in w.events(bf, "extract_done")}
    assert done["spa03"]["etag"] == '"spa03-1991-v2"' and res["status"] == "complete"


def test_a_file_renamed_by_the_provider_is_re_planned(tmp_path):
    w = World(tmp_path, [2026])
    w.files[_name("spc03", 2026, "1021")] = w.files.pop(_name("spc03", 2026))
    w.write_plan(w.plan(2026))
    # the current-year file grows: the next dekad is published under a new name
    del w.files[_name("spc03", 2026, "1021")]
    w.files[_name("spc03", 2026, "1101")] = '"spc03-2026-v2"'
    bf = w.backfill([2026])
    res = bf.run()
    c = w.events(bf, "file_changed")[0]
    assert (c["stage"], c["head_status"], c["new_file"]) == ("head", 404, _name("spc03", 2026, "1101"))
    assert w.calls == [(2026, "spc03"), (2026, "spa03")]
    assert w.events(bf, "extract_done")[0]["etag"] == '"spc03-2026-v2"' and res["status"] == "complete"


def test_an_extracted_file_revised_by_the_provider_is_reported_not_re_extracted(tmp_path):
    w = World(tmp_path, [1991])
    w.backfill([1991]).run()
    w.calls.clear()
    w.files[_name("spa03", 1991)] = '"spa03-1991-v2"'  # rewritten after the extraction (DEC-35 is open)
    bf = w.backfill([1991])
    res = bf.run()
    assert w.calls == [] and w.replans == []
    skip = {e["product"]: e for e in w.events(bf, "skip")}
    assert skip["spa03"]["revised"] is True and skip["spa03"]["head_etag"] == '"spa03-1991-v2"'
    assert skip["spa03"]["etag"] == '"spa03-1991-v1"' and "DEC-35" in skip["spa03"]["reason"]
    assert "revised" not in skip["spc03"]
    assert res["status"] == "complete" and res["revised"] == 1 and res["skipped"] == 2


def test_reextract_revised_keeps_both_versions_and_records_the_difference(tmp_path):
    w = World(tmp_path, [1991])
    w.backfill([1991]).run()
    old = extract.original_path("spa03", _name("spa03", 1991), '"spa03-1991-v1"', gdo_dir=w.gdo)
    w.calls.clear()
    w.files[_name("spa03", 1991)] = '"spa03-1991-v2"'
    bf = w.backfill([1991], reextract_revised=True)
    res = bf.run()
    assert w.replans == [1991] and w.calls == [(1991, "spa03")]
    new = extract.original_path("spa03", _name("spa03", 1991), '"spa03-1991-v2"', gdo_dir=w.gdo)
    assert old.exists() and new.exists()  # append-only: the earlier version stays
    sel = fetchlog.select_inputs(1991, gdo_dir=w.gdo, repo_root=w.root)
    assert sel.paths["spa03"] == new  # build now uses the newest verified extraction (D2)
    rev = [json.loads(line) for line in (w.gdo / "revisions.jsonl").read_text(encoding="utf-8").splitlines()]
    assert len(rev) == 1
    r = rev[0]
    assert (r["product"], r["year"], r["old"]["source_etag"], r["new"]["source_etag"]) == (
        "spa03", 1991, '"spa03-1991-v1"', '"spa03-1991-v2"')
    assert (r["identical"], r["cells_changed"], r["max_abs_diff"], r["dates_compared"]) == (False, 1, 0.25, 1)
    assert w.events(bf, "extract_done")[0]["revision"]["identical"] is False
    assert res["status"] == "complete" and res["revised"] == 0


def test_a_corrupted_re_extraction_is_an_error_not_a_revision(tmp_path):
    w = World(tmp_path, [1991])
    w.backfill([1991]).run()
    w.files[_name("spa03", 1991)] = '"spa03-1991-v2"'
    w.backfill([1991], reextract_revised=True).run()
    new = extract.original_path("spa03", _name("spa03", 1991), '"spa03-1991-v2"', gdo_dir=w.gdo)
    new.write_bytes(b"corrupted")
    w.calls.clear()
    bf = w.backfill([1991])
    res = bf.run()
    assert w.calls == [] and new.read_bytes() == b"corrupted"
    errors = w.events(bf, "error")
    assert len(errors) == 1 and errors[0]["product"] == "spa03" and "sha256" in errors[0]["error"]
    assert not [e for e in w.events(bf, "skip") if e.get("revised")]
    assert res["status"] == "errors" and res["revised"] == 0


def test_an_extraction_missing_from_fetch_log_is_reported_as_a_cut_write(tmp_path):
    w = World(tmp_path, [1991])
    w.backfill([1991]).run()
    log = fetchlog.log_path(w.gdo)
    first = log.read_text(encoding="utf-8").splitlines()[0]
    log.write_text(first + "\n", encoding="utf-8")  # the spa03 file was written, its entry never logged
    bf = w.backfill([1991])
    res = bf.run()
    errors = w.events(bf, "error")
    assert len(errors) == 1 and errors[0]["product"] == "spa03" and "no entry" in errors[0]["error"]
    assert res["status"] == "errors"
    orphan = extract.original_path("spa03", _name("spa03", 1991), '"spa03-1991-v1"', gdo_dir=w.gdo)
    assert orphan.name in errors[0]["error"] and "owner" in errors[0]["error"]
    assert "fetch_log" in errors[0]["error"] and "move" in errors[0]["error"]


def test_bytes_read_before_a_failure_count_toward_the_budget(tmp_path):
    w = World(tmp_path, [1991])
    err = rangeio.FileChangedError("ETag changed during read")
    err.transferred = {"bytes": 5_000_000, "requests": 12}
    w.fail[(1991, "spc03")] = [err]
    res = w.backfill([1991]).run()
    assert res["status"] == "complete"  # the retry at the end succeeded
    assert (res["bytes"], res["requests"]) == (5_000_000 + 2 * w.bytes_per_file, 12 + 2 * 37)


def test_a_new_plan_with_issues_blocks_the_year(tmp_path):
    w = World(tmp_path, [1991])
    w.files[_name("spc03", 1991)] = '"spc03-1991-v2"'
    plan = w.plan

    def plan_with_issue(year):
        p = plan(year)
        p["issues"] = ["spc03: grid 0.1 != expected 0.05"]
        return p

    w.plan = plan_with_issue
    bf = w.backfill([1991])
    res = bf.run()
    assert w.calls == []
    errors = w.events(bf, "error")
    assert [e["product"] for e in errors] == ["spc03", "spa03"] and "grid" in errors[0]["error"]
    assert res["status"] == "errors"


def test_a_file_that_changes_during_the_read_is_retried_at_the_end_at_most_twice(tmp_path):
    w = World(tmp_path, [1991, 1992])
    w.fail[(1991, "spc03")] = [rangeio.FileChangedError("ETag changed during read")] * 3
    bf = w.backfill([1991, 1992])
    res = bf.run()
    assert w.calls == ALL4 + [(1991, "spc03"), (1991, "spc03")]
    assert [e["attempt"] for e in w.events(bf, "retry") if e["scope"] == "file"] == [1, 2]
    assert [e["stage"] for e in w.events(bf, "file_changed")] == ["read"] * 3
    errors = w.events(bf, "error")
    assert len(errors) == 1 and (errors[0]["year"], errors[0]["product"]) == (1991, "spc03")
    assert res["status"] == "errors" and res["done"] == 3


def test_a_file_changed_once_succeeds_on_the_retry(tmp_path):
    w = World(tmp_path, [1991])
    w.fail[(1991, "spc03")] = [rangeio.FileChangedError("ETag changed during read")]
    res = w.backfill([1991]).run()
    assert w.calls == [(1991, "spc03"), (1991, "spa03"), (1991, "spc03")]
    assert res["status"] == "complete" and res["done"] == 2


def test_stops_cleanly_before_a_file_that_could_exceed_max_gb(tmp_path):
    w = World(tmp_path, [1991, 1992, 1993], bytes_per_file=300_000_000)
    bf = w.backfill([1991, 1992, 1993], max_gb=1.0)
    res = bf.run()
    # the plan estimates 151 MB per file: 0.9 GB used + 0.151 GB could exceed 1 GB
    assert w.calls == ALL4[:3]
    stop = w.events(bf, "budget_stop")
    assert len(stop) == 1 and stop[0]["reason"] == "max_gb"
    assert res["status"] == "stopped" and res["stop_reason"] == "max_gb" and res["bytes"] <= 1e9


def test_stops_cleanly_at_max_minutes(tmp_path):
    w = World(tmp_path, [1991, 1992], seconds_per_file=360.0)
    bf = w.backfill([1991, 1992], max_minutes=10, file_pause_s=0.0)
    res = bf.run()
    assert w.calls == ALL4[:2]
    assert w.events(bf, "budget_stop")[0]["reason"] == "max_minutes" and res["stop_reason"] == "max_minutes"


def test_ctrl_c_stops_after_the_current_file(tmp_path):
    w = World(tmp_path, [1991, 1992])
    bf = w.backfill([1991, 1992])
    w.on_extract = lambda year, pid: bf.request_stop() if (year, pid) == (1991, "spa03") else None
    res = bf.run()
    assert w.calls == ALL4[:2]
    assert [e["product"] for e in w.events(bf, "extract_done")] == ["spc03", "spa03"]
    assert w.events(bf, "budget_stop")[0]["reason"] == "interrupt"
    assert res["status"] == "stopped" and res["stop_reason"] == "interrupt"


def test_a_forbidden_answer_stops_the_whole_run(tmp_path):
    w = World(tmp_path, [1991, 1992])
    w.fail[(1991, "spa03")] = [rangeio.HttpStatusError("https://provider.invalid/x", 403)]
    bf = w.backfill([1991, 1992])
    res = bf.run()
    assert w.calls == ALL4[:2]
    assert w.events(bf, "error")[0]["fatal"] is True
    assert res["status"] == "stopped" and res["stop_reason"] == "fatal_error"


def test_refuses_to_start_without_a_clean_plan_for_every_year(tmp_path):
    w = World(tmp_path, [1991, 1992])
    (w.gdo / "plan-1992.json").unlink()
    with pytest.raises(backfill.BackfillError, match="1992"):
        w.backfill([1991, 1992]).run()
    p = w.plan(1992)
    p["issues"] = ["spa03: no Accept-Ranges"]
    w.write_plan(p)
    with pytest.raises(backfill.BackfillError, match="no Accept-Ranges"):
        w.backfill([1991, 1992]).run()
    p = w.plan(1992)
    p["products"]["spa03"]["netcdf"]["global_attributes"]["09_LICENSE"] = "Another licence"
    w.write_plan(p)
    with pytest.raises(backfill.BackfillError, match="licence"):
        w.backfill([1991, 1992]).run()
    assert w.heads == [] and w.calls == []


def test_two_fetches_cannot_run_at_once(tmp_path):
    w = World(tmp_path, [1991])
    with backfill.FetchLock(w.lock):
        with pytest.raises(backfill.LockHeldError):
            w.backfill([1991]).run()
    assert w.heads == []
    assert w.backfill([1991]).run()["status"] == "complete"


def test_the_lock_is_exclusive_across_processes(tmp_path):
    lock = tmp_path / "run" / "fetch.lock"
    code = textwrap.dedent("""
        import sys
        from gci_engine import backfill
        try:
            with backfill.FetchLock(sys.argv[1]):
                print("acquired")
        except backfill.LockHeldError:
            print("held")
    """)
    env = {**os.environ, "PYTHONPATH": str(Path(backfill.__file__).resolve().parents[1])}

    def other_process() -> str:
        r = subprocess.run([sys.executable, "-c", code, str(lock)], capture_output=True, text=True, env=env,
                           timeout=120)
        assert r.returncode == 0, r.stderr
        return r.stdout.strip()

    with backfill.FetchLock(lock):
        assert other_process() == "held"
    assert other_process() == "acquired"


def test_check_revisions_compares_with_the_extraction_and_downloads_nothing(tmp_path):
    w = World(tmp_path, [1991])
    w.backfill([1991]).run()
    w.calls.clear()
    w.heads.clear()
    w.files[_name("spa03", 1991)] = '"spa03-1991-v2"'
    rep = backfill.check_revisions([1991], gdo_dir=w.gdo, repo_root=w.root, lock_path=w.lock, head=w.head,
                                   pacer=rangeio.Pacer(0.0, clock=w.clock, sleep=w.sleep), log=lambda *a: None)
    assert w.calls == [] and len(w.heads) == 2
    rows = {r["product"]: r for r in rep["files"]}
    assert rows["spa03"]["status"] == "changed" and rows["spa03"]["extracted_etag"] == '"spa03-1991-v1"'
    assert rows["spa03"]["current_etag"] == '"spa03-1991-v2"' and rows["spc03"]["status"] == "unchanged"
    assert (rep["changed"], rep["missing"], rep["errors"]) == (1, 0, 0)


def test_end_to_end_with_the_real_extractor_on_a_local_server(tmp_path, range_server, provider_h5):
    data, values = provider_h5("spa03", 1991)
    name = "spa03_m_gdo_19910101_19910121_t.nc"
    range_server.put(f"/{name}", data, '"6e7a9cb-662add356a965"')
    url = range_server.url(f"/{name}")
    gdo = tmp_path / "data" / "original" / "gdo"
    gdo.mkdir(parents=True)
    pacer = rangeio.Pacer(0.0)
    plan = {"year": 1991, "issues": [], "products": {"spa03": {
        "file": name, "url": url, "head": rangeio.head(url, pacer=pacer),
        "netcdf": {"global_attributes": {"09_LICENSE": "Creative Commons Attribution v4"}},
        "estimated_transfer_mb": 1.0}}}
    (gdo / "plan-1991.json").write_text(json.dumps(plan), encoding="utf-8")

    def run():
        bf = Backfill([1991], FetchSettings(file_pause_s=0.0), gdo_dir=gdo, repo_root=tmp_path,
                      lock_path=tmp_path / "run" / "fetch.lock", pacer=pacer, log=lambda *a: None)
        return bf, bf.run()

    bf, res = run()
    assert res["status"] == "complete" and res["done"] == 1
    sel = fetchlog.select_inputs(1991, gdo_dir=gdo, repo_root=tmp_path)
    ex = extract.read_extraction(sel.paths["spa03"])
    win = config.HND_WINDOW
    lat = np.round(19.875 - 0.25 * np.arange(40), 6)
    lon = np.round(-91.875 + 0.25 * np.arange(48), 6)
    i = np.where((lat >= win["minlat"]) & (lat <= win["maxlat"]))[0]
    j = np.where((lon >= win["minlon"]) & (lon <= win["maxlon"]))[0]
    assert np.array_equal(ex["data"], values[:, 0, i.min():i.max() + 1, j.min():j.max() + 1], equal_nan=True)
    assert ex["attrs"]["source_etag"] == '"6e7a9cb-662add356a965"'
    assert ex["dates"] == ["1991-01-01", "1991-01-11", "1991-01-21"]
    done = World.events(bf, "extract_done")[0]
    assert done["bytes"] == ex["attrs"]["bytes_transferred"] > 0
    assert done["sha256"] == sel.entries["spa03"]["sha256"]
    gets = len(range_server.requests("GET"))
    _, res2 = run()
    assert res2["status"] == "complete" and res2["skipped"] == 1
    assert len(range_server.requests("GET")) == gets  # HEAD only: nothing is downloaded again


# --- review fixes: per-file errors, run log, corrupt plan, budget smaller than a file ---------------

@pytest.mark.parametrize("exc", [IndexError("list index out of range"), TypeError("odd"), AttributeError("odd")])
def test_an_unexpected_exception_in_one_file_is_a_per_file_error_and_the_run_continues(tmp_path, exc):
    w = World(tmp_path, [1991])
    w.fail[(1991, "spc03")] = [exc]
    bf = w.backfill([1991])
    res = bf.run()
    assert res["status"] == "errors" and (res["failed"], res["done"]) == (1, 1)
    assert w.calls == [(1991, "spc03"), (1991, "spa03")]  # the next file was still fetched
    err = w.events(bf, "error")[0]
    assert err["product"] == "spc03" and type(exc).__name__ in err["error"] and str(exc) in err["error"]
    assert err["fatal"] is False


def test_an_unexpected_exception_in_head_is_a_per_file_error(tmp_path):
    w = World(tmp_path, [1991])
    real = w.head

    def head(url, **kw):
        if "spc03" in url:
            raise TypeError("odd header")
        return real(url, **kw)

    bf = w.backfill([1991])
    bf._head = head
    res = bf.run()
    assert res["status"] == "errors" and res["failed"] == 1 and res["done"] == 1
    assert "TypeError" in w.events(bf, "error")[0]["error"]


def test_an_unexpected_exception_in_replan_is_a_per_file_error(tmp_path):
    w = World(tmp_path, [1991])
    w.files[_name("spa03", 1991)] = '"spa03-1991-v2"'

    def replan(year):
        raise AttributeError("odd plan")

    bf = w.backfill([1991])
    bf.replan = replan
    res = bf.run()
    assert res["failed"] == 1 and res["done"] == 1 and "AttributeError" in w.events(bf, "error")[0]["error"]


@pytest.mark.parametrize("exc", [KeyboardInterrupt, SystemExit])
def test_keyboard_interrupt_and_system_exit_still_propagate(tmp_path, exc):
    w = World(tmp_path, [1991])
    w.fail[(1991, "spc03")] = [exc()]
    bf = w.backfill([1991])
    with pytest.raises(exc):
        bf.run()
    assert w.events(bf, "run_end")[-1]["status"] == "aborted"


def test_a_console_that_cannot_print_does_not_stop_the_run(tmp_path):
    w = World(tmp_path, [1991])
    bf = w.backfill([1991])

    def broken_pipe(*a):
        raise BrokenPipeError("detached")

    bf.log = broken_pipe
    res = bf.run()
    assert res["status"] == "complete" and res["done"] == 2
    assert [e["event"] for e in w.events(bf)].count("extract_done") == 2  # every event reached the run log


def test_a_run_log_that_cannot_be_written_stops_the_run_with_a_clear_error(tmp_path, monkeypatch):
    w = World(tmp_path, [1991])
    bf = w.backfill([1991])
    real = fetchlog.append_jsonl

    def append(path, record):
        if record.get("event") == "extract_done":
            raise OSError("disk full")
        return real(path, record)

    monkeypatch.setattr(backfill.fetchlog, "append_jsonl", append)
    with pytest.raises(backfill.RunLogError) as e:
        bf.run()
    assert str(bf.run_log_path) in str(e.value) and "disk full" in str(e.value)
    assert w.calls == [(1991, "spc03")]  # nothing else was fetched after the log failed


def test_a_corrupt_plan_file_is_named_not_a_traceback(tmp_path):
    w = World(tmp_path, [1991, 1992])
    (w.gdo / "plan-1992.json").write_text('{"year": 1992, "prod', encoding="utf-8")  # cut by a crash
    with pytest.raises(backfill.BackfillError, match=r"plan-1992\.json"):
        w.backfill([1991, 1992]).run()
    assert w.heads == [] and w.calls == []


def test_a_budget_smaller_than_the_next_file_stops_with_its_own_reason(tmp_path):
    w = World(tmp_path, [1991])
    bf = w.backfill([1991], max_gb=0.1)  # 0.1 GB < the 151 MB estimate of one file
    res = bf.run()
    assert res["status"] == "stopped" and res["stop_reason"] == "max_gb_too_small" and w.calls == []
    assert res["stop_info"]["limit_gb"] == 0.1 and res["stop_info"]["next_file_estimate_bytes"] == 151_000_000
    assert w.events(bf, "budget_stop")[0]["reason"] == "max_gb_too_small"


def test_a_budget_that_only_the_used_bytes_exhaust_is_still_a_plain_max_gb_stop(tmp_path):
    w = World(tmp_path, [1991, 1992], bytes_per_file=300_000_000)
    res = w.backfill([1991, 1992], max_gb=0.5).run()
    assert res["stop_reason"] == "max_gb" and res["done"] >= 1


def test_a_budget_smaller_than_the_next_file_after_progress_reports_what_was_done(tmp_path):
    w = World(tmp_path, [1991])
    plan = w.plan(1991)
    plan["products"]["spa03"]["estimated_transfer_mb"] = 500.0  # bigger than the 0.3 GB limit
    w.write_plan(plan)
    res = w.backfill([1991], max_gb=0.3).run()
    assert res["stop_reason"] == "max_gb_too_small" and res["done"] == 1 and w.calls == [(1991, "spc03")]


def test_a_failing_run_end_does_not_mask_a_keyboard_interrupt(tmp_path, monkeypatch, capsys):
    w = World(tmp_path, [1991])
    w.fail[(1991, "spc03")] = [KeyboardInterrupt()]
    real = fetchlog.append_jsonl

    def append(path, record):
        if record.get("event") == "run_end":
            raise OSError("disk full")
        return real(path, record)

    monkeypatch.setattr(backfill.fetchlog, "append_jsonl", append)
    with pytest.raises(KeyboardInterrupt):
        w.backfill([1991]).run()
    assert "disk full" in capsys.readouterr().err


def test_a_failing_run_end_without_another_exception_still_raises(tmp_path, monkeypatch):
    w = World(tmp_path, [1991])
    real = fetchlog.append_jsonl

    def append(path, record):
        if record.get("event") == "run_end":
            raise OSError("disk full")
        return real(path, record)

    monkeypatch.setattr(backfill.fetchlog, "append_jsonl", append)
    with pytest.raises(backfill.RunLogError, match="disk full"):
        w.backfill([1991]).run()
