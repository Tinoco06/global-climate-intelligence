"""Local difference between two extractions of the same provider file (design note 2026-12-17, D10
and DEC-35).

A new ETag shows that the provider rewrote a file; it does not prove that the values changed. When
the owner orders a re-extraction (`fetch --reextract-revised`), both extractions stay in
data/original (append-only, ADR-0006) and one line per pair is appended to revisions.jsonl: the
dekads compared, the cells that changed, the largest absolute difference and `identical`. Values
are compared verbatim, as stored; the fill value and non-finite values count as missing data.
"""
from __future__ import annotations

import datetime as dt
from pathlib import Path

import numpy as np

from . import config, extract, fetchlog

LOG_NAME = "revisions.jsonl"
NOTE = ("Local difference between two partial extractions (Honduras window) of the same provider file, "
        "values compared verbatim. It says nothing about the rest of the file. A new ETag alone does not "
        "prove that values changed (design note D10).")
_IDENTITY = ("source_etag", "source_last_modified", "source_file_bytes", "retrieved_utc")
_ENCODING = ("fill_value", "scale_factor", "add_offset")


def _same_number(a, b) -> bool:
    if a is None or b is None:
        return a is b
    a, b = float(a), float(b)
    return a == b or (np.isnan(a) and np.isnan(b))


def _missing(x: np.ndarray, fill) -> np.ndarray:
    m = ~np.isfinite(x)
    if fill is not None and np.isfinite(float(fill)):
        m |= x == float(fill)
    return m


def diff(old: dict, new: dict) -> dict:
    """Compare two `extract.read_extraction()` results on the dekads they share."""
    only_old = sorted(set(old["dates"]) - set(new["dates"]))
    only_new = sorted(set(new["dates"]) - set(old["dates"]))
    grid_equal = (old["lat"].shape == new["lat"].shape and old["lon"].shape == new["lon"].shape
                  and np.array_equal(old["lat"], new["lat"]) and np.array_equal(old["lon"], new["lon"]))
    encoding_changed = [k for k in _ENCODING if not _same_number(old["attrs"].get(k), new["attrs"].get(k))]
    common = [d for d in old["dates"] if d in set(new["dates"])]
    out = {"dates_compared": len(common), "dates_only_old": only_old, "dates_only_new": only_new,
           "grid_equal": grid_equal, "encoding_changed": encoding_changed, "cells_compared": 0,
           "cells_changed": None, "cells_missing_changed": None, "max_abs_diff": None}
    if grid_equal and common:
        i_old = {d: i for i, d in enumerate(old["dates"])}
        i_new = {d: i for i, d in enumerate(new["dates"])}
        a = np.asarray(old["data"], dtype="f8")[[i_old[d] for d in common]]
        b = np.asarray(new["data"], dtype="f8")[[i_new[d] for d in common]]
        ma, mb = _missing(a, old["attrs"].get("fill_value")), _missing(b, new["attrs"].get("fill_value"))
        both = ~ma & ~mb
        delta = np.abs(a[both] - b[both])
        missing_changed = int((ma != mb).sum())
        out.update(cells_compared=int(a.size), cells_changed=int((delta > 0).sum()) + missing_changed,
                   cells_missing_changed=missing_changed, max_abs_diff=float(delta.max()) if delta.size else None)
    out["identical"] = bool(grid_equal and not encoding_changed and not only_old and not only_new
                            and out["cells_changed"] == 0)
    return out


def _rel(path: Path, repo_root) -> str:
    try:
        return Path(path).relative_to(Path(repo_root)).as_posix()
    except ValueError:
        return str(path)


def record(*, product: str, year: int, source_filename: str, old: tuple[Path, str], new: tuple[Path, str],
           run_id: str | None = None, repo_root=None) -> dict:
    """The revisions.jsonl line for two extractions given as (path, sha256). If they cannot be read,
    the line says why and `identical` is None."""
    root = Path(repo_root) if repo_root is not None else config.REPO_ROOT
    rec = {"utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"), "run_id": run_id,
           "product": product, "year": year, "source_filename": source_filename,
           "old": {"path": _rel(old[0], root), "sha256": old[1]},
           "new": {"path": _rel(new[0], root), "sha256": new[1]}}
    read = {}
    for side, (path, _) in (("old", old), ("new", new)):
        try:
            read[side] = extract.read_extraction(Path(path))
        except (OSError, KeyError, ValueError) as e:
            return {**rec, "identical": None, "note": NOTE,
                    "error": f"cannot read the {side} extraction {Path(path).name}: {type(e).__name__}: {e}"}
    a, b = read["old"], read["new"]
    rec["old"].update({k: a["attrs"].get(k) for k in _IDENTITY})
    rec["new"].update({k: b["attrs"].get(k) for k in _IDENTITY})
    try:
        return {**rec, **diff(a, b), "note": NOTE}
    except (ValueError, TypeError, IndexError, KeyError) as e:  # odd attributes or shapes: say so, go on
        return {**rec, "identical": None, "note": NOTE, "error": f"cannot compare: {type(e).__name__}: {e}"}


def append(rec: dict, gdo_dir=None) -> Path:
    return fetchlog.append_jsonl(fetchlog.gdo_path(gdo_dir) / LOG_NAME, rec)
