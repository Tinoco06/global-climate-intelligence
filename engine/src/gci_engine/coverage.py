"""Temporal coverage of a multi-year package and the limitations generated from it (ADR-0015, schema 2.0.0).

Pure functions, no I/O. A gap is reported, never filled. Nothing here compares one year with another:
years are only listed side by side (owner decision of 2026-12-19). The Spanish texts are provisional until
their wording review (DEC-42).
"""
from __future__ import annotations

import datetime as dt

DEKADS_PER_YEAR = 36
DEKAD_DAYS = (1, 11, 21)


def dekads_of(year: int) -> list[str]:
    """The 36 dekad start dates of a year, ascending (the 1st, 11th and 21st of each month)."""
    return [dt.date(year, m, d).isoformat() for m in range(1, 13) for d in DEKAD_DAYS]


def span_dekads(first_year: int, last: str) -> list[str]:
    """Every dekad from 1 January of `first_year` up to `last` (inclusive)."""
    out = []
    for y in range(first_year, int(last[:4]) + 1):
        out.extend(d for d in dekads_of(y) if d <= last)
    return out


def analyse_year(dates: list[str], year: int, *, is_last: bool) -> dict:
    """{year, available, expected, status, missing_dates} of one product-year.

    `dates` must be ascending, unique and each one a dekad (1/11/21) of `year`; anything else is an error.
    status: "complete" (36 dekads), "year_to_date" (the last year, consecutive from 1 January up to its last
    dekad) or "incomplete" (a dekad is missing before the end of the year, or before the last dekad of the last
    year). A missing dekad is listed in `missing_dates` and never filled.
    """
    if not dates:
        raise ValueError(f"{year}: the extraction has no dates")
    valid = set(dekads_of(year))
    bad = [d for d in dates if d not in valid]
    if bad:
        raise ValueError(f"{year}: dates that are not dekads (1/11/21) of that year: {bad[:3]}")
    if dates != sorted(set(dates)):
        raise ValueError(f"{year}: dates are not ascending and unique")
    full = dekads_of(year)
    present = set(dates)
    horizon = full.index(dates[-1]) + 1 if is_last else DEKADS_PER_YEAR
    missing = [d for d in full[:horizon] if d not in present]
    if len(dates) == DEKADS_PER_YEAR:
        status = "complete"
    elif is_last and not missing:
        status = "year_to_date"
    else:
        status = "incomplete"
    return {"year": year, "available": len(dates), "expected": horizon, "status": status, "missing_dates": missing}


def summarise_product(per_year: list[dict]) -> dict:
    """Product-level coverage from the ascending `analyse_year` results (with each year's `dates`)."""
    dates = [d for y in per_year for d in y["dates"]]
    first, last = dates[0], dates[-1]
    span = span_dekads(per_year[0]["year"], last)
    present = set(dates)
    missing = [d for d in span if d not in present]
    return {
        "status": "complete" if not missing else "partial",
        "first": first, "last": last,
        "available_dekads": len(dates), "expected_dekads": len(span), "missing_dates": missing,
        "years": [{k: y[k] for k in ("year", "available", "expected", "status")} for y in per_year],
    }


# --- generated limitations (Spanish, plain, neutral) -------------------------------------------

BASELINE_FIRST, BASELINE_LAST = 1991, 2020  # the provider's configuration, not stated in the files


def year_ranges(years: list[int]) -> str:
    """[1991, 1992, 1993, 2026] -> '1991–1993, 2026'."""
    ys = sorted(set(years))
    runs, start = [], 0
    for i in range(1, len(ys) + 1):
        if i == len(ys) or ys[i] != ys[i - 1] + 1:
            runs.append((ys[start], ys[i - 1]))
            start = i
    return ", ".join(str(a) if a == b else f"{a}–{b}" for a, b in runs)


def _fmt_missing(missing: list[str]) -> str:
    shown = ", ".join(missing[:5])
    return shown + (f" y {len(missing) - 5} más" if len(missing) > 5 else "")


