"""Command line: gci-engine plan | fetch | check-revisions | build | verify | publish | synthetic | all"""
from __future__ import annotations

import argparse
import math
import signal
import sys
from pathlib import Path

from . import backfill, boundaries, config, fetchlog, outlook, package, sources, synthetic, validate


def _utf8_stdio() -> None:
    """Redirected output on Windows defaults to cp1252, which cannot print '≈' or '−' (D1)."""
    for stream in (sys.stdout, sys.stderr):
        reconfigure = getattr(stream, "reconfigure", None)
        if reconfigure is None:
            continue
        try:
            reconfigure(encoding="utf-8")
        except (ValueError, OSError):
            pass  # a closed or non-text stream: nothing can be printed to it anyway


def _print_plan(rep: dict) -> None:
    for pid, e in rep["products"].items():
        h = e.get("head", {})
        print(f"{rep['year']} {pid}: {e.get('file')}  size={h.get('content_length')}  ETag={h.get('etag')}  "
              f"Last-Modified={h.get('last_modified')}  est. transfer ≈{e.get('estimated_transfer_mb')} MB")
        ga = e.get("netcdf", {}).get("global_attributes", {})
        print(f"   licence (file): {ga.get('09_LICENSE')}  version: {ga.get('28_PRODUCT_VERSION')}  "
              f"software: {ga.get('29_SW_VERSION')} ({ga.get('30_SW_RUN_TIME')}, {ga.get('31_UPDATE_STATUS')})")


def cmd_plan(a) -> int:
    with backfill.FetchLock():
        if getattr(a, "years", None):
            plans, summary = sources.plan_years(a.years)
            for y in sorted(plans):
                sources.write_plan(plans[y])
                _print_plan(plans[y])
            path = sources.write_summary(summary)
            issues = summary["issues"]
        else:
            rep = sources.plan(a.year)
            path = sources.write_plan(rep)
            _print_plan(rep)
            issues = rep["issues"]
    print("issues:", issues or "none")
    print(f"written: {path}")
    return 1 if issues else 0


def _sigint_handler(bf):
    """First Ctrl-C: stop cleanly after the current file. Second Ctrl-C: abort now."""
    def handler(signum, frame):
        if bf.stop_requested:
            raise KeyboardInterrupt
        bf.request_stop()
        print("\nCtrl-C: the run stops after the current file (press Ctrl-C again to abort now)",
              file=sys.stderr, flush=True)
    return handler


def cmd_fetch(a) -> int:
    years = a.years if getattr(a, "years", None) else [a.year]
    delay = getattr(a, "delay", None)
    pause = getattr(a, "file_pause", None)
    settings = backfill.FetchSettings(
        max_gb=getattr(a, "max_gb", None), max_minutes=getattr(a, "max_minutes", None),
        delay_s=config.REQUEST_DELAY_S if delay is None else delay,
        file_pause_s=config.FILE_PAUSE_S if pause is None else pause,
        reextract_revised=bool(getattr(a, "reextract_revised", False)))
    if settings.delay_s < config.REQUEST_DELAY_S or settings.file_pause_s < config.FILE_PAUSE_S:
        print(f"warning: pace below the provisional defaults ({config.REQUEST_DELAY_S:g} s between requests, "
              f"{config.FILE_PAUSE_S:g} s between files)", file=sys.stderr)
    bf = backfill.Backfill(years, settings)
    previous = signal.signal(signal.SIGINT, _sigint_handler(bf))
    try:
        res = bf.run()
    except backfill.BackfillError as e:
        print(e, file=sys.stderr)
        return 2
    finally:
        signal.signal(signal.SIGINT, previous)
    print(f"fetch {res['status']}" + (f" ({res['stop_reason']})" if res.get("stop_reason") else "")
          + f": {res.get('done', 0)} extracted, {res.get('skipped', 0)} skipped, {res.get('failed', 0)} failed, "
          f"{res.get('bytes', 0) / 1e6:.1f} MB; log {res.get('run_log')}")
    if res.get("revised"):
        print(f"{res['revised']} file(s) were rewritten by the provider after their extraction and were kept as "
              "extracted (DEC-35 awaits the owner); `gci-engine check-revisions` lists them and "
              "`fetch --reextract-revised` extracts them again")
    if res["status"] == "complete":
        boundaries.ensure_archives()  # Natural Earth, needed by `build` (a refused fetch downloads nothing)
        return 0
    if res["status"] == "stopped" and res.get("stop_reason") in backfill.BUDGET_REASONS:
        return 3  # stopped cleanly; run the same command again to resume
    return 1


def cmd_check_revisions(a) -> int:
    rep = backfill.check_revisions(a.years)
    print(f"changed: {rep['changed']}  missing: {rep['missing']}  errors: {rep['errors']}  "
          f"(HEAD only; nothing was downloaded)")
    print(f"written: {rep['report_path']}")
    return 1 if (rep["changed"] or rep["missing"] or rep["errors"]) else 0


