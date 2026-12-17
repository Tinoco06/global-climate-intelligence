"""Command line: gci-engine plan | fetch | build | verify | publish | synthetic | all"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from . import boundaries, config, outlook, package, sources, synthetic, validate
from .extract import extract_remote


def _plan_path(year: int) -> Path:
    return config.ORIGINAL_DIR / "gdo" / f"plan-{year}.json"


def cmd_plan(a) -> int:
    rep = sources.plan(a.year)
    p = _plan_path(a.year)
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(json.dumps(rep, indent=1, ensure_ascii=False), encoding="utf-8")
    for pid, e in rep["products"].items():
        h = e.get("head", {})
        print(f"{pid}: {e.get('file')}  size={h.get('content_length')}  ETag={h.get('etag')}  "
              f"Last-Modified={h.get('last_modified')}  est. transfer ≈{e.get('estimated_transfer_mb')} MB")
        ga = e.get("netcdf", {}).get("global_attributes", {})
        print(f"   licence (file): {ga.get('09_LICENSE')}  version: {ga.get('28_PRODUCT_VERSION')}")
    print("issues:", rep["issues"] or "none")
    print(f"plan written to {p}")
    return 1 if rep["issues"] else 0


def _latest_extractions(year: int) -> dict[str, Path]:
    out = {}
    for pid in config.PRODUCTS:
        files = sorted((config.ORIGINAL_DIR / "gdo" / pid).glob(f"{pid}_m_gdo_{year}0101_*__hnd.h5"))
        if files:
            out[pid] = files[-1]
    return out


def cmd_fetch(a) -> int:
    p = _plan_path(a.year)
    if not p.exists():
        print("no plan found: run `gci-engine plan` first", file=sys.stderr)
        return 2
    rep = json.loads(p.read_text(encoding="utf-8"))
    if rep["issues"]:
        print("plan has issues; refusing to fetch:", rep["issues"], file=sys.stderr)
        return 2
    boundaries.ensure_archives()
    for pid, e in rep["products"].items():
        extract_remote(pid, e["url"], e["file"])
    return 0


def cmd_build(a) -> int:
    if a.synthetic:
        ex = {pid: config.SYNTHETIC_DIR / "original" / f"{pid}_{a.year}_SYNTHETIC.h5" for pid in config.PRODUCTS}
        out_root = config.SYNTHETIC_DIR / "processed"
    else:
        ex = _latest_extractions(a.year)
        out_root = config.PROCESSED_DIR
    if not ex:
        print("no extractions found", file=sys.stderr)
        return 2
    pkg = package.build_package(ex, out_root, synthetic=a.synthetic, year=a.year)
    for line in validate.check_goldens(pkg):
        print("golden:", line)
    print(pkg)
    return 0


def cmd_verify(a) -> int:
    pkg = Path(a.package)
    validate.verify_package(pkg)
    validate.guard_package(pkg)
    for line in validate.check_goldens(pkg):
        print("golden:", line)
    print(f"OK: {pkg}")
    return 0


def _latest_package(root: Path) -> Path:
    pkgs = sorted((p for p in root.glob("*") if (p / "manifest.json").exists()),
                  key=lambda p: (p / "manifest.json").stat().st_mtime)
    if not pkgs:
        raise SystemExit(f"no package in {root}")
    return pkgs[-1]


def cmd_publish(a) -> int:
    pkg = Path(a.package) if a.package else _latest_package(
        config.SYNTHETIC_DIR / "processed" if a.synthetic else config.PROCESSED_DIR)
    dest = package.publish(pkg)
    print(f"published {pkg.name} -> {dest}")
    return 0


def cmd_synthetic(a) -> int:
    boundaries.ensure_archives()
    ex = synthetic.make_extractions(a.year)
    pkg = package.build_package(ex, config.SYNTHETIC_DIR / "processed", synthetic=True, year=a.year)
    if a.publish:
        print("published ->", package.publish(pkg))
    return 0


def cmd_outlook_fetch(a) -> int:
    outlook.fetch(a.issue_year, a.issue_month)
    return 0


def cmd_all(a) -> int:
    for f in (cmd_plan, cmd_fetch, cmd_build):
        rc = f(a)
        if rc:
            return rc
    a.package, a.synthetic = None, False
    return cmd_publish(a)


def main(argv: list[str] | None = None) -> int:
    ap = argparse.ArgumentParser(prog="gci-engine", description="GCI Climate Data Engine")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, fn in (("plan", cmd_plan), ("fetch", cmd_fetch), ("all", cmd_all)):
        s = sub.add_parser(name)
        s.add_argument("--year", type=int, default=2026)
        s.set_defaults(fn=fn, synthetic=False)
    s = sub.add_parser("outlook-fetch", help="download seasonal outlook files (IRI, NMME) unchanged")
    s.add_argument("--issue-year", type=int, default=2026)
    s.add_argument("--issue-month", type=int, default=12)
    s.set_defaults(fn=cmd_outlook_fetch)
    s = sub.add_parser("build")
    s.add_argument("--year", type=int, default=2026)
    s.add_argument("--synthetic", action="store_true")
    s.set_defaults(fn=cmd_build)
    s = sub.add_parser("verify")
    s.add_argument("package")
    s.set_defaults(fn=cmd_verify)
    s = sub.add_parser("publish")
    s.add_argument("package", nargs="?")
    s.add_argument("--synthetic", action="store_true")
    s.set_defaults(fn=cmd_publish)
    s = sub.add_parser("synthetic")
    s.add_argument("--year", type=int, default=2026)
    s.add_argument("--no-publish", dest="publish", action="store_false")
    s.set_defaults(fn=cmd_synthetic)
    a = ap.parse_args(argv)
    return a.fn(a)


if __name__ == "__main__":
    raise SystemExit(main())
