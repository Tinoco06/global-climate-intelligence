"""fetch_log.jsonl: the append-only record of successful extractions (ADR-0006), and the choice of
build inputs from it (design note 2026-12-17, finding D2).

Per product and year, the input is the most recent retrieval (`retrieved_utc`) whose file exists and
whose SHA-256 still matches the log. File names never order extractions: they contain the ETag,
which starts with the file size in hex, so a later but smaller revision would sort first.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import os
import re
from dataclasses import dataclass, field
from pathlib import Path

from . import config

LOG_NAME = "fetch_log.jsonl"
_FILE_YEAR = re.compile(r"_m_gdo_(\d{4})0101_\d{8}_t\.nc$")


class InputError(RuntimeError):
    """The inputs a package asks for cannot be found or verified."""


@dataclass
class Selection:
    paths: dict[str, Path] = field(default_factory=dict)  # product -> verified extraction
    entries: dict[str, dict] = field(default_factory=dict)  # product -> its fetch_log entry
    problems: list[str] = field(default_factory=list)  # entries skipped, and why
    rejected: dict[str, str] = field(default_factory=dict)  # product -> why its NEWEST entry was refused
    damaged_after: dict[str, list[int]] = field(default_factory=dict)  # product -> damaged lines after its newest valid record
    year: int | None = None
    by_year: dict[tuple[str, int], Path] = field(default_factory=dict)  # (product, year) -> extraction, from a manifest


def gdo_path(gdo_dir=None) -> Path:
    return Path(gdo_dir) if gdo_dir is not None else config.ORIGINAL_DIR / "gdo"


def log_path(gdo_dir=None) -> Path:
    return gdo_path(gdo_dir) / LOG_NAME


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for b in iter(lambda: f.read(1 << 20), b""):
            h.update(b)
    return h.hexdigest()


def append_jsonl(path: Path, record: dict) -> Path:
    """Append one JSON line (UTF-8) and flush it to disk. A last line cut by a crash is closed first,
    so the new record stays readable (the cut line is then reported as damaged, never merged)."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "a+b") as f:
        lead = b""
        if f.seek(0, os.SEEK_END) > 0:
            f.seek(-1, os.SEEK_END)
            lead = b"" if f.read(1) == b"\n" else b"\n"
        f.write(lead + (json.dumps(record, ensure_ascii=False) + "\n").encode("utf-8"))
        f.flush()
        os.fsync(f.fileno())
    return path


def append(entry: dict, gdo_dir=None) -> None:
    append_jsonl(log_path(gdo_dir), entry)


def _parse_line(raw: bytes):
    """(entry, None) for a JSON object, else (None, why it is damaged). Never raises."""
    try:
        e = json.loads(raw.decode("utf-8"))
    except UnicodeDecodeError:
        return None, "not valid UTF-8 (cut inside a character by a crash while appending, or damaged)"
    except json.JSONDecodeError:
        return None, "not valid JSON"
    return (e, None) if isinstance(e, dict) else (None, "not a JSON object")


def _scan(gdo_dir=None) -> tuple[list[tuple[int, dict]], list[tuple[int, str]]]:
    """Valid (line number, entry) pairs and damaged (line number, why) pairs, whatever the position."""
    p = log_path(gdo_dir)
    records: list[tuple[int, dict]] = []
    damaged: list[tuple[int, str]] = []
    if not p.exists():
        return records, damaged
    for n, raw in enumerate(p.read_bytes().split(b"\n"), start=1):
        if not raw.strip():
            continue
        e, why = _parse_line(raw)
        if why is None:
            records.append((n, e))
        else:
            damaged.append((n, why))
    return records, damaged


def _records(gdo_dir=None) -> tuple[list[tuple[int, dict]], list[str]]:
    """(line number, entry) pairs and the problems found while reading (a damaged line is skipped)."""
    records, damaged = _scan(gdo_dir)
    name = log_path(gdo_dir).name
    return records, [f"{name} line {n}: {why}; ignored" for n, why in damaged]


def read_entries(gdo_dir=None) -> tuple[list[dict], list[str]]:
    records, problems = _records(gdo_dir)
    return [e for _, e in records], problems


def entry_year(entry: dict) -> int | None:
    m = _FILE_YEAR.search(str(entry.get("source_filename", "")))
    if m:
        return int(m.group(1))
    dates = entry.get("dates") or []
    return int(str(dates[0])[:4]) if dates else None


def resolve(entry: dict, repo_root=None) -> Path:
    p = Path(str(entry.get("path", "")))
    if p.is_absolute():
        return p
    return (Path(repo_root) if repo_root is not None else config.REPO_ROOT) / p


def _same(a: Path, b: Path) -> bool:
    return os.path.normcase(os.path.abspath(a)) == os.path.normcase(os.path.abspath(b))


def _utc(value) -> dt.datetime | None:
    try:
        t = dt.datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None
    return t if t.tzinfo else t.replace(tzinfo=dt.timezone.utc)


