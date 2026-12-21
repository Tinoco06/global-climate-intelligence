"""Validation and guards: allow-list and soil-moisture guard (ADR-0008), dekad sequence,
value ranges, checksums, and golden values from the audit (docs/10 §5)."""
from __future__ import annotations

import datetime as dt
import hashlib
import json
from pathlib import Path

import numpy as np

from . import compendium, config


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
    """Every file of the manifest exists, has its recorded size and SHA-256, and nothing else is in the package;
    in a 2.x package every product and year of the catalog has its stats and values file."""
    man = json.loads((pkg / "manifest.json").read_text(encoding="utf-8"))
    listed = set()
    root = pkg.resolve()
    for f in man["files"]:
        p = (pkg / f["path"]).resolve()
        if root not in p.parents:
            raise GuardError(f"path outside the package: {f['path']}")
        data = p.read_bytes()
        if hashlib.sha256(data).hexdigest() != f["sha256"] or ("bytes" in f and len(data) != f["bytes"]):
            raise GuardError(f"checksum mismatch: {f['path']}")
        listed.add(f["path"])
    present = {p.relative_to(pkg).as_posix() for p in pkg.rglob("*") if p.is_file()} - {"manifest.json"}
    if present != listed:
        raise GuardError(f"files not listed in manifest: {sorted(present - listed)}; missing: {sorted(listed - present)}")
    if str(man.get("schema_version", "")).startswith("2."):
        cat = json.loads((pkg / "catalog.json").read_text(encoding="utf-8"))
        if cat["years"] != man["years"]:
            raise GuardError("catalog and manifest list different years")
        for prod in cat["products"]:
            for y in cat["years"]:
                for kind in ("stats", "values"):
                    rel = f"{kind}/{prod['id']}_{y}.json"
                    if rel not in listed:
                        raise GuardError(f"{rel} is not in the manifest")
        verify_compendium(pkg, cat)
        verify_enso(pkg, cat)


def verify_enso(pkg: Path, cat: dict) -> None:
    """The ENSO file (ADR-0025) exists exactly when the catalog says so, and its episodes, current episode and
    analogs are what its own seasons give under the rule."""
    from . import enso

    section = cat.get("enso") or {"status": "not_available"}
    present = sorted(p.relative_to(pkg).as_posix() for p in (pkg / "enso").glob("*")) if (pkg / "enso").exists() else []
    named = [section["file"]] if section["status"] == "available" else []
    if present != named:
        raise GuardError(f"enso files {present} differ from the catalog's {named}")
    if not named:
        return
    f = json.loads((pkg / section["file"]).read_text(encoding="utf-8"))
    expected = enso.derive(f["seasons"], cat["years"])
    if any(f[k] != expected[k] for k in ("episodes", "current", "analogs")) or f["rule"] != enso.RULE:
        raise GuardError(f"{section['file']} does not match its own seasons under the rule")
    if section["analogs"] != [a["label"] for a in expected["analogs"]] or section["current"] != expected["current"]:
        raise GuardError("the catalog's enso section does not match enso/roni.json")


def verify_compendium(pkg: Path, cat: dict) -> None:
    """The compendium files (ADR-0024) are exactly what the package's own stats files give, and only the products
    the catalog names have one."""
    section = cat.get("compendium") or {"status": "not_available"}
    named = {p["file"] for p in section.get("products", [])} if section["status"] == "available" else set()
    present = {p.relative_to(pkg).as_posix() for p in (pkg / "compendium").glob("*")} if (pkg / "compendium").exists() else set()
    if present != named:
        raise GuardError(f"compendium files {sorted(present)} differ from the catalog's {sorted(named)}")
    statuses = {p["id"]: {y["year"]: y["status"] for y in p["coverage"]["years"]} for p in cat["products"]}
    for entry in section.get("products", []):
        pid = entry["id"]
        means = {y: compendium.means_of(json.loads((pkg / "stats" / f"{pid}_{y}.json").read_text(encoding="utf-8")))
                 for y in cat["years"]}
        expected = compendium.build(pid, means, statuses[pid])
        stored = json.loads((pkg / entry["file"]).read_text(encoding="utf-8"))
        if expected != stored or entry["reference_years"] != stored["reference_years"]:
            raise GuardError(f"{entry['file']} does not match the statistics of the package")


# Golden values from the audit (docs/10 §5; Natural Earth boundary, M3), valid only for these ETags.
GOLDENS = {
    "spc03": {"etag": '"1c934312-662c1104bd37b"', "date": "2026-10-21", "mean": -1.0854258641263987},
    "spa03": {"etag": '"67dfb61-662bf100e9b13"', "date": "2026-10-21", "mean": -0.653922215134627},
}
GOLDEN_TOL = 0.0005


def check_goldens(pkg: Path) -> list[str]:
    """Compare the national M3 mean on 2026-10-21 with the audit, only if the ETag is unchanged. Packages
    without 2026 have nothing to compare (their past years are checked by `crosscheck`)."""
    cat = json.loads((pkg / "catalog.json").read_text(encoding="utf-8"))
    report = []
    for prod in cat["products"]:
        g = GOLDENS.get(prod["id"])
        if g is None or cat.get("synthetic"):
            continue
        year = int(g["date"][:4])
        src = next((s for s in prod["sources"] if s["year"] == year), None)
        if src is None:
            continue
        if src.get("etag") != g["etag"]:
            report.append(f"{prod['id']}: ETag changed ({src.get('etag')}); golden not applicable — discrepancy not evaluated")
            continue
        st = json.loads((pkg / "stats" / f"{prod['id']}_{year}.json").read_text(encoding="utf-8"))
        rec = next(r for r in st["regions"]["HN"]["records"] if r["date"] == g["date"])
        diff = abs(rec["mean"] - g["mean"])
        status = "OK" if diff <= GOLDEN_TOL else "FAIL"
        report.append(f"{prod['id']} {g['date']}: mean={rec['mean']:.6f} golden={g['mean']:.6f} |diff|={diff:.2e} {status}")
    return report