def cmd_build(a) -> int:
    year = a.year
    if a.synthetic:
        year = 2026 if year is None else year
        ex = {pid: config.SYNTHETIC_DIR / "original" / f"{pid}_{year}_SYNTHETIC.h5" for pid in config.PRODUCTS}
        out_root = config.SYNTHETIC_DIR / "processed"
    else:
        inputs_from = getattr(a, "inputs_from", None)
        if inputs_from:
            try:
                sel = fetchlog.inputs_from_manifest(inputs_from)
            except fetchlog.InputError as e:
                print(e, file=sys.stderr)
                return 2
            if year is not None and sel.year is not None and year != sel.year:
                print(f"--year {year} differs from the manifest's year {sel.year}", file=sys.stderr)
                return 2
            year = sel.year if year is None else year
        else:
            year = 2026 if year is None else year
            sel = fetchlog.select_inputs(year)
        for problem in sel.problems:
            print("input:", problem, file=sys.stderr)
        ex = sel.paths
        out_root = config.PROCESSED_DIR
    if not ex:
        print("no extractions found", file=sys.stderr)
        return 2
    pkg = package.build_package(ex, out_root, synthetic=a.synthetic, year=year)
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


def _years_type(text: str) -> list[int]:
    try:
        return backfill.parse_years(text)
    except ValueError as e:
        raise argparse.ArgumentTypeError(str(e)) from None


def _positive(text: str) -> float:
    v = float(text)
    if not (v > 0 and math.isfinite(v)):
        raise argparse.ArgumentTypeError(f"must be a finite number greater than 0, got {text}")
    return v


def _non_negative(text: str) -> float:
    v = float(text)
    if not (v >= 0 and math.isfinite(v)):
        raise argparse.ArgumentTypeError(f"must be a finite number, 0 or more, got {text}")
    return v


def _parser() -> argparse.ArgumentParser:
    ap = argparse.ArgumentParser(prog="gci-engine", description="GCI Climate Data Engine")
    sub = ap.add_subparsers(dest="cmd", required=True)
    for name, fn, text in (
            ("plan", cmd_plan, "check the provider's files (listing, HEAD, metadata) without reading data"),
            ("fetch", cmd_fetch, "partial extractions by HTTP Range: serial, resumable, logged")):
        s = sub.add_parser(name, help=text)
        g = s.add_mutually_exclusive_group()
        g.add_argument("--year", type=int, default=2026)
        g.add_argument("--years", type=_years_type, metavar="FIRST-LAST", help="e.g. 1991-2025")
        s.set_defaults(fn=fn, synthetic=False)
    s = sub.choices["fetch"]
    s.add_argument("--max-gb", type=_positive, help="stop between files before this many GB (10^9 bytes)")
    s.add_argument("--max-minutes", type=_positive, help="stop between files after this many minutes")
    s.add_argument("--delay", type=_non_negative, default=config.REQUEST_DELAY_S,
                   help="seconds between requests (provisional default %(default)s)")
    s.add_argument("--file-pause", type=_non_negative, default=config.FILE_PAUSE_S,
                   help="seconds between files (provisional default %(default)s)")
    s.add_argument("--reextract-revised", action="store_true",
                   help="extract again the files that the provider rewrote after their extraction (only when "
                        "the owner orders it, DEC-35); both versions are kept and their difference goes to "
                        "revisions.jsonl")
    s = sub.add_parser("check-revisions", help="HEAD the planned files and compare their ETags; no download")
    s.add_argument("--years", type=_years_type, metavar="FIRST-LAST", help="default: every year with a plan")
    s.set_defaults(fn=cmd_check_revisions)
    s = sub.add_parser("all")
    s.add_argument("--year", type=int, default=2026)
    s.set_defaults(fn=cmd_all, synthetic=False, years=None)
    s = sub.add_parser("outlook-fetch", help="download seasonal outlook files (IRI, NMME) unchanged")
    s.add_argument("--issue-year", type=int, default=2026)
    s.add_argument("--issue-month", type=int, default=12)
    s.set_defaults(fn=cmd_outlook_fetch)
    s = sub.add_parser("build")
    s.add_argument("--year", type=int, default=None, help="default 2026, or the year of --inputs-from")
    s.add_argument("--synthetic", action="store_true")
    s.add_argument("--inputs-from", metavar="MANIFEST", help="rebuild from the exact inputs of a package manifest")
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
    return ap


def main(argv: list[str] | None = None) -> int:
    _utf8_stdio()
    a = _parser().parse_args(argv)
    try:
        return a.fn(a)
    except backfill.LockHeldError as e:
        print(e, file=sys.stderr)
        return 2


if __name__ == "__main__":
    raise SystemExit(main())
