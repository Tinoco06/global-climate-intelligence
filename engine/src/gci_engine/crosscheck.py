"""Offline cross-check of past years (ADR-0015 amendment, schema 2.0.0).

A deterministic sample of dekads of years other than 2026 (2026 has the audit goldens) is written as .npz
files in the format of the verbatim validation script `reference/validation-scripts/gci_zonal.py`, that
script is run with `python -I`, and its M3 weighted mean is compared with the mean in the package's
stats files. Passes when |difference| <= 1e-6. No network: the extractions are local. The script is never
modified; its SHA-256 is checked against reference/SHA256SUMS.
"""
from __future__ import annotations

import json
import subprocess
import sys
import tempfile
from pathlib import Path

import numpy as np
from shapely.geometry import mapping

from . import boundaries, config, fetchlog
from .extract import read_extraction, sha256_file

TOLERANCE = 1e-6
SKIP_YEAR = 2026  # covered by the audit goldens (validate.GOLDENS)
SCRIPT = config.REPO_ROOT / "reference" / "validation-scripts" / "gci_zonal.py"
CHECKSUMS = config.REPO_ROOT / "reference" / "SHA256SUMS"
CHECKED_REGIONS = ("HN", "HN-CH")  # Honduras and Choluteca (the demonstration department, ADR-0011)
TIMEOUT_S = 600


class CrosscheckError(RuntimeError):
    pass


def pick_sample(catalog: dict, n: int, skip_year: int = SKIP_YEAR) -> list[tuple[str, int, str]]:
    """N (product, year, date), deterministic: years spread over the package's years (other than `skip_year`),
    products alternating, dekads spread over the year."""
    years = [y for y in catalog["years"] if y != skip_year]
    pids = [p["id"] for p in catalog["products"]]
    dates = {p["id"]: p["temporal"]["dates"] for p in catalog["products"]}
    out = []
    for i in range(n):
        year = years[round(i * (len(years) - 1) / (n - 1))] if n > 1 else years[0]
        pid = pids[i % len(pids)]
        in_year = [d for d in dates[pid] if d.startswith(f"{year}-")]
        out.append((pid, year, in_year[(i * 11 + 5) % len(in_year)]))
    return out


def write_npz(path: Path, ex: dict, pid: str, wanted: list[str]) -> None:
    """The raw (unmasked) slice of the wanted dates, in the layout `gci_zonal.py` reads."""
    idx = [ex["dates"].index(d) for d in wanted]
    a = ex["attrs"]
    fill = a.get("fill_value")
    meta = {"variable": pid, "fill_value": None if fill is None or np.isnan(fill) else float(fill),
            "scale_factor": float(a.get("scale_factor", 1.0)), "add_offset": float(a.get("add_offset", 0.0)),
            "dates_read": wanted}
    np.savez_compressed(path, data=ex["data"][idx], lat=ex["lat"], lon=ex["lon"],
                        days=np.arange(len(idx), dtype="float64"), meta=json.dumps(meta))


def script_is_verbatim(script: Path = SCRIPT, checksums: Path = CHECKSUMS) -> str | None:
    """None when the script's SHA-256 is the recorded one; else the reason it is not."""
    if not script.exists():
        return f"{script} does not exist"
    if not checksums.exists():
        return f"{checksums} does not exist, so the script cannot be checked"
    expected = {line.split(maxsplit=1)[1].strip().removeprefix("./"): line.split()[0]
                for line in checksums.read_text(encoding="utf-8").splitlines() if line.strip()}
    rel = script.relative_to(checksums.parent).as_posix()
    if expected.get(rel) != sha256_file(script):
        return f"{script.name} does not match its SHA-256 in {checksums.name}: it is not the verbatim script"
    return None


