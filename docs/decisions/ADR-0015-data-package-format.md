# ADR-0015 — Data layout and static package format

**Status:** Accepted (implementation decision, 2026-12-17; reversible). The aggregation method is **provisional pending owner confirmation (DEC-05)**.  
**Date:** 2026-12-17  
**Related:** ADR-0003, ADR-0006, ADR-0008, ADR-0012; resolves DEC-28 and DEC-37

## Decision
**Layout (none of it in Git):**
- `data/original/` — append-only. Verbatim **partial extractions** of the provider's files, as **NetCDF-4/HDF5** files (written with h5py, CF-style coordinates and attributes), with provenance attributes: source URL, `ETag`, `Last-Modified`, retrieval time, and the statement that the file is a partial extraction. Boundary archives (Natural Earth) are stored here unchanged.
- `data/processed/<package_id>/` — rebuildable from `data/original/`: the static package.
- `web/public/data/` — a copy of the current package published for the web app.

**Package files (JSON):**
- `manifest.json`: package id, schema version, engine version, creation time, coverage per product (`partial` or `complete`, first and last date, dekad counts), and SHA-256 of every file.
- `catalog.json`: products, regions, legend classes, provenance, licence and attribution, limitations.
- `stats/<product>.json`: per region and dekad, the area-weighted mean, minimum, maximum, share of area ≤ −1 and ≤ −2, class shares, valid-area fraction, valid area (km²), and full-cell equivalents. Missing values are `null`.
- `cells/<product>.geojson`: the grid cells touching Honduras, with an integer id and the fraction inside the country.
- `values/<product>_<year>.json`: per dekad, cell values aligned with the cell ids, **rounded to 3 decimals for display**; statistics are computed from the unrounded values.
- `boundaries.geojson`: country and departments (Natural Earth 5.1.1).

**Method:** the exact area-weighted mean over valid cells with the valid-area fraction (M3; validated in `09` and the audit). **Provisional until the owner confirms DEC-05.** Percentiles are **not** published (DEC-39 open).

**Guards:** the product allow-list is `spc03` and `spa03` only (ADR-0008).

## Consequences
- Generated data never enters Git. What enters the public repository is code, documentation, and small synthetic fixtures.
- Rounding display values to 0.001 index units is documented in the package.

## Amendment (2026-12-16): schema 1.1
`values/<product>_<year>.json` also carries `classes[dateIndex][cellIndex]`: the legend class of each cell computed by the engine from the **unrounded** value, with the same function that produces the statistics' class shares (`null` = no data). The web app colours the map only from these classes, so a display value rounded to 0.001 can never be classified differently from the scientific value. The loader rejects packages without them. A test checks that the published classes reproduce the statistics' class shares.

## Amendment (2026-12-17): schema 1.2
The package may also carry `context.geojson`: the countries around Honduras (Natural Earth admin-0, clipped to the map extent and simplified), drawn in the web map as geographic context only. It holds no values or statistics. It is listed in the manifest and verified by the loader. Packages without it still load. Details and limits: ADR-0018 §11.
