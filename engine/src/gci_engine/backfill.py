"""Historical download, `fetch --years A-B` (design note 2026-12-17 §3.1, findings D3-D6).

One process at a time (an exclusive OS lock on data/run/fetch.lock) and strictly serial: ascending
year, CHIRPS then ERA5. For each file:

1. HEAD it. A different ETag, or a file gone from its URL, means the provider rewrote or renamed it
   after `plan`: the whole year is planned again (every check re-run) before anything is extracted.
   A new plan with issues blocks the year.
2. Skip it if its extraction (same source file and ETag) exists AND its SHA-256 matches
   fetch_log.jsonl. An existing extraction that does not match is reported and never overwritten
   (data/original is append-only, ADR-0006).
   A file that the provider rewrote AFTER it was extracted (same name, new ETag) is only reported
   (`skip` with `revised`): the policy for provider revisions, DEC-35, awaits the owner. With
   `reextract_revised` (owner's order) it is extracted again; both extractions are kept and their
   local difference is appended to revisions.jsonl.
3. Extract it with the checked ETag pinned (If-Range). A file that changes during the read is retried
   at the end of the run, at most FILE_RETRIES times.

Politeness: a minimum delay between requests, a pause between files, Retry-After honoured (rangeio).
A run stops cleanly between files at --max-gb or --max-minutes or on the first Ctrl-C; 401, 403, 429
or exhausted retries stop it at once. Every step is appended to data/original/gdo/runs/<run_id>.jsonl.
fetch_log.jsonl keeps its format.

`check_revisions()` sends HEAD requests only and compares the answers with the plans and with the
extractions that `build` would use. It downloads nothing.
"""
from __future__ import annotations

import dataclasses
import datetime as dt
import functools
import json
import os
import re
import secrets
import sys
import time
from dataclasses import dataclass
from pathlib import Path

from . import config, fetchlog, rangeio, revisions, sources
from . import extract as _extract

EVENTS = frozenset({"run_start", "head", "skip", "extract_done", "retry", "file_changed", "error",
                    "budget_stop", "run_end"})
BUDGET_REASONS = frozenset({"max_gb", "max_minutes", "interrupt"})
_FATAL_STATUS = frozenset({401, 403, 429})  # the server refuses us: stop instead of trying other files
_GONE_STATUS = frozenset({404, 410})  # renamed or removed since `plan`


class BackfillError(RuntimeError):
    """The run cannot start: a plan is missing, has issues, or the years are heterogeneous."""


class RunLogError(RuntimeError):
    """The run log cannot be written: the run stops, because nothing it did could be recorded."""


class LockHeldError(RuntimeError):
    """Another provider run holds the lock."""


def parse_years(text: str) -> list[int]:
    """'1991-2025' -> [1991, ..., 2025]; '2026' -> [2026]."""
    m = re.fullmatch(r"\s*(\d{4})\s*(?:-\s*(\d{4})\s*)?", str(text))
    if not m:
        raise ValueError(f"expected YEAR or FIRST-LAST (e.g. 1991-2025), got {text!r}")
    first, last = int(m.group(1)), int(m.group(2) or m.group(1))
    if last < first:
        raise ValueError(f"the first year ({first}) is after the last ({last})")
    return list(range(first, last + 1))


# --- exclusive lock ---------------------------------------------------------------------------

def default_lock_path() -> Path:
    return config.RUN_DIR / "fetch.lock"


if os.name == "nt":
    import msvcrt

    def _lock(fd: int) -> None:
        os.lseek(fd, 0, os.SEEK_SET)
        msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)

    def _unlock(fd: int) -> None:
        os.lseek(fd, 0, os.SEEK_SET)
        msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
else:
    import fcntl

    def _lock(fd: int) -> None:
        fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)

    def _unlock(fd: int) -> None:
        fcntl.flock(fd, fcntl.LOCK_UN)


class FetchLock:
    """Exclusive, non-blocking OS lock. The OS releases it if the process dies, so it never goes stale."""

    def __init__(self, path=None):
        self.path = Path(path) if path is not None else default_lock_path()
        self._fd: int | None = None

    def acquire(self) -> "FetchLock":
        self.path.parent.mkdir(parents=True, exist_ok=True)
        fd = os.open(self.path, os.O_RDWR | os.O_CREAT, 0o644)
        try:
            _lock(fd)
        except OSError:
            os.close(fd)
            raise LockHeldError(f"another provider run (plan, fetch or check-revisions) holds {self.path}; "
                                "wait until it ends") from None
        self._fd = fd
        return self

    def release(self) -> None:
        if self._fd is None:
            return
        try:
            _unlock(self._fd)
        finally:
            os.close(self._fd)
            self._fd = None

    def __enter__(self) -> "FetchLock":
        return self.acquire()

    def __exit__(self, *exc) -> None:
        self.release()