def _newest_verified(records, keep, *, what: str, problems: list[str], digests: dict, repo_root=None,
                     fallback: bool = True, rejected: dict | None = None, key=None):
    """(path, entry) of the newest retrieval accepted by `keep` whose file exists and matches its
    SHA-256, else None. Rejected candidates are explained in `problems`. With `fallback=False` only
    the newest candidate is considered: if it is rejected there is no result and its reason is stored
    in `rejected[key]` (an older entry is another provider revision and must not stand in for it)."""
    candidates = []
    for n, e in records:
        if not keep(e):
            continue
        t = _utc(e.get("retrieved_utc"))
        if t is None:
            problems.append(f"{what}: line {n} has no valid retrieved_utc; ignored")
            continue
        candidates.append((t, n, e))
    for _, n, e in sorted(candidates, key=lambda c: (c[0], c[1]), reverse=True):
        p = resolve(e, repo_root)
        label = f"{what}: {p.name} (retrieved {e.get('retrieved_utc')})"
        reason = None
        if not p.exists():
            reason = f"{label} is missing"
            problems.append(f"{reason}; skipped")
        else:
            digest = digests.get(p) or sha256_file(p)
            digests[p] = digest
            if digest != e.get("sha256"):
                reason = (f"{label}: sha256 {digest[:12]} does not match the logged "
                          f"{str(e.get('sha256'))[:12]}")
                problems.append(f"{reason}; rejected")
        if reason is None:
            return p, e
        if not fallback:
            if rejected is not None:
                rejected[key] = reason
            return None
    return None


def select_inputs(year: int, *, products=None, gdo_dir=None, repo_root=None) -> Selection:
    """The build inputs of one year: for each product, the newest extraction, which must verify (D2).
    If the newest one fails verification the product is listed in `rejected`, never replaced by an
    older extraction (a different provider revision)."""
    records, damaged = _scan(gdo_dir)
    name = log_path(gdo_dir).name
    sel = Selection(problems=[f"{name} line {n}: {why}; ignored" for n, why in damaged], year=year)
    digests: dict[Path, str] = {}
    for pid in list(products or config.PRODUCTS):
        last = max((n for n, e in records if e.get("product_id") == pid), default=0)
        after = [n for n, _ in damaged if n > last]
        if after:  # a damaged line may have been the newest entry of this product: do not guess
            sel.damaged_after[pid] = after
            continue
        found = _newest_verified(records, lambda e, pid=pid: e.get("product_id") == pid and entry_year(e) == year,
                                 what=f"{pid} {year}", problems=sel.problems, digests=digests, repo_root=repo_root,
                                 fallback=False, rejected=sel.rejected, key=pid)
        if found is not None:
            sel.paths[pid], sel.entries[pid] = found
    return sel


def latest_extraction(product: str, source_filename: str, *, gdo_dir=None, repo_root=None):
    """(path, entry) of the newest verified extraction of one provider file, whatever its ETag, else None."""
    records, _ = _records(gdo_dir)
    return _newest_verified(records, lambda e: (e.get("product_id"), e.get("source_filename")) == (
        product, source_filename), what=f"{product} {source_filename}", problems=[], digests={},
        repo_root=repo_root)


def entries_for(path: Path, *, gdo_dir=None, repo_root=None) -> list[dict]:
    """Every fetch_log entry that names this extraction file, oldest first."""
    records, _ = _records(gdo_dir)
    return [e for _, e in records if _same(resolve(e, repo_root), Path(path))]


def verified_entry(path: Path, *, gdo_dir=None, repo_root=None) -> dict | None:
    """The fetch_log entry of an existing extraction whose SHA-256 matches the file, else None."""
    path = Path(path)
    if not path.exists():
        return None
    matching = entries_for(path, gdo_dir=gdo_dir, repo_root=repo_root)
    if not matching:
        return None
    digest = sha256_file(path)
    return next((e for e in reversed(matching) if e.get("sha256") == digest), None)


def inputs_from_manifest(manifest_path, *, gdo_dir=None, repo_root=None) -> Selection:
    """The exact inputs of an earlier package (its manifest's `inputs`), each verified by SHA-256.
    A 1.x manifest has one `year`; in a 2.x manifest every input carries its own `year`."""
    man = json.loads(Path(manifest_path).read_text(encoding="utf-8"))
    top_year, inputs = man.get("year"), man.get("inputs") or []
    if not inputs:
        raise InputError(f"{manifest_path}: the manifest lists no inputs")
    records, problems = _records(gdo_dir)
    sel = Selection(problems=problems, year=top_year)
    found_all: dict[tuple[str, int | None], tuple[Path, dict]] = {}
    for item in inputs:
        pid, sha = item.get("product"), item.get("sha256")
        year = item.get("year", top_year)
        found = None
        for _, e in reversed(records):
            if e.get("product_id") != pid or e.get("sha256") != sha:
                continue
            if year is not None and entry_year(e) != year:
                continue
            p = resolve(e, repo_root)
            if p.exists() and sha256_file(p) == sha:
                found = (p, e)
                break
        if found is None:
            raise InputError(f"{pid}: no extraction with sha256 {sha} in {LOG_NAME} whose file exists and matches")
        if year is not None:
            sel.by_year[(pid, year)] = found[0]
        found_all[(pid, year)] = found
    if len({y for _, y in found_all}) == 1:  # one year: the same shape as select_inputs
        for (pid, _), (p, e) in found_all.items():
            sel.paths[pid], sel.entries[pid] = p, e
        sel.year = next(iter(found_all))[1]
    return sel