def coverage_text(products: list[dict]) -> str:
    """The period actually covered per product, the incomplete last year and any gap."""
    parts = ["Periodo cubierto en este paquete: "
             + "; ".join(f"{p['short_name']}: {p['coverage']['first']} a {p['coverage']['last']}" for p in products)
             + "."]
    for p in products:
        last_year = p["coverage"]["years"][-1]
        if last_year["status"] != "complete":
            parts.append(f"El año {last_year['year']} está incompleto en {p['short_name']}: "
                         f"{last_year['available']} dekads, hasta {p['coverage']['last']} "
                         "(la última dekad del archivo del proveedor).")
    for p in products:
        missing = p["coverage"]["missing_dates"]
        if missing:
            parts.append(f"Faltan {len(missing)} dekads en {p['short_name']} ({_fmt_missing(missing)}); "
                         "no se rellenan.")
    return " ".join(parts)


def baseline_text(years: list[int]) -> str:
    inside = [y for y in years if BASELINE_FIRST <= y <= BASELINE_LAST]
    outside = [y for y in years if not (BASELINE_FIRST <= y <= BASELINE_LAST)]
    parts = [f"Según la configuración del producto en el portal del proveedor (no figura en los archivos), el "
             f"periodo de referencia del SPI es {BASELINE_FIRST}–{BASELINE_LAST}."]
    if inside:
        parts.append(f"Años de este paquete dentro de ese periodo: {year_ranges(inside)}.")
    if outside:
        parts.append(f"Años fuera de él: {year_ranges(outside)}.")
    return " ".join(parts)


def software_versions(versions_by_year: dict[int, str | None]) -> dict[str, list[int]]:
    """{version: [years]} in order of first appearance; a missing attribute is listed as 'sin dato'. Some provider
    files carry the literal text "None" (ERA5 1991–2022): it is quoted as written, never turned into a version."""
    out: dict[str, list[int]] = {}
    for y in sorted(versions_by_year):
        v = versions_by_year[y]
        label = "sin dato" if not v else ("«None», tal como figura en el archivo" if v.strip() == "None" else v)
        out.setdefault(label, []).append(y)
    return out


def software_text(differing: dict[str, dict[str, list[int]]]) -> str:
    """differing: product short name -> {version: [years]} (only the products whose version changes)."""
    per_product = "; ".join(
        f"{name}: " + ", ".join(f"{v} ({year_ranges(ys)})" for v, ys in versions.items())
        for name, versions in differing.items())
    return ("La versión del software del proveedor (atributo 29_SW_VERSION) no es la misma en todos los años. "
            + per_product + ".")


NO_CROSS_YEAR_TEXT = ("No se calculan estadísticas entre años (rangos, récords, diferencias, promedios de periodo "
                      "ni percentiles): los años se muestran lado a lado.")


def generate(products: list[dict], years: list[int], *, cross_year_scope: str | None = None
             ) -> tuple[list[dict], dict[str, list[str]]]:
    """Generated limitations and, per product id, the ids of the generated ones that apply to it.

    `products`: [{id, short_name, coverage, software_versions: {year: 29_SW_VERSION}}]. The software-version
    limitation exists only when some product's version differs between years; the cross-year note only when the
    package has more than one year: `cross_year_scope` (the compendium's text, ADR-0024) when the package has a
    compendium, else the note that nothing is computed between years.
    """
    out = [{"id": "partial_history", "text": coverage_text(products)},
           {"id": "baseline_in_sample", "text": baseline_text(years)}]
    applies = {p["id"]: ["partial_history", "baseline_in_sample"] for p in products}
    differing = {}
    for p in products:
        versions = software_versions(p.get("software_versions") or {})
        if len(versions) > 1:
            differing[p["short_name"]] = versions
            applies[p["id"]].append("software_versions_differ")
    if differing:
        out.append({"id": "software_versions_differ", "text": software_text(differing)})
    if len(years) > 1:
        lid = "cross_year_scope" if cross_year_scope else "no_cross_year_statistics"
        out.append({"id": lid, "text": cross_year_scope or NO_CROSS_YEAR_TEXT})
        for ids in applies.values():
            ids.append(lid)
    return out, applies