def resolve_extractions(pkg: Path) -> dict[tuple[str, int], Path]:
    """The extraction files a package was built from, verified by SHA-256 against its manifest."""
    man = json.loads((pkg / "manifest.json").read_text(encoding="utf-8"))
    if man.get("synthetic"):
        out = {}
        for item in man["inputs"]:
            p = config.SYNTHETIC_DIR / "original" / f"{item['product']}_{item['year']}_SYNTHETIC.h5"
            if not p.exists() or sha256_file(p) != item["sha256"]:
                raise CrosscheckError(f"{p} is missing or differs from the package's input; run `gci-engine "
                                      "synthetic` again")
            out[(item["product"], item["year"])] = p
        return out
    try:
        return dict(fetchlog.inputs_from_manifest(pkg / "manifest.json").by_year)
    except fetchlog.InputError as e:
        raise CrosscheckError(str(e)) from None


def _run_script(npz: Path, spec: str, out: Path, script: Path) -> dict:
    r = subprocess.run([sys.executable, "-I", str(script), str(npz), spec, str(out)], cwd=npz.parent,
                       capture_output=True, text=True, timeout=TIMEOUT_S)
    if r.returncode != 0:
        raise CrosscheckError(f"{script.name} failed on {npz.name} ({spec.split(':')[0]}): "
                              f"{(r.stderr or r.stdout).strip()[-400:]}")
    return json.loads(out.read_text(encoding="utf-8"))


def run(pkg: Path, extractions: dict[tuple[str, int], Path], n: int = 6, *, boundary_dir: Path = config.BOUNDARY_DIR,
        script: Path = SCRIPT, log=print) -> list[dict]:
    """One row per (sampled dekad, region): package mean, the script's M3 mean, the difference, ok."""
    cat = json.loads((pkg / "catalog.json").read_text(encoding="utf-8"))
    if not [y for y in cat["years"] if y != SKIP_YEAR]:
        raise CrosscheckError(f"the package has no year other than {SKIP_YEAR}: nothing to cross-check")
    sample = pick_sample(cat, n)
    by_file: dict[tuple[str, int], list[str]] = {}
    for pid, year, date in sample:
        by_file.setdefault((pid, year), []).append(date)
    regions = {r.id: r for r in boundaries.load_regions(boundary_dir)}
    rows = []
    with tempfile.TemporaryDirectory(prefix="gci-crosscheck-") as tmp:
        tmp = Path(tmp)
        specs = {"HN": f"ne:{boundary_dir / config.BOUNDARY_SOURCES['admin0']['file']}:"
                       f"{config.BOUNDARY_SOURCES['admin0']['key']}"}
        for rid in CHECKED_REGIONS[1:]:
            gj = tmp / f"{rid}.geojson"
            gj.write_text(json.dumps({"type": "FeatureCollection", "features": [
                {"type": "Feature", "properties": {"id": rid}, "geometry": mapping(regions[rid].geom)}]}),
                encoding="utf-8")
            specs[rid] = f"geojson:{gj}"
        for (pid, year), dates in sorted(by_file.items()):
            npz = tmp / f"{pid}_{year}.npz"
            write_npz(npz, read_extraction(extractions[(pid, year)]), pid, dates)
            stats = json.loads((pkg / "stats" / f"{pid}_{year}.json").read_text(encoding="utf-8"))
            for rid in CHECKED_REGIONS:
                res = _run_script(npz, specs[rid], tmp / f"{pid}_{year}_{rid}.json", script)
                recs = {r["date"]: r for r in stats["regions"][rid]["records"]}
                for date in dates:
                    theirs = res["dates"][date]["M3_exact_area_weighted"]["mean"]
                    ours = recs[date]["mean"]
                    diff = abs(ours - theirs)
                    rows.append({"product": pid, "year": year, "date": date, "region": rid, "package": ours,
                                 "script": theirs, "diff": diff, "ok": diff <= TOLERANCE})
                log(f"{pid} {year} {rid}: {len(dates)} dekad(s) checked")
    return sorted(rows, key=lambda r: (r["product"], r["date"], r["region"]))


def table(rows: list[dict]) -> str:
    head = f"{'product':7} {'date':10} {'region':6} {'package M3 mean':>16} {'gci_zonal.py M3':>16} {'|diff|':>9}  result"
    lines = [head] + [f"{r['product']:7} {r['date']:10} {r['region']:6} {r['package']:16.6f} {r['script']:16.6f} "
                      f"{r['diff']:9.2e}  {'OK' if r['ok'] else 'FAIL'}" for r in rows]
    return "\n".join(lines)
