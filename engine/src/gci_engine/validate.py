"""Validation and guards: allow-list and soil-moisture guard (ADR-0008), dekad sequence,
value ranges, checksums, and golden values from the audit (docs/10 §5)."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path

import numpy as np

from . import config


class GuardError(RuntimeError):
    pass


def guard_product_id(pid: str) -> None:
    if pid not in config.ALLOWED_PRODUCTS:
        raise GuardError(f"product '{pid}' is not in the allow-list {sorted(config.ALLOWED_PRODUCTS)} (ADR-0008)")
    if any(tok in pid.lower() for tok in config.FORBIDDEN_TOKENS):
        raise GuardError(f"product '{pid}' matches a forbidden soil-moisture token (ADR-0008)")


def guard_package(pkg: Path) -> None:
    """Fail if any file name or content of the package refers to a forbidden product."""
    for p in sorted(pkg.rglob("*")):
        if not p.is_file():
            continue
        name = p.name.lower()
        if any(tok in name for tok in config.FORBIDDEN_TOKENS):
            raise GuardError(f"forbidden file in package: {p}")
        text = p.read_text(encoding="utf-8", errors="replace").lower()
        for tok in config.FORBIDDEN_TOKENS:
            if tok in text:
                raise GuardError(f"forbidden token '{tok}' found in {p}")
    cat = json.loads((pkg / "catalog.json").read_text(encoding="utf-8"))
    for prod in cat["products"]:
        guard_product_id(prod["id"])


def check_dekads(dates: list[str], year: int) -> None:
    exp = []
    for m in range(1, 13):
        for d in (1, 11, 21):
            exp.append(dt.date(year, m, d).isoformat())
    if dates != exp[: len(dates)]:
        raise ValueError(f"dekad sequence is not consecutive 1/11/21 from {year}-01-01: {dates[:3]}...")


def check_value_range(vals: np.ndarray, pid: str, lo: float = -10.0, hi: float = 10.0) -> None:
    v = vals[~np.isnan(vals)]
    if v.size == 0:
        raise ValueError(f"{pid}: no valid values")
    if v.min() < lo or v.max() > hi:
        raise ValueError(f"{pid}: values outside [{lo}, {hi}]: min={v.min()} max={v.max()}")


def verify_package(pkg: Path) -> None:
    man = json.loads((pkg / "manifest.json").read_text(encoding="utf-8"))
    listed = set()
    for f in man["files"]:
        p = pkg / f["path"]
        h = hashlib.sha256(p.read_bytes()).hexdigest()
        if h != f["sha256"]:
            raise GuardError(f"checksum mismatch: {f['path']}")
        listed.add(f["path"])
    present = {p.relative_to(pkg).as_posix() for p in pkg.rglob("*") if p.is_file()} - {"manifest.json"}
    if present != listed:
        raise GuardError(f"files not listed in manifest: {sorted(present - listed)}; missing: {sorted(listed - present)}")


# Golden values from the audit (docs/10 §5; Natural Earth boundary, M3), valid only for these ETags.
GOLDENS = {
    "spc03": {"etag": '"1c934312-662c1104bd37b"', "date": "2026-10-21", "mean": -1.0854258641263987},
    "spa03": {"etag": '"67dfb61-662bf100e9b13"', "date": "2026-10-21", "mean": -0.653922215134627},
}
GOLDEN_TOL = 0.0005


def check_goldens(pkg: Path) -> list[str]:
    """Compare the national M3 mean on 2026-10-21 with the audit, only if the ETag is unchanged."""
    cat = json.loads((pkg / "catalog.json").read_text(encoding="utf-8"))
    report = []
    for prod in cat["products"]:
        g = GOLDENS.get(prod["id"])
        if g is None or cat.get("synthetic"):
            continue
        if prod["source"].get("etag") != g["etag"]:
            report.append(f"{prod['id']}: ETag changed ({prod['source'].get('etag')}); golden not applicable — discrepancy not evaluated")
            continue
        st = json.loads((pkg / "stats" / f"{prod['id']}.json").read_text(encoding="utf-8"))
        rec = next(r for r in st["regions"]["HN"]["records"] if r["date"] == g["date"])
        diff = abs(rec["mean"] - g["mean"])
        status = "OK" if diff <= GOLDEN_TOL else "FAIL"
        report.append(f"{prod['id']} {g['date']}: mean={rec['mean']:.6f} golden={g['mean']:.6f} |diff|={diff:.2e} {status}")
    return report
