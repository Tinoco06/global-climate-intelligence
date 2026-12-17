"""Static data package (ADR-0015): the only contract between the engine and the web app.

Files: manifest.json, catalog.json, boundaries.geojson, stats/<p>.json, cells/<p>.geojson,
values/<p>_<year>.json. Deterministic: same inputs -> byte-identical files (timestamps only in
the manifest). Statistics use unrounded values; cell values are rounded to 0.001 for display.
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import shutil
from pathlib import Path

import numpy as np

from . import boundaries, config, outlook, validate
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


def build_package(extractions: dict[str, Path], out_root: Path, *, synthetic: bool, year: int,
                  boundary_dir: Path = config.BOUNDARY_DIR, log=print) -> Path:
    for pid in extractions:
        validate.guard_product_id(pid)
    regions = boundaries.load_regions(boundary_dir)
    country = regions[0]

    inputs = sorted((pid, sha256_file(p)) for pid, p in extractions.items())
    bsha = {k: sha256_file(boundary_dir / v["file"]) for k, v in config.BOUNDARY_SOURCES.items()}
    outlook_inputs = [] if synthetic else sorted(
        json.loads(p.read_text(encoding="utf-8"))["sha256"] for p in outlook.OUTLOOK_DIR.glob("*/*.nc.json"))
    seed = json.dumps([config.ENGINE_VERSION, config.SCHEMA_VERSION, inputs, bsha, synthetic, outlook_inputs],
                      sort_keys=True)
    pkg_id = ("synthetic-" if synthetic else "") + f"hnd-{year}-" + hashlib.sha256(seed.encode()).hexdigest()[:10]
    out = out_root / pkg_id
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    products_cat = []
    region_area: dict[str, float] = {}
    dates_by_product: dict[str, list[str]] = {}
    # finest grid first so that region areas come from the finest resolution
    order = sorted(extractions, key=lambda p: config.PRODUCTS[p].resolution_deg)
    for pid in order:
        prod = config.PRODUCTS[pid]
        ex = read_extraction(extractions[pid])
        a = ex["attrs"]
        if bool(int(a.get("synthetic", 0))) != synthetic:
            raise ValueError(f"{pid}: extraction synthetic flag does not match the requested package type")
        dates = ex["dates"]
        validate.check_dekads(dates, year)
        grid = Grid(ex["lat"], ex["lon"])
        grid.check_covers(country.geom)
        raw = ex["data"]
        T = raw.shape[0]
        vals = mask_missing(raw.reshape(T, -1), a.get("fill_value"), a.get("scale_factor", 1.0),
                            a.get("add_offset", 0.0))
        validate.check_value_range(vals, pid)

        fracs = {rg.id: inside_fraction(grid, rg.geom) for rg in regions}
        cell_idx = np.where(fracs["HN"] > 0)[0]
        for rg in regions:
            region_area.setdefault(rg.id, float((fracs[rg.id] * grid.area_km2).sum()))

        stats_regions = {}
        for rg in regions:
            w = fracs[rg.id] * grid.area_km2
            fce = float(fracs[rg.id].sum())
            stats_regions[rg.id] = {
                "full_cell_equivalents": _r(fce, 3),
                "n_cells_touched": int((fracs[rg.id] > 0).sum()),
                "coarse": fce < config.COARSE_CELL_EQUIVALENTS,
                "records": [
                    {"date": d, **{k: _r(v) for k, v in region_record(vals[t], w).items()}}
                    for t, d in enumerate(dates)
                ],
            }
        _dump({"product": pid, "method": config.METHOD["id"], "dates": dates, "regions": stats_regions},
              out / "stats" / f"{pid}.json")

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

        sel = vals[:, cell_idx]
        rounded = [[None if np.isnan(v) else round(float(v), config.DISPLAY_DECIMALS) for v in row] for row in sel]
        # Legend class of every cell computed from the UNROUNDED value (same function as the statistics),
        # so the map colour corresponds exactly to the scientific value; null = no data.
        classes = [[None if c < 0 else int(c) for c in classify(row)] for row in sel]
        _dump({"product": pid, "year": year, "dates": dates, "cell_ids": list(range(len(cell_idx))),
               "rounding": 10 ** -config.DISPLAY_DECIMALS, "values": rounded,
               "classes": classes, "classes_from": "unrounded values"},
              out / "values" / f"{pid}_{year}.json")

        src = ex["source_attrs"]
        title = ("[SINTÉTICO] " + prod.title) if synthetic else src.get("04_TITLE", prod.title)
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
            "temporal": {"step": "dekad", "dates": dates},
            "baseline": config.BASELINE,
            "coverage": {"status": "partial", "first": dates[0], "last": dates[-1],
                         "available_dekads": len(dates), "expected_dekads_per_year": 36},
            "limitations": ["partial_history", "partial_extraction", "values_revisable",
                            "spatial_mean_not_spi", "provisional_method", "no_forecast"]
                           + (["era5_no_sea_mask"] if pid == "spa03" else ["chirps_grid_scale"]),
        }
        if synthetic:
            entry["source"] = {"synthetic": True,
                               "note": "Valores generados artificialmente para desarrollo de la interfaz. "
                                       "No representan condiciones reales."}
            entry["licence"] = None
        else:
            entry["source"] = {
                "synthetic": False,
                "url": a["source_url"], "filename": a["source_filename"], "etag": a["source_etag"],
                "last_modified": a["source_last_modified"], "retrieved_utc": a["retrieved_utc"],
                "file_bytes": a["source_file_bytes"], "bytes_transferred": a["bytes_transferred"],
                "product_version": src.get("28_PRODUCT_VERSION"), "extraction": "partial",
                "provider_values_legend": src.get("08_VALUES_LEGEND"),
            }
            entry["licence"] = {**config.LICENCE, "file_licence": src.get("09_LICENSE"),
                                "citation_statement": src.get("10_CITATION_STATEMENT")}
        products_cat.append(entry)
        dates_by_product[pid] = dates
        log(f"{pid}: {len(dates)} dekads, {len(cell_idx)} cells published")

    common = sorted(set.intersection(*(set(d) for d in dates_by_product.values()))) if len(dates_by_product) > 1 else []
    regions_cat = [{"id": rg.id, "name": rg.name, "level": rg.level, "demo": rg.id in config.DEMO_REGIONS,
                    "area_km2": round(region_area[rg.id], 1)} for rg in regions]
    _dump(boundaries.to_geojson(regions, region_area), out / "boundaries.geojson")
    context = boundaries.load_context(boundary_dir=boundary_dir)
    _dump(boundaries.context_geojson(context), out / "context.geojson")

    limitations = list(config.LIMITATIONS)
    if synthetic:
        limitations.insert(0, {"id": "synthetic", "text": "PAQUETE SINTÉTICO: todos los valores son artificiales "
                                                         "y sirven solo para desarrollar la interfaz."})
    catalog = {
        "schema_version": config.SCHEMA_VERSION,
        "package_id": pkg_id,
        "synthetic": synthetic,
        "year": year,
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
        "outlook": {"status": "not_available",
                    "note": "No hay una fuente de perspectivas estacionales validada e integrada (ADR-0017 pendiente)."},
    }
    ol = None if synthetic else outlook.build(regions, log=log)
    if ol is not None:
        catalog["outlook"] = ol["section"]
        for rel, obj in ol["files"].items():
            _dump(obj, out / rel)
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
        "year": year,
        "products": {pid: {"coverage_status": "partial", "first_date": d[0], "last_date": d[-1],
                           "available_dekads": len(d), "expected_dekads_per_year": 36}
                     for pid, d in sorted(dates_by_product.items())},
        "inputs": [{"product": pid, "sha256": h} for pid, h in inputs],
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