# --- run log ----------------------------------------------------------------------------------

def new_run_id() -> str:
    return dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ") + "-" + secrets.token_hex(3)


def _utc_ms() -> str:
    return dt.datetime.now(dt.timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _describe(rec: dict) -> str:
    where = " ".join(str(rec[k]) for k in ("year", "product") if k in rec)
    rest = ", ".join(f"{k}={v}" for k, v in rec.items() if k not in {"utc", "run_id", "event", "year", "product"})
    return f"[{rec['event']}] {where}{': ' if where and rest else ''}{rest}"


class RunLog:
    """Append-only JSON Lines journal of one run. Each event is written (UTF-8) as it happens."""

    def __init__(self, path: Path, run_id: str, echo=print):
        self.path, self.run_id, self.echo = Path(path), run_id, echo

    def event(self, name: str, **fields) -> dict:
        if name not in EVENTS:
            raise ValueError(f"unknown run-log event {name!r}")
        rec = {"utc": _utc_ms(), "run_id": self.run_id, "event": name, **fields}
        try:
            fetchlog.append_jsonl(self.path, rec)
        except OSError as e:
            raise RunLogError(f"cannot write the run log {self.path}: {type(e).__name__}: {e}; the run stops "
                              "here (files already extracted are in fetch_log.jsonl; run the same command again "
                              "once the disk or folder problem is fixed)") from e
        try:
            self.echo(_describe(rec))
        except Exception:  # noqa: BLE001 - the console is only an echo (closed pipe, detached run)
            pass
        return rec


# --- the run ----------------------------------------------------------------------------------

@dataclass(frozen=True)
class FetchSettings:
    max_gb: float | None = None  # decimal GB (10^9 bytes) transferred by this run
    max_minutes: float | None = None
    delay_s: float = config.REQUEST_DELAY_S
    file_pause_s: float = config.FILE_PAUSE_S
    block_bytes: int = config.RANGE_BLOCK_BYTES
    file_retries: int = config.FILE_RETRIES
    reextract_revised: bool = False  # DEC-35 is open: by default a file rewritten after its extraction is reported


class Backfill:
    """`head`, `extract`, `replan`, `sleep`, `clock` and `pacer` can be replaced (tests)."""

    def __init__(self, years, settings: FetchSettings | None = None, *, gdo_dir=None, repo_root=None,
                 lock_path=None, head=None, extract=None, replan=None, sleep=None, clock=None, pacer=None,
                 run_id: str | None = None, log=print):
        self.years = sorted({int(y) for y in years})
        self.settings = settings or FetchSettings()
        self.gdo = fetchlog.gdo_path(gdo_dir)
        self.repo_root = Path(repo_root) if repo_root is not None else config.REPO_ROOT
        self.lock_path = Path(lock_path) if lock_path is not None else default_lock_path()
        self.clock = clock or time.monotonic
        self._sleep = sleep or time.sleep
        self.pacer = pacer or rangeio.Pacer(self.settings.delay_s)
        self._head = head or rangeio.head
        self.extract = extract or functools.partial(_extract.extract_remote, log=log)
        self.replan = replan or (lambda year: sources.plan(year, pacer=self.pacer))
        self.run_id = run_id or new_run_id()
        self.run_log_path = self.gdo / "runs" / f"{self.run_id}.jsonl"
        self.log = log
        self.plans: dict[int, dict] = {}
        self.stats = {"done": 0, "skipped": 0, "revised": 0, "failed": 0, "bytes": 0, "requests": 0}
        self._interrupt = False
        self._stop_reason: str | None = None
        self._stop_info: dict = {}
        self._blocked: dict[int, list[str]] = {}
        self._extracted = False
        self._t0 = 0.0
        self._rl: RunLog | None = None

    @property
    def stop_requested(self) -> bool:
        return self._interrupt

    def request_stop(self, reason: str = "interrupt") -> None:
        """Stop cleanly before the next file (first Ctrl-C)."""
        self._interrupt = True

    def run(self) -> dict:
        with FetchLock(self.lock_path):
            self.plans = self._load_plans()
            self._rl = RunLog(self.run_log_path, self.run_id, echo=self.log)
            self._t0 = self.clock()
            queue = [(y, pid) for y in self.years for pid in config.FETCH_ORDER
                     if pid in (self.plans[y].get("products") or {})]
            self._rl.event("run_start", years=self.years, files=len(queue), order=list(config.FETCH_ORDER),
                           settings=dataclasses.asdict(self.settings), pid=os.getpid(),
                           engine_version=config.ENGINE_VERSION, lock=str(self.lock_path))
            status = "aborted"
            try:
                self._run_queue(queue)
                status = "stopped" if self._stop_reason else ("errors" if self.stats["failed"] else "complete")
            except BaseException:
                self._end_run(status, in_flight=True)
                raise
            self._end_run(status, in_flight=False)
        return {"status": status, "stop_reason": self._stop_reason, "run_id": self.run_id,
                "run_log": str(self.run_log_path), **({"stop_info": self._stop_info} if self._stop_info else {}),
                **self.stats}

    def _end_run(self, status: str, *, in_flight: bool) -> None:
        """Write run_end. If another exception is already propagating, a run-log failure is only reported
        on stderr so that it cannot mask that exception (e.g. Ctrl-C)."""
        try:
            self._rl.event("run_end", status=status, stop_reason=self._stop_reason, **self.stats,
                           seconds=round(self.clock() - self._t0, 3))
        except RunLogError as e:
            if not in_flight:
                raise
            print(f"run log: {e}", file=sys.stderr)

    def _load_plans(self) -> dict[int, dict]:
        plans, problems = {}, []
        for y in self.years:
            p = sources.plan_path(y, self.gdo)
            if not p.exists():
                problems.append(f"{y}: no plan ({p.name}); run `gci-engine plan` for it first")
                continue
            try:
                plan = json.loads(p.read_text(encoding="utf-8"))
            except ValueError as e:  # includes JSONDecodeError and UnicodeDecodeError
                problems.append(f"{y}: {p.name} is corrupt ({e}); run `gci-engine plan --years {y}` again")
                continue
            if plan.get("issues"):
                problems.append(f"{y}: the plan has issues: {plan['issues']}")
            plans[y] = plan
        if not problems:
            problems = [f"heterogeneous years: {i}" for i in sources.heterogeneity(plans)]
        if problems:
            raise BackfillError("refusing to fetch:\n  " + "\n  ".join(problems))
        return plans

    def _run_queue(self, queue: list[tuple[int, str]]) -> None:
        changed = []
        for item in queue:
            if self._should_stop():
                return
            if self._process(*item) == "changed":
                changed.append(item)
            if self._stop_reason:
                return
        for attempt in range(1, self.settings.file_retries + 1):
            current, changed = changed, []
            for y, pid in current:
                if self._should_stop():
                    return
                self._rl.event("retry", scope="file", year=y, product=pid, attempt=attempt,
                               reason="the file changed while it was read")
                if self._process(y, pid) == "changed":
                    changed.append((y, pid))
                if self._stop_reason:
                    return
        for y, pid in changed:
            self._error(y, pid, f"the file kept changing while it was read; gave up after "
                                f"{self.settings.file_retries} retries")

    def _should_stop(self, next_bytes: float = 0.0) -> bool:
        """Budget and Ctrl-C checks, only ever between files."""
        if self._stop_reason:
            return True
        s, used = self.settings, self.stats["bytes"]
        elapsed = self.clock() - self._t0
        reason, info = None, {}
        if self._interrupt:
            reason = "interrupt"
        elif s.max_minutes is not None and elapsed >= s.max_minutes * 60:
            reason, info = "max_minutes", {"limit_minutes": s.max_minutes}
        elif s.max_gb is not None and (used >= s.max_gb * 1e9 or used + next_bytes > s.max_gb * 1e9):
            reason, info = "max_gb", {"limit_gb": s.max_gb, "next_file_estimate_bytes": int(next_bytes)}
            if next_bytes > s.max_gb * 1e9:  # running the same command again can never make progress
                reason = "max_gb_too_small"
        if reason is None:
            return False
        self._stop_reason, self._stop_info = reason, info
        self._rl.event("budget_stop", reason=reason, bytes=used, elapsed_s=round(elapsed, 3), **info)
        return True

    def _retry_logger(self, year: int, pid: str):
        return lambda info: self._rl.event("retry", scope="request", year=year, product=pid, **info)

    def _error(self, year: int, pid: str, message: str, fatal: bool = False, **extra) -> str:
        self.stats["failed"] += 1
        self._rl.event("error", year=year, product=pid, error=message, fatal=fatal, **extra)
        return "error"

    def _fail(self, year: int, pid: str, exc: Exception, **extra) -> str:
        fatal = isinstance(exc, rangeio.RequestFailedError) or (
            isinstance(exc, rangeio.HttpStatusError) and (exc.status in _FATAL_STATUS or exc.status >= 500))
        self._error(year, pid, f"{type(exc).__name__}: {exc}", fatal=fatal, **extra)
        if fatal:
            self._stop_reason = "fatal_error"
        return "error"

    def _rel(self, path: Path) -> str:
        try:
            return Path(path).relative_to(self.repo_root).as_posix()
        except ValueError:
            return str(path)

    def _process(self, year: int, pid: str) -> str:
        if year in self._blocked:
            return self._error(year, pid, f"year blocked: its new plan has issues: {self._blocked[year]}")
        entry = self.plans[year]["products"][pid]
        plan_etag = (entry.get("head") or {}).get("etag")
        replanned = False
        try:
            hd = self._head(entry["url"], pacer=self.pacer, on_retry=self._retry_logger(year, pid))
        except rangeio.HttpStatusError as e:
            if e.status not in _GONE_STATUS:
                return self._fail(year, pid, e)
            entry = self._replan(year, pid, stage="head", plan_etag=plan_etag, head_status=e.status)
            if entry is None:
                return "error"
            hd, replanned = entry["head"], True
        except Exception as e:  # noqa: BLE001 - one odd file must not abort an unattended run
            return self._fail(year, pid, e)
        else:
            self._rl.event("head", year=year, product=pid, url=entry["url"], etag=hd.get("etag"),
                           plan_etag=plan_etag, content_length=hd.get("content_length"),
                           last_modified=hd.get("last_modified"))
        if _extract.original_path(pid, entry["file"], hd.get("etag"), self.gdo).exists():
            return self._extract_file(year, pid, entry, hd)  # skipped if verified; never overwritten
        try:
            prior = fetchlog.latest_extraction(pid, entry["file"], gdo_dir=self.gdo, repo_root=self.repo_root)
        except Exception as e:  # noqa: BLE001
            return self._fail(year, pid, e)
        if prior is not None and prior[1].get("source_etag") == hd.get("etag"):
            prior = None  # the provider still serves what was extracted: _extract_file skips it
        if prior is not None and not self.settings.reextract_revised:
            return self._keep_revised(year, pid, prior, hd)
        if not replanned and hd.get("etag") != plan_etag:
            entry = self._replan(year, pid, stage="head", plan_etag=plan_etag, head_etag=hd.get("etag"))
            if entry is None:
                return "error"
            hd = entry["head"]
            if prior is not None and prior[1].get("source_filename") != entry["file"]:
                prior = None  # the new plan chose another file: not a revision of the extracted one
        return self._extract_file(year, pid, entry, hd, prior)

    def _extract_failed(self, year: int, pid: str, etag: str | None, e: Exception) -> str:
        """Count what the failed read transferred (--max-gb), then retry it later or report it."""
        sent = getattr(e, "transferred", None) or {}
        self.stats["bytes"] += int(sent.get("bytes") or 0)
        self.stats["requests"] += int(sent.get("requests") or 0)
        extra = {"transferred": sent} if sent else {}
        gone = isinstance(e, rangeio.HttpStatusError) and e.status in _GONE_STATUS
        if isinstance(e, rangeio.FileChangedError) or gone:
            self._rl.event("file_changed", year=year, product=pid, stage="read", plan_etag=etag, error=str(e),
                           **extra)
            return "changed"
        return self._fail(year, pid, e, **extra)

    def _keep_revised(self, year: int, pid: str, prior: tuple[Path, dict], hd: dict) -> str:
        """DEC-35 is open: a file rewritten after its extraction is reported, not extracted again."""
        path, logged = prior
        self.stats["skipped"] += 1
        self.stats["revised"] += 1
        self._rl.event("skip", year=year, product=pid, path=self._rel(path), etag=logged.get("source_etag"),
                       sha256=logged.get("sha256"), revised=True, head_etag=hd.get("etag"),
                       head_content_length=hd.get("content_length"), head_last_modified=hd.get("last_modified"),
                       reason="the provider rewrote the file after its extraction; the extraction is kept and the "
                              "file is not extracted again until the owner decides how to handle provider "
                              "revisions (DEC-35); `fetch --reextract-revised` extracts it again and records the "
                              f"difference in {revisions.LOG_NAME}")
        return "skipped"

    def _revision(self, year: int, pid: str, filename: str, prior: tuple[Path, dict], res) -> dict:
        """Both extractions are kept; their local difference is appended to revisions.jsonl."""
        rec = revisions.record(product=pid, year=year, source_filename=filename,
                               old=(prior[0], prior[1].get("sha256")), new=(res.path, res.sha256),
                               run_id=self.run_id, repo_root=self.repo_root)
        summary = {"previous_etag": prior[1].get("source_etag"), "previous_path": self._rel(prior[0]),
                   **{k: rec[k] for k in ("identical", "dates_compared", "cells_changed", "max_abs_diff", "error")
                      if k in rec}}
        try:
            summary["log"] = self._rel(revisions.append(rec, self.gdo))
        except OSError as e:
            self._error(year, pid, f"{revisions.LOG_NAME} was not written: {e}")
            summary["error"] = str(e)
        return summary

    def _replan(self, year: int, pid: str, **change) -> dict | None:
        """The provider rewrote or renamed the file after `plan`: check the whole year again (D3)."""
        try:
            new = self.replan(year)
        except Exception as e:  # noqa: BLE001 - one odd file must not abort an unattended run
            self._rl.event("file_changed", year=year, product=pid, **change, replanned=False, error=str(e))
            self._fail(year, pid, e)
            return None
        sources.write_plan(new, self.gdo)
        self.stats["bytes"] += sum(int((e.get("netcdf") or {}).get("bytes_for_metadata") or 0)
                                   for e in (new.get("products") or {}).values())
        issues = list(new.get("issues") or []) + sources.heterogeneity({**self.plans, year: new})
        self.plans[year] = new
        entry = (new.get("products") or {}).get(pid) or {}
        self._rl.event("file_changed", year=year, product=pid, **change, replanned=True,
                       new_file=entry.get("file"), new_etag=(entry.get("head") or {}).get("etag"), issues=issues)
        if issues or "url" not in entry:
            self._blocked[year] = issues or [f"{pid}: no file for {year}"]
            self._error(year, pid, f"the new plan of {year} has issues: {self._blocked[year]}")
            return None
        return entry

    def _extract_file(self, year: int, pid: str, entry: dict, hd: dict, prior=None) -> str:
        etag = hd.get("etag")
        out = _extract.original_path(pid, entry["file"], etag, self.gdo)
        if out.exists():
            logged = fetchlog.verified_entry(out, gdo_dir=self.gdo, repo_root=self.repo_root)
            if logged is not None:
                self.stats["skipped"] += 1
                self._rl.event("skip", year=year, product=pid, path=self._rel(out), etag=etag,
                               sha256=logged["sha256"],
                               reason="already extracted: same file and ETag, sha256 matches fetch_log")
                return "skipped"
            why = ("its sha256 matches no fetch_log entry (the file changed after it was logged)"
                   if fetchlog.entries_for(out, gdo_dir=self.gdo, repo_root=self.repo_root) else
                   "fetch_log.jsonl has no entry for it (probably a run cut between writing and logging it)")
            return self._error(year, pid, f"{self._rel(out)} exists but {why}; data/original is append-only, so "
                                          "it is neither skipped nor overwritten: the owner must check it. If it is "
                                          "a complete extraction, its fetch_log.jsonl entry has to be added; to "
                                          "extract the file again, the owner must first move it out of "
                                          "data/original, then run `gci-engine fetch` again")
        estimate = float(entry.get("estimated_transfer_mb") or 0) * 1e6
        if self._should_stop(estimate):
            return "stopped"
        if self._extracted and self.settings.file_pause_s > 0:
            self._sleep(self.settings.file_pause_s)
            if self._should_stop(estimate):
                return "stopped"
        self._extracted = True
        t0 = self.clock()
        try:
            res = self.extract(pid, entry["url"], entry["file"], expected_etag=etag, head_meta=hd,
                               pacer=self.pacer, block=self.settings.block_bytes,
                               on_retry=self._retry_logger(year, pid), gdo_dir=self.gdo, repo_root=self.repo_root)
        except Exception as e:  # noqa: BLE001 - FileChangedError, HttpStatusError, and anything odd in one file
            return self._extract_failed(year, pid, etag, e)
        seconds = round(self.clock() - t0, 3)
        self.stats["done"] += 1
        self.stats["bytes"] += int(res.bytes)
        self.stats["requests"] += int(res.requests)
        extra = {"revision": self._revision(year, pid, entry["file"], prior, res)} if prior is not None else {}
        self._rl.event("extract_done", year=year, product=pid, path=self._rel(res.path), etag=res.etag,
                       bytes=int(res.bytes), requests=int(res.requests), seconds=seconds, sha256=res.sha256, **extra)
        return "done"


# --- revisions --------------------------------------------------------------------------------

def planned_years(gdo_dir=None) -> list[int]:
    gdo = fetchlog.gdo_path(gdo_dir)
    return sorted(int(m.group(1)) for p in gdo.glob("plan-*.json")
                  if (m := re.fullmatch(r"plan-(\d{4})\.json", p.name)))


def _head_row(y: int, pid: str, e: dict, extracted: dict, head, pacer) -> tuple[dict, str | None]:
    """One check-revisions row, and why the check must stop (the server refuses us), if it must."""
    row = {"year": y, "product": pid, "file": e["file"], "url": e["url"],
           "plan_etag": (e.get("head") or {}).get("etag"),
           "extracted_etag": extracted.get("source_etag"), "extracted_path": extracted.get("path")}
    stop = None
    try:
        hd = head(e["url"], pacer=pacer)
    except rangeio.HttpStatusError as err:
        row.update(status="missing" if err.status in _GONE_STATUS else "error", http_status=err.status)
        stop = f"HTTP {err.status}" if err.status in _FATAL_STATUS else None
    except (RuntimeError, OSError, ValueError) as err:
        row.update(status="error", error=f"{type(err).__name__}: {err}")
        stop = str(err) if isinstance(err, rangeio.RequestFailedError) else None
    else:
        reference = row["extracted_etag"] or row["plan_etag"]
        row.update(current_etag=hd.get("etag"), current_size=hd.get("content_length"),
                   current_last_modified=hd.get("last_modified"),
                   changed_since_plan=hd.get("etag") != row["plan_etag"],
                   status="unchanged" if hd.get("etag") == reference else "changed")
    return row, stop


def check_revisions(years=None, *, gdo_dir=None, repo_root=None, lock_path=None, head=None, pacer=None,
                    log=print) -> dict:
    """HEAD each planned file; compare its ETag with the plan and with the extraction that `build`
    would use (D2). Nothing is downloaded. A new ETag shows that the provider rewrote the file; it
    does not prove that the values changed (D10)."""
    gdo = fetchlog.gdo_path(gdo_dir)
    head = head or rangeio.head
    pacer = pacer or rangeio.Pacer()
    years = planned_years(gdo) if years is None else sorted(set(years))
    rows: list[dict] = []
    stopped = None
    with FetchLock(lock_path):
        for y in years:
            if stopped:
                break
            p = sources.plan_path(y, gdo)
            if not p.exists():
                rows.append({"year": y, "product": None, "status": "no_plan"})
                continue
            plan = json.loads(p.read_text(encoding="utf-8"))
            sel = fetchlog.select_inputs(y, gdo_dir=gdo, repo_root=repo_root)
            for pid in config.FETCH_ORDER:
                e = (plan.get("products") or {}).get(pid) or {}
                if "url" not in e:
                    rows.append({"year": y, "product": pid, "status": "no_plan"})
                    continue
                row, stopped = _head_row(y, pid, e, sel.entries.get(pid) or {}, head, pacer)
                rows.append(row)
                log(f"{y} {pid}: {row['status']}  current={row.get('current_etag')}  "
                    f"extracted={row['extracted_etag']}  plan={row['plan_etag']}")
                if stopped:
                    break
    return _write_revision_report(gdo, years, rows, stopped)


def _write_revision_report(gdo: Path, years: list[int], rows: list[dict], stopped: str | None) -> dict:
    count = {k: sum(r["status"] == k for r in rows) for k in ("changed", "missing", "error", "no_plan")}
    report = {"checked_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "years": years,
              "files": rows, "changed": count["changed"], "missing": count["missing"], "errors": count["error"],
              "no_plan": count["no_plan"], "stopped": stopped,
              "note": "HEAD requests only: nothing was downloaded. A new ETag shows that the provider rewrote "
                      "the file; it does not prove that the values changed (design note D10)."}
    out = gdo / f"check-revisions-{dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ')}.json"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, indent=1, ensure_ascii=False), encoding="utf-8")
    report["report_path"] = str(out)
    return report
