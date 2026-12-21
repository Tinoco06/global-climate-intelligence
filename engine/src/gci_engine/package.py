"""Static data package (ADR-0015, schema 2.0.0): the only contract between the engine and the web app.

Files: manifest.json, catalog.json, boundaries.geojson, context.geojson, cells/<p>.geojson (one per product),
stats/<p>_<year>.json and values/<p>_<year>.json (one per product and year), outlook/. Deterministic: same
inputs -> byte-identical files (timestamps only in the manifest). Statistics use unrounded values; cell values
are rounded to 0.001 for display. Years are published side by side: nothing is computed between years, and a
gap in the provider's dekads is reported (coverage.missing_dates), never filled.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import shutil
from pathlib import Path

import numpy as np

from . import boundaries, compendium, config, coverage, enso, outlook, validate
from .extract import read_extraction, sha256_file
from .zonal import Grid, classify, inside_fraction, mask_missing, region_record

PROVIDER = "Copernicus Emergency Management Service — Global Drought Observatory (JRC)"


def _r(x, nd=6):
    if x is None:
        return None
    if isinstance(x, list):
        return [_r(v, nd) for v in x]
    return round(float(x), nd)


def _dump(obj, path: Path) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(",", ":"), allow_nan=False) + "\n",
                    encoding="utf-8")


def _legend() -> dict:
    classes = []
    for c in config.LEGEND_CLASSES:
        group = c["group"]
        classes.append({
            **c,
            # interval convention (see config.LEGEND_CLASSES)
            "min_inclusive": group == "wetter",
            "max_inclusive": group == "drier",
        })
    return {
        "units": "adimensional (desviaciones estándar)",
        "interval_convention": "v ≤ −2 | −2 < v ≤ −1.5 | −1.5 < v ≤ −1 | −1 < v < 1 | 1 ≤ v < 1.5 | 1.5 ≤ v < 2 | v ≥ 2",
        "source": "Clases del 'values_legend' del proveedor; paleta propia del proyecto (apta para daltonismo).",
        "groups": {"drier": "Más seco de lo normal", "near_normal": "Cerca de lo normal", "wetter": "Más húmedo de lo normal"},
        "classes": classes,
        "no_data_color": config.NO_DATA_COLOR,
    }


def _source_record(year: int, a: dict, src: dict, extraction_sha256: str) -> dict:
    return {
        "year": year, "url": a["source_url"], "filename": a["source_filename"], "etag": a["source_etag"],
        "last_modified": a["source_last_modified"], "retrieved_utc": a["retrieved_utc"],
        "file_bytes": a["source_file_bytes"], "bytes_transferred": a["bytes_transferred"],
        "extraction_sha256": extraction_sha256,
        "product_version": src.get("28_PRODUCT_VERSION"), "software_version": src.get("29_SW_VERSION"),
        "software_run_time": src.get("30_SW_RUN_TIME"), "update_status": src.get("31_UPDATE_STATUS"),
        "extraction": "partial", "provider_values_legend": src.get("08_VALUES_LEGEND"),
    }


def _check_inputs(extractions: dict[tuple[str, int], Path]) -> tuple[list[str], list[int]]:
    for key in extractions:
        validate.guard_product_id(key[0])
    pids = sorted({pid for pid, _ in extractions})
    years = sorted({y for _, y in extractions})
    if not extractions:
        raise ValueError("no extractions")
    if years != list(range(years[0], years[-1] + 1)):
        raise ValueError(f"the years are not consecutive: {years}")
    for pid in pids:
        have = sorted(y for p, y in extractions if p == pid)
        if have != years:
            raise ValueError(f"{pid} has no extraction for year(s) {sorted(set(years) - set(have))}")
    return pids, years


def _package_id(years: list[int], synthetic: bool, seed: dict) -> str:
    digest = hashlib.sha256(json.dumps(seed, sort_keys=True).encode()).hexdigest()[:10]
    span = f"{years[0]}" if len(years) == 1 else f"{years[0]}-{years[-1]}"
    return ("synthetic-" if synthetic else "") + f"hnd-{span}-{digest}"


def build_package(extractions: dict[tuple[str, int], Path], out_root: Path, *, synthetic: bool,
                  boundary_dir: Path = config.BOUNDARY_DIR, log=print) -> Path:
    """Build a package from `extractions` {(product, year): extraction file}; years are consecutive and every
    product has every year. Each product is read year by year in ascending order (one year in memory)."""
    pids, years = _check_inputs(extractions)
    regions = boundaries.load_regions(boundary_dir)
    country = regions[0]

    inputs = sorted((pid, y, sha256_file(p)) for (pid, y), p in extractions.items())
    bsha = {k: sha256_file(boundary_dir / v["file"]) for k, v in config.BOUNDARY_SOURCES.items()}
    outlook_inputs = [] if synthetic else sorted(
        json.loads(p.read_text(encoding="utf-8"))["sha256"] for p in outlook.OUTLOOK_DIR.glob("*/*.nc.json"))
    enso_found = None if synthetic else enso.latest_stored(enso.ENSO_DIR)
    seed = {"engine": config.ENGINE_VERSION, "schema": config.SCHEMA_VERSION, "inputs": inputs, "boundaries": bsha,
            "synthetic": synthetic, "outlook": outlook_inputs}
    if enso_found is not None:
        seed["enso"] = enso_found[1]["sha256"]
    pkg_id = _package_id(years, synthetic, seed)
    sha_of = {(pid, y): h for pid, y, h in inputs}
    out = out_root / pkg_id
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    products_cat = []
    region_area: dict[str, float] = {}
    dates_by_product: dict[str, list[str]] = {}
    coverage_by_product: dict[str, dict] = {}
    gen_inputs = []
    etag_of: dict[tuple[str, int], str | None] = {}
    compendia: dict[str, dict | None] = {}
    # finest grid first so that region areas come from the finest resolution
    for pid in sorted(pids, key=lambda p: config.PRODUCTS[p].resolution_deg):
        prod = config.PRODUCTS[pid]
        grid = fracs = cell_idx = first = None
        sources, per_year, all_dates, versions = [], [], [], {}
        means_by_year, status_by_year = {}, {}
        for year in years:
            ex = read_extraction(extractions[(pid, year)])
            a, src = ex["attrs"], ex["source_attrs"]
            if bool(int(a.get("synthetic", 0))) != synthetic:
                raise ValueError(f"{pid} {year}: extraction synthetic flag does not match the requested package type")
            info = coverage.analyse_year(ex["dates"], year, is_last=year == years[-1])
            dates = ex["dates"]
            ident = {"product version": src.get("28_PRODUCT_VERSION"), "licence": src.get("09_LICENSE"),
                     "citation statement": src.get("10_CITATION_STATEMENT")}
            if grid is None:
                grid = Grid(ex["lat"], ex["lon"])
                grid.check_covers(country.geom)
                first = {"ident": ident, "lat": ex["lat"], "lon": ex["lon"], "src": src, "year": year}
                # fractions and weights depend only on the grid and the boundary: computed once per product
                fracs = {rg.id: inside_fraction(grid, rg.geom) for rg in regions}
                cell_idx = np.where(fracs["HN"] > 0)[0]
                for rg in regions:
                    region_area.setdefault(rg.id, float((fracs[rg.id] * grid.area_km2).sum()))
                weights = {rg.id: fracs[rg.id] * grid.area_km2 for rg in regions}
                fce = {rg.id: float(fracs[rg.id].sum()) for rg in regions}
                touched = {rg.id: int((fracs[rg.id] > 0).sum()) for rg in regions}
            else:
                if not (np.array_equal(ex["lat"], first["lat"]) and np.array_equal(ex["lon"], first["lon"])):
                    raise ValueError(f"{pid} {year}: the lat/lon window differs from {first['year']}; every year "
                                     "must have the identical grid")
                for what, value in ident.items():
                    if value != first["ident"][what]:
                        raise ValueError(f"{pid} {year}: {what} differs from {first['year']}; the years of a "
                                         "package must share it")
            raw = ex["data"]
            T = raw.shape[0]
            vals = mask_missing(raw.reshape(T, -1), a.get("fill_value"), a.get("scale_factor", 1.0),
                                a.get("add_offset", 0.0))
            validate.check_value_range(vals, f"{pid} {year}")

            stats_regions = {}
            for rg in regions:
                stats_regions[rg.id] = {
                    "full_cell_equivalents": _r(fce[rg.id], 3),
                    "n_cells_touched": touched[rg.id],
                    "coarse": fce[rg.id] < config.COARSE_CELL_EQUIVALENTS,
                    "records": [
                        {"date": d, **{k: _r(v) for k, v in region_record(vals[t], weights[rg.id]).items()}}
                        for t, d in enumerate(dates)
                    ],
                }
            _dump({"product": pid, "method": config.METHOD["id"], "year": year, "dates": dates,
                   "regions": stats_regions}, out / "stats" / f"{pid}_{year}.json")
            means_by_year[year] = compendium.means_of({"regions": stats_regions})
            status_by_year[year] = info["status"]

            sel = vals[:, cell_idx]
            rounded = [[None if np.isnan(v) else round(float(v), config.DISPLAY_DECIMALS) for v in row] for row in sel]
            # Legend class of every cell computed from the UNROUNDED value (same function as the statistics),
            # so the map colour corresponds exactly to the scientific value; null = no data.
            classes = [[None if c < 0 else int(c) for c in classify(row)] for row in sel]
            _dump({"product": pid, "year": year, "dates": dates, "cell_ids": list(range(len(cell_idx))),
                   "rounding": 10 ** -config.DISPLAY_DECIMALS, "values": rounded,
                   "classes": classes, "classes_from": "unrounded values"},
                  out / "values" / f"{pid}_{year}.json")

            sources.append({"year": year, "synthetic": True} if synthetic
                           else _source_record(year, a, src, sha_of[(pid, year)]))
            versions[year] = src.get("29_SW_VERSION")
            etag_of[(pid, year)] = None if synthetic else a.get("source_etag")
            per_year.append({**info, "dates": dates})
            all_dates.extend(dates)
            log(f"{pid} {year}: {len(dates)} dekads ({info['status']})")

        feats = []
        for k, i in enumerate(cell_idx):
            x0, x1 = grid.clon[i] - grid.dlon / 2, grid.clon[i] + grid.dlon / 2
            y0, y1 = grid.clat[i] - grid.dlat / 2, grid.clat[i] + grid.dlat / 2
            ring = [[round(x, 6), round(y, 6)] for x, y in ((x0, y0), (x1, y0), (x1, y1), (x0, y1), (x0, y0))]
            feats.append({"type": "Feature", "id": k,
                          "properties": {"cell_id": k, "inside_fraction": round(float(fracs["HN"][i]), 4),
                                         "lon": round(float(grid.clon[i]), 6), "lat": round(float(grid.clat[i]), 6)},
                          "geometry": {"type": "Polygon", "coordinates": [ring]}})
        _dump({"type": "FeatureCollection", "features": feats}, out / "cells" / f"{pid}.geojson")

        compendia[pid] = compendium.build(pid, means_by_year, status_by_year)
        if compendia[pid] is not None:
            _dump(compendia[pid], out / "compendium" / f"{pid}.json")
            log(f"{pid}: compendium of {len(compendia[pid]['reference_years'])} reference years")
        cov = coverage.summarise_product(per_year)
        title = ("[SINTÉTICO] " + prod.title) if synthetic else first["src"].get("04_TITLE", prod.title)
        entry = {
            "id": pid,
            "short_name": ("[SINTÉTICO] " if synthetic else "") + prod.short_name,
            "title": title,
            "provider": PROVIDER,
            "source_dataset": prod.source_dataset,
            "indicator": "SPI-3 (índice de precipitación estandarizado, acumulación de 3 meses)",
            "units": "adimensional",
            "data_class": "historical_indicator",
            "grid": {"resolution_deg": prod.resolution_deg, "n_cells_published": int(len(cell_idx)),
                     "sea_mask": prod.sea_mask},
            "temporal": {"step": "dekad", "dates": all_dates},
            "baseline": config.BASELINE,
            "coverage": cov,
            "sources": sources,
        }
        if synthetic:
            entry["licence"] = None
        else:
            entry["licence"] = {**config.LICENCE, "file_licence": first["ident"]["licence"],
                                "citation_statement": first["ident"]["citation statement"]}
        products_cat.append(entry)
        dates_by_product[pid] = all_dates
        gen_inputs.append({"id": pid, "short_name": prod.short_name, "coverage": cov, "software_versions": versions})
        log(f"{pid}: {len(all_dates)} dekads in {len(years)} year(s), {len(cell_idx)} cells published")

    comp_section = compendium.catalog_section(compendia)
    generated, applies = coverage.generate(
        gen_inputs, years,
        cross_year_scope=compendium.scope_text(comp_section) if comp_section["status"] == "available" else None)
    for entry in products_cat:
        entry["limitations"] = applies[entry["id"]] + [
            "partial_extraction", "values_revisable", "spatial_mean_not_spi", "provisional_method", "no_forecast",
            "era5_no_sea_mask" if entry["id"] == "spa03" else "chirps_grid_scale"]

    common = sorted(set.intersection(*(set(d) for d in dates_by_product.values()))) if len(dates_by_product) > 1 else []
    regions_cat = [{"id": rg.id, "name": rg.name, "level": rg.level, "demo": rg.id in config.DEMO_REGIONS,
                    "area_km2": round(region_area[rg.id], 1)} for rg in regions]
    _dump(boundaries.to_geojson(regions, region_area), out / "boundaries.geojson")
    context = boundaries.load_context(boundary_dir=boundary_dir)
    _dump(boundaries.context_geojson(context), out / "context.geojson")

    limitations = generated + list(config.LIMITATIONS)
    if synthetic:
        limitations.insert(0, {"id": "synthetic", "text": "PAQUETE SINTÉTICO: todos los valores son artificiales "
                                                         "y sirven solo para desarrollar la interfaz."})
    catalog = {
        "schema_version": config.SCHEMA_VERSION,
        "package_id": pkg_id,
        "synthetic": synthetic,
        "years": years,
        "default_year": years[-1],
        "data_class_note": "Indicadores históricos derivados de observaciones estimadas (CHIRPS) y reanálisis "
                           "(ERA5). No son pronósticos.",
        "method": config.METHOD,
        "legend": _legend(),
        "boundaries": {**config.BOUNDARY_META,
                       "sources": [{"file": v["file"], "url": v["url"], "sha256": bsha[k]}
                                   for k, v in config.BOUNDARY_SOURCES.items()]},
        "regions": regions_cat,
        "context": {**config.CONTEXT_META, "file": "context.geojson",
                    "countries": [{"id": c.id, "name": c.name} for c in context]},
        "products": sorted(products_cat, key=lambda e: e["id"] != "spc03"),
        "common_period": {"dates": common, "first": common[0] if common else None,
                          "last": common[-1] if common else None},
        "limitations": limitations,
        "display_rounding": 10 ** -config.DISPLAY_DECIMALS,
        "compendium": comp_section,
        "outlook": {"status": "not_available",
                    "note": "No hay una fuente de perspectivas estacionales validada e integrada (ADR-0017 pendiente)."},
    }
    ol = None if synthetic else outlook.build(regions, log=log)
    if ol is not None:
        catalog["outlook"] = ol["section"]
        for rel, obj in ol["files"].items():
            _dump(obj, out / rel)
    ens = None if synthetic else enso.build(years, enso.ENSO_DIR, log=log)
    if ens is not None:
        _dump(ens, out / "enso" / "roni.json")
    catalog["enso"] = ({"status": "not_available", "note": "Paquete sintético: sin índice ENSO ni años análogos."}
                       if synthetic else enso.catalog_section(ens))
    _dump(catalog, out / "catalog.json")

    files = []
    for p in sorted(out.rglob("*")):
        if p.is_file():
            files.append({"path": p.relative_to(out).as_posix(), "sha256": sha256_file(p), "bytes": p.stat().st_size})
    manifest = {
        "schema_version": config.SCHEMA_VERSION,
        "package_id": pkg_id,
        "engine_version": config.ENGINE_VERSION,
        "created_utc": dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "synthetic": synthetic,
        "years": years,
        "default_year": years[-1],
        "products": {e["id"]: {"coverage_status": e["coverage"]["status"], "first_date": e["coverage"]["first"],
                               "last_date": e["coverage"]["last"],
                               "available_dekads": e["coverage"]["available_dekads"],
                               "expected_dekads": e["coverage"]["expected_dekads"],
                               "missing_dates": e["coverage"]["missing_dates"]}
                     for e in sorted(products_cat, key=lambda e: e["id"])},
        "inputs": [{"product": pid, "year": y, "sha256": h,
                    "etag": etag_of[(pid, y)]} for pid, y, h in inputs],
        "files": files,
    }
    _dump(manifest, out / "manifest.json")
    validate.guard_package(out)
    validate.verify_package(out)
    log(f"package {pkg_id} written to {out}")
    return out


def publish(package_dir: Path, web_data_dir: Path = config.WEB_DATA_DIR) -> Path:
    validate.verify_package(package_dir)
    validate.guard_package(package_dir)
    if web_data_dir.exists():
        shutil.rmtree(web_data_dir)
    shutil.copytree(package_dir, web_data_dir)
    return web_data_dir
