"""Cross-year compendium of one product (owner decision 2026-12-19, ADR-0024).

For each region and each dekad of the year (1 January, 11 January, ... 21 December), two statistics of the regional
mean SPI-3, and only these two:

- the band of the reference years: minimum, maximum and the middle half (the 25 % and 75 % quantiles);
- the position of the subject year: how many reference years had a mean equal to or lower than it at the same dekad,
  and which ones (listed by year, never by value).

The subject year is the package's last year; the reference years are the complete years before it. Nothing else is
computed between years: no records, differences, period averages, trends or return periods (owner decision: counts,
never «récord»). The inputs are the regional means as published in the stats files (rounded to 6 decimals), so the
compendium can be reproduced from the package alone (`validate.verify_package` does so).
"""
from __future__ import annotations

import numpy as np

from . import coverage

# A band and a count from a handful of years would say little; 30 years is the length of a WMO climatological
# standard normal. The package's own history decides whether the compendium exists.
MIN_REFERENCE_YEARS = 30
QUANTILES = (0.25, 0.75)
QUANTILE_METHOD = "linear"  # numpy's default: Hyndman & Fan (1996) type 7
VARIABLE = "mean"
MONTH_DAYS = [d[5:] for d in coverage.dekads_of(2001)]


def _r(x: float) -> float:
    return round(float(x), 6)


def split_years(statuses: dict[int, str]) -> tuple[int, list[int]]:
    """(subject year, reference years): the last year, and the years before it whose coverage is complete."""
    years = sorted(statuses)
    subject = years[-1]
    return subject, [y for y in years[:-1] if statuses[y] == "complete"]


def means_of(stats_file: dict) -> dict[str, dict[str, float | None]]:
    """{region id: {date: regional mean}} of one year's stats file (as written by the package build)."""
    return {rid: {rec["date"]: rec[VARIABLE] for rec in reg["records"]} for rid, reg in stats_file["regions"].items()}


def build(pid: str, means: dict[int, dict[str, dict[str, float | None]]], statuses: dict[int, str]) -> dict | None:
    """The compendium of product `pid`, or None when fewer than MIN_REFERENCE_YEARS complete years precede the
    subject year.

    `means`: {year: {region id: {date: published regional mean, or None where the region had no valid cell}}};
    `statuses`: {year: coverage status of that product-year ("complete", "year_to_date" or "incomplete")}.
    A reference year without a value at a dekad is left out of that dekad, so `n` can be below the number of
    reference years; the subject has no position where it has no value (e.g. CHIRPS after its last dekad).
    """
    subject, ref = split_years(statuses)
    if len(ref) < MIN_REFERENCE_YEARS:
        return None
    regions: dict[str, list[dict]] = {}
    for rid in means[subject]:
        subject_by_day = {d[5:]: v for d, v in means[subject][rid].items()}
        rows = []
        for md in MONTH_DAYS:
            pairs = [(y, means[y][rid].get(f"{y}-{md}")) for y in ref]
            pairs = [(y, v) for y, v in pairs if v is not None]
            row: dict = {"dekad": md, "n": len(pairs), "min": None, "q25": None, "q75": None, "max": None}
            if pairs:
                vals = np.array([v for _, v in pairs], dtype=float)
                q = np.quantile(vals, QUANTILES, method=QUANTILE_METHOD)
                row.update(min=_r(vals.min()), q25=_r(q[0]), q75=_r(q[1]), max=_r(vals.max()))
            v = subject_by_day.get(md)
            if v is None or not pairs:
                row["subject"] = None
            else:
                at_or_below = [y for y, x in pairs if x <= v]
                row["subject"] = {"date": f"{subject}-{md}", "mean": v, "n_le": len(at_or_below),
                                  "years_le": at_or_below}
            rows.append(row)
        regions[rid] = rows
    return {
        "product": pid,
        "variable": VARIABLE,
        "subject_year": subject,
        "reference_years": ref,
        "quantiles": list(QUANTILES),
        "quantile_method": QUANTILE_METHOD,
        "regions": regions,
    }


def catalog_section(built: dict[str, dict | None]) -> dict:
    """The catalog's `compendium` entry: what was computed, from which years, and the files."""
    available = {pid: c for pid, c in built.items() if c is not None}
    if not available:
        need = MIN_REFERENCE_YEARS
        return {"status": "not_available",
                "note": f"El compendio entre años necesita al menos {need} años completos antes del último año del "
                        "paquete; este paquete no los tiene."}
    subject = next(iter(available.values()))["subject_year"]
    return {
        "status": "available",
        "variable": VARIABLE,
        "subject_year": subject,
        "min_reference_years": MIN_REFERENCE_YEARS,
        "products": [{"id": pid, "file": f"compendium/{pid}.json", "reference_years": c["reference_years"]}
                     for pid, c in sorted(available.items(), key=lambda kv: kv[0] != "spc03")],
        "method": ("Por producto, región y dekad del año, con la media regional publicada de cada año: la banda de los "
                   "años completos de referencia (mínimo, máximo y la mitad central, entre los cuantiles 25 % y 75 %, "
                   "método lineal) y cuántos de esos años tuvieron una media igual o más baja que el último año en "
                   "la misma dekad. No se calculan récords, diferencias, promedios de periodo ni tendencias."),
        "note": ("Es historia observada (CHIRPS) o reconstruida (ERA5), no un pronóstico. El proveedor calcula el SPI "
                 "con el periodo de referencia 1991–2020, por eso en esos años la media de cada celda tiende a 0 "
                 "por construcción. Los dos productos no se mezclan."),
    }


def scope_text(section: dict) -> str:
    """Limitation text when the compendium exists: exactly what is and is not computed between years."""
    refs = {tuple(p["reference_years"]) for p in section["products"]}
    ranges = "; ".join(coverage.year_ranges(list(r)) for r in sorted(refs))
    return (f"Entre años solo se calculan, con la media regional de cada producto, la banda de los años completos "
            f"{ranges} (mínimo, máximo y la mitad central) y cuántos de esos años tuvieron una media igual o más "
            f"baja que {section['subject_year']} en la misma dekad. No se calculan récords, diferencias, promedios "
            "de periodo, tendencias ni periodos de retorno.")
