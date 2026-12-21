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

## Amendment (2026-12-19): schema 2.0.0, multi-year package
**Status:** Accepted. Owner decisions of 2026-12-19: schema 2.0.0 approved ("Aprobar 2.0.0"); the history backfill authorized in stages, a 2025 pilot first and then 1991–2024 ("Sí, tras el piloto", DEC-29 stage 2); years are compared **side by side only** ("Solo lado a lado"): no ranks, records, differences, period means or percentiles between years. Design: `docs/research/2026-12-17-historial-1991-2025-diseno.md` §3–§5, with the changes below. Incompatible with 1.x: engine and web migrate together.

**Files.** Unchanged: `boundaries.geojson`, `context.geojson`, `cells/<p>.geojson` (one per product; the grid must be identical in every year), `outlook/`. Per product and year:
- `stats/<p>_<year>.json`: the 1.2 `stats/<p>.json` object for that year's dates only, plus `"year"`.
- `values/<p>_<year>.json`: as in 1.2 (with the 1.1 `classes`).

**`catalog.json`.** `schema_version` "2.0.0". `years` (ascending) and `default_year` (the last year) replace `year`. `common_period` spans every year. For each product:
- `temporal.dates`: every dekad of every year, ascending.
- `coverage`: `status` ("complete" when no dekad is missing from 1 January of the first year to `last`, else "partial"), `first`, `last`, `available_dekads`, `expected_dekads`, `missing_dates`, and `years: [{year, available, expected, status}]` with `status` "complete" (36 dekads), "year_to_date" (the last year, consecutive up to the last dekad in the provider's file) or "incomplete" (gaps, listed in `missing_dates`). A gap is never filled.
- `sources`: one record per year, inline (instead of the design's separate `sources/<p>.json`): `year`, `url`, `filename`, `etag`, `last_modified`, `retrieved_utc`, `file_bytes`, `bytes_transferred`, `extraction_sha256`, `product_version`, `software_version`, `software_run_time`, `update_status`, `extraction`, `provider_values_legend`. A synthetic package has `{year, synthetic: true}`.
- `licence` as in 1.x. The build fails if the product version, licence, citation statement or grid differ between years.

**Limitations** are generated from the coverage. "Solo se procesó 2026" is replaced by the period actually covered. New, subject to the Spanish wording review (DEC-42): the provider's baseline period 1991–2020 includes the years being compared (from the provider's configuration, not stated in the files); the provider's software version changes between years (listed from the sources, only when it does); and no statistics between years are computed.

**`manifest.json`.** `years`, `default_year`; per product `coverage_status`, `first_date`, `last_date`, `available_dekads`, `expected_dekads`, `missing_dates`; `inputs: [{product, year, sha256, etag}]`; `files` as before.

**Id.** `hnd-<first year>-<last year>-<hash10>` (`hnd-<year>-<hash10>` for one year), seeded by the engine version, the schema, every input (product, year, SHA-256), the boundaries, the outlooks and `synthetic`.

**Checks.** The 2026-10-21 goldens stay when 2026 is included. Past years are cross-checked offline against the verbatim `reference/validation-scripts/gci_zonal.py` (|Δ| ≤ 1·10⁻⁶ for the M3 mean). Method M3 stays provisional (DEC-05), with no percentiles (DEC-39).

**Web.** Loads only 2.x and refuses 1.x with a clear message. It loads the default year at start and other years on demand, each file checked against the manifest (size, SHA-256) before use. A file that fails the check stops the app, as today.

## Amendment (2026-12-19): schema 2.1.0, outlook seasons
This is a minor version: only the optional `catalog.outlook` section changes, and the rest of the 2.0.0 contract stays as it is. The section now holds every stored season of the seasonal outlook. The details are in the ADR-0017 amendment of the same date.
- Files are `outlook/<source>_<variable>_<YYYY-MM>.json`.
- The section gains `seasons[]`, `default_target`, `lead_note` and `predictability_note`, and drops the top-level `valid`.
- The web accepts every 2.x package and reads a 2.0 outlook as a single season.
- The package id changes with the schema version, as before. The engine version stays 0.1.0, because the extraction code did not change and the backfill under way keeps stamping the same version.

## Amendment (2026-12-19): schema 2.2.0, cross-year compendium
Owner decision recorded in ADR-0024.
- New files `compendium/<product>.json` and a catalog section `compendium`. Both exist only when at least 30 complete years precede the last year.
- New limitation id `cross_year_scope`, which replaces `no_cross_year_statistics` when a compendium exists.
- `verify` recomputes the compendium from the stats files.
- The change is additive: the web keeps reading 2.0 and 2.1 packages, which have no compendium.

## Amendment (2026-12-19): schema 2.3.0, ENSO analog years
Owner decision recorded in ADR-0025.
- New file `enso/roni.json`: the RONI seasons from 1990 with their source (URL, SHA-256, dates), the El Niño episodes, the analog rule and its members, and the current episode.
- The catalog gains an `enso` section.
- `verify` recomputes the episodes and the analogs from the stored seasons.
- The change is additive: packages built without a stored RONI file have `enso.status = "not_available"`, and the web keeps reading 2.0–2.2.
