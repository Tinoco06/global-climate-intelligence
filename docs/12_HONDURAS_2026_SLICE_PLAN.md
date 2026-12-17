# 12 — Honduras 2026 Slice: Detailed Build Plan

**Status:** Draft for owner review — **nothing in this plan has been started.** No code, download, installation, or commit has been made for it.  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-17

> **Revision of 2026-12-17 (product reorientation, ADR-0011).** The slice now includes the **AI assistant** (ADR-0016), a **territorial view by department** with Choluteca and Valle as the demonstration case (ADR-0012), and an **outlook area that integrates a source only once it is validated** (ADR-0017). Statements below that exclude AI, forecasts, or regions are superseded by these ADRs. Implementation status and test results are in §14.

This is the active plan for the first functional slice of **Honduras Climate Explorer**. It replaces the milestones of `11_HONDURAS_EXPLORER_PLAN.md` §7 and the phases of `10_HONDURAS_VERTICAL_TECHNICAL_AUDIT.md` §11, and it follows the owner's decisions recorded in `decisions/` (ADR-0001 to ADR-0010). Evidence classes follow the audit: **RE** re-executed during the audit, **HR** historical result recovered from a stored artifact, **NV** not verifiable (no artifact), **PD** pending. **[R]** marks a recommendation or estimate by the author, which is not a decision.

## 1. Purpose and scope

**Purpose.** Prove, on real 2026 data and end to end, that the approved architecture works: an offline Python engine reads the provider's files, computes Honduras statistics, and writes a versioned static package; a static React/TypeScript/MapLibre application renders it in Spanish, with full provenance.

**In the slice**
- Honduras only (ADR-0001); the two products **SPI-3 CHIRPS** and **SPI-3 ERA5**, shown **side by side and never combined** (ADR-0002).
- **2026 data only.** The history is therefore *partial*, and the package and the interface say so, derived from the manifest.
- The nine steps requested: map → select Honduras → SPI-3 CHIRPS → SPI-3 ERA5 → spatial distribution → national statistics → evolution (2026 only) → side-by-side comparison → provenance, date, baseline, and limitations.

**Out of the slice**
- The 1991–2025 backfill (about 7–8 GB; **not started and not authorized**, ADR-0006).
- Other countries, forecasts, AI, NDVI, additional indicators, and the soil-moisture anomaly (ADR-0002, ADR-0008).
- FastAPI, any permanent API, any database (ADR-0003); any external basemap (ADR-0005).
- Hosting and public release.

## 2. Decisions this plan relies on, and what it does not assume

| Relied on | Source |
|---|---|
| Honduras only; two SPI-3 products; side by side; AI and forecasts out | ADR-0001, ADR-0002 |
| Offline Python batch engine; static web app; processed files plus versioned manifest; no API or database | ADR-0003 |
| React, TypeScript, MapLibre GL JS; no external basemap | ADR-0004, ADR-0005 |
| Verbatim partial extractions; no complete NetCDF files; original and processed trees separate | ADR-0006 |
| Natural Earth boundary, documented as not official | ADR-0007 |
| Soil-moisture anomaly excluded; guard test required | ADR-0008 |
| Python 3.12, **conditional on validation** | ADR-0009 |
| Spanish interface prepared for internationalization | ADR-0010 |

**Not assumed:** the aggregation method (DEC-05), percentile definition (DEC-39), comparison statistics (DEC-31), map extent (DEC-36), extract and package formats (DEC-37, DEC-28), frontend tooling (DEC-38), hosting (DEC-33), project licence (DEC-12), the licence-risk acceptance before public release (DEC-34), accessibility and browser targets (DEC-20, DEC-21). They are in §12.

## 3. Data for the slice

### 3.1 Sources
Base: `https://drought.emergency.copernicus.eu/data/Drought_Observatories_datasets/`.

| Product | 2026 file | Dekads at last check (2026-12-17) | `ETag` and `Last-Modified` recorded in `09` §5 |
|---|---|---|---|
| SPI-3 CHIRPS | `GDO_CHIRPS_Standardized_Precipitation_Index_SPI3/ver3-0-0/spc03_m_gdo_20260101_20261021_t.nc` | 30 (2026-01-01 … 2026-10-21) | `"1c934312-662c1104bd37b"`, 2026-12-16 14:26:41 GMT |
| SPI-3 ERA5 | `GDO_ERA5_Standardized_Precipitation_Index_SPI3/ver2-0-0/spa03_m_gdo_20260101_20261201_t.nc` | 34 (2026-01-01 … 2026-12-01) | `"67dfb61-662bf100e9b13"`, 2026-12-16 12:03:27 GMT |

The ETags were checked as unchanged on 2026-12-17 01:34 UTC (**NV**: output exists only in the conversation). **The files can grow or be rewritten before the slice is built**, and the CHIRPS file name will change when new dekads are added. The engine therefore discovers files by listing and records what it finds; the manifest declares the real extents.

### 3.2 Existing samples are not reused for the build
The stored samples cover only 3–5 dekads, carry no `ETag` (audit T2), and are partial. The slice re-extracts all 2026 dekads with full provenance. **The stored samples and results remain useful as golden references** (§10, AC-S06), subject to the source being unchanged.

### 3.3 Download cost
- **Measured in the sample runs (HR):** about 4.0 MB per ERA5 step and 4.2 MB per CHIRPS step, including 1 MiB block rounding and metadata.
- **Slice estimate [R]:** ERA5 34 steps ≈ 136 MB; CHIRPS 30 steps ≈ 126 MB; total **≈ 260 MB upper bound**. A lower bound of **≈ 180 MB** follows from the exact compressed chunk sizes (2.30 MB and 3.21 MB per step), but that measurement is **NV** (audit §4 item 9; it will be saved as a script in WP2).
- **Stored size [R]:** about 1.6 MB (CHIRPS) and about 70 KB (ERA5) of verbatim values.
- **Authorization requested:** about 180–260 MB from the provider's public server, serial and throttled (§12, item 1).

### 3.4 Boundary
Natural Earth 10 m admin-0, version 5.1.1 (ADR-0007), `ADM0_A3 = HND`; 7 polygon parts, 1,184 vertices, valid (**RE**, audit §6.1). Its area on a sphere is 112,641.6 km² (**RE**). Natural Earth's terms require no attribution; a courtesy credit is optional (**RE**).

## 4. Architecture of the slice

```text
Provider's public file tree (HTTPS, Range)
      │  plan → fetch (throttled, resumable, ETag-aware)
      ▼
[ Climate Data Engine — Python 3.12, command line, runs on demand ]
      │ writes                                 │ writes
      ▼                                        ▼
data/original/  (append-only)           data/processed/<package_id>/
 verbatim extracts + source metadata     manifest.json (version, coverage, checksums)
 labelled "partial extraction"           provenance.json · stats · cells · values · boundary
      ▲                                        │ read as static files
      │ rebuildable from                       ▼
      └───────────────────────  [ Static web app — React + TypeScript + MapLibre GL JS ]
```

### 4.1 Engine responsibilities (command line, no server)
1. **plan:** list the provider's files, read `HEAD` metadata, record `ETag`, `Last-Modified`, size, and expected versus available dekads.
2. **fetch:** read the Honduras window of each 2026 dekad by HTTP Range, with retries, backoff, a fixed delay between requests, a descriptive User-Agent, a bounded cache, and a check that the file did not change during the read. Write verbatim extracts with provenance.
3. **build:** compute the cell-weight table once per grid, the national statistics per dekad, and class shares; write the processed package.
4. **verify:** check the source against the extracts (spot-check), and the package against its manifest and checksums.
5. **guards:** refuse any product not on the allow-list (ADR-0008).

### 4.2 Static package (the contract between engine and web app)
Adapted from audit §9.4–§9.6, with no HTTP endpoints:

| File | Content |
|---|---|
| `manifest.json` | package id and version; engine version and commit; per product: first and last date, expected and available dekads, **`coverage_status` = `partial`** and the covered year, checksums of every file |
| `provenance.json` | per product: provider title verbatim, version, variable, units, grid, dekad labelling, data class "Historical indicator", baseline value and **its source (provider configuration, not the file)**, legend limits, licence and attribution text, limitation identifiers; per source file: URL, size, `ETag`, `Last-Modified`, retrieval time; boundary dataset, version, hash |
| `stats_<product>.json` | one record per dekad: date; area-weighted mean; percentiles (if DEC-39 approves publishing them); min; max; share ≤ −1 and ≤ −2; class shares; valid-area fraction; valid area (km²); cell count; missing values as `null` |
| `cells_<product>.json` | static cell geometry with integer `cell_id` (for MapLibre `promoteId`) and the fraction of each cell inside Honduras |
| `values_<product>_<year>` | per dekad, values aligned with the cell order, `float32`, `null` for missing (format per DEC-28) |
| `boundary.json` | the Natural Earth Honduras polygon (and context geometry only if DEC-36 says so) |

At the slice's size the whole package is small (CHIRPS values ≈ 0.5 MB, ERA5 values ≈ 30 KB, **estimates [R]**).

### 4.3 Web app responsibilities
Load the manifest and verify checksums; render coverage from the manifest; draw Honduras and the cells with MapLibre using **local sources only**; compute nothing scientific in the browser except colouring by the provider's class limits; show tables as alternatives to the map and charts; read all text from locale resources (Spanish).

### 4.4 Proposed directory structure (not created)
```text
global-climate-intelligence/
├── docs/                 documentation; decisions/ holds the ADRs
├── engine/               Python 3.12 package and command line; config/honduras.json (allow-list: spc03, spa03); tests
├── web/                  React + TypeScript + MapLibre; src/{data,map,views,i18n}; locales/es; tests
├── reference/            committed, small: validation scripts verbatim, golden results (SPI only), metadata extracts, source manifests, lock files, synthetic fixtures
└── data/                 NOT in Git: original/, processed/, cache/
```
`.gitignore` will need rules for these trees (WP1). Nothing is changed now.

## 5. Work packages

Dependencies run in order unless stated. Sizes are the author's rough **relative** judgment [R]; no calendar is given because capacity is unknown (DEC-14).

### WP0 — Approvals before any work (owner)  *(size S)*
Decisions listed in §12 that block WP1–WP4. **Exit:** answers recorded in `04` §10.1 and, where significant, in new ADRs.

### WP1 — Environment and repository foundation  *(size M; needs the Python 3.12 install method and the repository structure approved)*
1. Install Python 3.12 by the approved method, and create an environment with the pinned dependencies (numpy 2.0.2, h5py 3.14.0, shapely 2.0.7, pyshp 3.1.10) and a lock mechanism.
2. **Validate ADR-0009's condition:** run the synthetic test and reproduce the 13 stored statistics from the stored samples on Python 3.12, offline. Record versions. If they fail, stop and revisit ADR-0009.
3. Create the directory structure (§4.4), `.gitignore` rules for `data/`, `web/node_modules`, build outputs, and caches.
4. Select and approve frontend tooling (DEC-38).
**Exit:** the offline reproduction passes on 3.12 and is recorded.

### WP2 — Preserve the evidence  *(size S)*
Per audit §8.1: copy the four validation scripts verbatim with hashes; copy the **SPI** golden results (8 files, ≈ 22 KB); extract metadata (three product entries from the provider configuration, geoBoundaries `gb_meta.json`, Natural Earth `VERSION`); record source manifests; write the unsaved scripts as files (chunk-size measurement, the equivalent of the "76 checks", the 72-file survey with `ETag`). **No soil-moisture file is copied.** Fixtures: synthetic always; real-data fixtures only per DEC-41.
**Exit:** `reference/` contains the evidence and a hash manifest.

### WP3 — Engine core  *(size L)*
Modules: range reader (hardened), sources, extract, catalog, zonal, validate, package, command line, guard.
- **Tests first for the scientific core:** the synthetic cases of `gci_synthetic_test.py` plus a polygon smaller than a cell, an island part, an all-missing window, and a cell partly covered with a missing neighbour.
- Verify, **PD**, that the provider's server honours `If-Range`/`ETag` conditional reads (not tested so far).
**Exit:** unit tests pass on Python 3.12; the allow-list guard test passes.

### WP4 — First real run for 2026  *(size M; needs the 2026 download authorization)*
1. `plan`: record `ETag` and extents of the two 2026 files.
2. `fetch`: extract every 2026 dekad for both products (≈ 180–260 MB).
3. `verify` and `build`.
4. Integrity checks: consecutive dekads with the 1st/11th/21st pattern (**PD** until run), expected counts, value ranges, identical missing mask across dekads, no soil-moisture identifier anywhere.
5. Golden comparison for 2026-10-21 (§10, AC-S06). **If the `ETag` differs from the recorded one, the engine reports a discrepancy and does not silently replace the goldens.**
**Exit:** a package with `coverage_status = partial` exists, with provenance and checksums, and the golden check is reported either as met or as an explained discrepancy.

### WP5 — Web foundation  *(size M; can start after the package schema is fixed, in parallel with WP4)*
React and TypeScript application; Spanish locale resources and the internationalization mechanism; manifest loader with checksum verification; coverage guard; MapLibre with a style that has no external source; Honduras boundary and cell layers; a test of zero external requests.
**Exit:** the app renders the Honduras boundary and a cell layer from a package, with no external request.

### WP6 — Views  *(size L)*
1. **Map and selection:** Honduras selectable by pointer and keyboard (extent per DEC-36).
2. **Product views:** SPI-3 CHIRPS and SPI-3 ERA5, each in its own view.
3. **Spatial distribution:** cells coloured by the provider's class limits; distinct no-data style; legend with units; date selector restricted to the manifest; the default date and each product's last date shown explicitly.
4. **National statistics:** the fields of §4.2, the valid-area fraction, a method link, and a table.
5. **Evolution:** each product's 2026 series with first and last dates from the manifest, labelled partial; a table alternative.
6. **Side-by-side comparison** on the common period only (see §7).
7. **Provenance and limitations panel** (see §8), reachable in at most two interactions.
**Exit:** the nine-step journey works on the real 2026 package.

### WP7 — Quality  *(size M)*
Contract tests (package schema, rejection of a tampered file), end-to-end tests, accessibility checks at the agreed level (DEC-20), and the guards (§10): soil-moisture, no combination, no external request, partial-coverage. Tooling per DEC-32 and DEC-38.

### WP8 — Documentation and reproducibility  *(size M)*
Methods document (aggregation, percentiles, boundary limitations), runbook, README update, requirement and acceptance updates, and a **clean-machine reproduction by a person who did not write the instructions**. ADRs for any new significant decision.

## 6. Spatial distribution and statistics (specification)

- **Classes:** the provider's `values_legend`: ≤ −2, −2 to −1.5, −1.5 to −1 (drier than normal); −1 to 1 (near normal); 1 to 1.5, 1.5 to 2, ≥ 2 (wetter than normal) (**HR/M**, `09` §6). The palette is the project's own, colour-blind-safe, and documented; the provider's palette was not found (**[U]**). A palette is a low-risk, reversible choice.
- **Method:** the exact area-weighted mean with a valid-area fraction (M3) is recommended and is **not yet approved** (DEC-05). The audit showed it is deterministic, matches a hand calculation, and that its area approximation is negligible for Honduras (≤ 7.4·10⁻⁶ index units) (**RE**).
- **Wording:** the national value is "area-weighted mean of the cell values", **not** "the SPI of Honduras" (a spatial mean of standardized values is not itself standardized, audit S5).

## 7. Comparison (specification)

- **Side by side**, on the **common period** only. At the last check this is 2026-01-01 … 2026-10-21 (30 dekads); the manifest computes it.
- Two separate panels with the **same colour scale and date**. No combined series, no average, no resampling of one grid onto the other, no difference map (the grids are 0.05° and 0.25°).
- A neutral note that the products differ in input data, resolution, and coverage, and that on the one sample date checked (2026-10-21) they disagreed (**HR**: mean −1.085 vs −0.651; 51.1 % vs 23.9 % of area ≤ −1). The interface does not say which is right.
- **No agreement statistic** (correlation and similar) until the owner decides (DEC-31).

## 8. Provenance and limitations (minimum content)
Provider and product titles as in the files; version; baseline **1991–2020, with its source "provider product configuration; not stated in the files"** (**RE**); dekad labelling (first day of the period) (**M**); units `dimensionless`; resolution; data class "Historical indicator"; source `ETag` and retrieval time; licence and attribution; and these limitations:
- The extracts are **partial extractions, not complete original files** (ADR-0006).
- The boundary is **Natural Earth, not an official national boundary**; it differs from geoBoundaries by about 2.2 % of area and up to about 20 km along some edges; positional accuracy was not verified; it includes small remote islets whose status was not verified; statistics depend on it only marginally for Honduras and this must not be generalized (ADR-0007).
- The CHIRPS-based product's title says "actualized", and the files do not define the term, nor how the 3-month accumulation relates to a dekad (**[U]**; quote the provider).
- CHIRPS v3 uses ERA5 in parts of its processing (`06` §3), so agreement between the products is not independent confirmation.
- The ERA5-based product has no sea mask, and 28 % of Honduras's area lies in partially covered cells (**HR**).
- The CHIRPS-based series ends 2026-10-21 and the ERA5-based series 2026-12-01 at the last check.
- Source files can be revised, so past values may change on re-ingest (**M**).
- The history shown is **2026 only**.
- Licence: credit "(c) European Union, Joint Research Centre", a CC BY 4.0 link, and a notice that the data were modified (country aggregation); the CEMS notice from the provider's terms may also be shown. The residual risk is pending DEC-34 before any public release.

The Spanish wording needs scientific review (DEC-42).

## 9. Candidate decisions for tooling (not chosen)
For DEC-38 and DEC-32 the owner should decide, with each dependency's licence verified (REQ-NFR-008): the build tool and development server; linting; the unit, end-to-end, and accessibility test tools; the internationalization library; and how Python 3.12 is installed (the official installer, a version manager, or another method) and how dependencies are locked. **None has been evaluated, and licences of React, TypeScript, MapLibre GL JS, and their dependencies have not been verified.**

## 10. Acceptance criteria of the slice (proposed; [P] until approved)

| ID | Criterion | Verification |
|---|---|---|
| AC-S01 | The app renders the Honduras boundary and cells from local data; the MapLibre style references no external source | Static check and network log |
| AC-S02 | Honduras is selectable by pointer and by keyboard (extent per DEC-36) | End-to-end |
| AC-S03 | SPI-3 CHIRPS and SPI-3 ERA5 each open in their own view, with the provider's titles | End-to-end |
| AC-S04 | The spatial view colours cells by the provider's class limits; missing cells have a distinct style; the legend shows units; the date selector offers only manifest dates; the default date and each product's last date are explicit | End-to-end, contract |
| AC-S05 | National statistics show the fields of §4.2 with the valid-area fraction and a table alternative; values equal the package | End-to-end, contract |
| AC-S06 | For 2026-10-21 the engine reproduces the golden values within 0.0005 (Natural Earth: SPI-3 CHIRPS −1.085, SPI-3 ERA5 −0.654), **provided the source `ETag` is unchanged**; otherwise it reports a discrepancy and does not update the goldens | Golden |
| AC-S07 | The evolution view shows each product's 2026 series, first and last dates from the manifest, labelled partial; nothing is extrapolated; a table alternative exists | End-to-end |
| AC-S08 | The comparison uses the common period computed from the manifest, shows two separate panels, no combined series, and a neutral note; no agreement statistic unless DEC-31 approves it | End-to-end, guard |
| AC-S09 | The provenance panel opens in at most two interactions and shows every field of §8 | End-to-end |
| AC-S10 | The limitations of §8 appear in the interface | End-to-end |
| AC-S11 | A manifest marked `partial` cannot produce wording of complete history; a test with a modified manifest confirms it | Contract |
| AC-S12 | Missing values stay missing: no interpolation, filling, or extension past a product's last date | Integrity |
| AC-S13 | `verify` and the app both check package checksums; a tampered file is rejected with a clear message | Contract |
| AC-S14 | A spot-check of at least 5 dekads per product (number proposed) re-read from the remote file equals the extracts | Spot-check |
| AC-S15 | Two builds from the same extracts produce identical checksums | Reproducibility |
| AC-S16 | The soil-moisture guard passes: only `spc03` and `spa03` are allowed; no soil-moisture identifier appears in configuration, package, interface text, or tracked paths | Guard (ADR-0008) |
| AC-S17 | The running app makes no network request outside its own origin | End-to-end (ADR-0005) |
| AC-S18 | The repository contains no API server and no database, and the app works when served as static files | Inspection, end-to-end |
| AC-S19 | Spanish text is complete; no user-facing string outside locale resources; a test locale can be added without code changes (REQ-NFR-015) | Scan, test |
| AC-S20 | Accessibility: keyboard path for the full journey; table alternatives for the map and charts; automated scan clean at the level set by DEC-20 | Accessibility |
| AC-S21 | Every extract records URL, `ETag`, `Last-Modified`, retrieval time, and a statement that it is a partial extraction | Contract (ADR-0006) |
| AC-S22 | A person who did not write the instructions reproduces the package from a clean machine | Recorded dry run |
| AC-S23 | The engine's tests pass on Python 3.12 with the pinned dependencies | Test run (ADR-0009) |
| AC-S24 | The boundary is Natural Earth 5.1.1, and its non-official status and limitations are shown | Inspection, end-to-end (ADR-0007) |

**Definition of done for the slice:** AC-S01 to AC-S24 evidenced; every [P] criterion approved or removed by the owner; reports of what was tested, with failures; and updated documentation and ADRs.

## 11. Risks of the slice

| ID | Risk | Evidence | Mitigation |
|---|---|---|---|
| RS1 | The provider rewrites or extends the 2026 files before or during the build | Files rewritten in place (**HR**) | Record `ETag` at `plan`; conditional reads; discrepancy report; goldens tied to `ETag` |
| RS2 | The geospatial dependencies fail on Python 3.12 | Only wheel availability checked (**RE**) | WP1 offline reproduction before any engine code; revisit ADR-0009 |
| RS3 | The server may not honour conditional range reads | Untested (**PD**) | Test in WP3; fall back to checking `ETag` before and after |
| RS4 | MapLibre updates of about 4,000 cells may be slow | Untested (**PD**) | Measure in WP5; alternatives are a different layer structure |
| RS5 | A WebGL map is not accessible by itself | Known limitation | Tables as alternatives; DEC-20 |
| RS6 | The two products disagree and users may read one as correct | **HR** | Neutral presentation; limitation texts; no agreement statistic without approval |
| RS7 | The Spanish scientific wording is inaccurate | No reviewer assigned (DEC-42) | Review before any release |
| RS8 | Terms such as "actualized" and the 3-month accumulation are undefined | **PD** | Quote the provider and mark as unverified |
| RS9 | Dependency licences are unverified | **PD** | Verify before adoption (REQ-NFR-008) |
| RS10 | Scope creep toward other countries or products | Owner constraint | The slice's exit criteria; ADR-0001, ADR-0002 |
| RS11 | Soil-moisture content enters the package by accident | ADR-0008 | Allow-list guard test |
| RS12 | History shown only for 2026 could be mistaken for the full record | Owner constraint | `partial` manifest status, labelling, AC-S11 |

## 12. Decisions that still need the owner's approval

**Needed before work starts (WP0)**

| # | Decision | Options and trade-offs | Recommendation [R] |
|---|---|---|---|
| 1 | **Confirm the start of Phase 1** and **authorize downloading the 2026 data** (≈ 180–260 MB, serial, throttled) (DEC-29, stage 1). The 1991–2025 backfill stays unauthorized | Authorize; defer | Authorize 2026 only |
| 2 | **How to install Python 3.12** and how to lock dependencies (DEC-26, part of ADR-0009) | Official installer; a version manager; another method. Each changes this machine or adds a tool | Needs your choice; the validation condition of ADR-0009 depends on it |
| 3 | **Approve the aggregation method** (DEC-05): exact area-weighted mean with a valid-area fraction (M3) | M3; a simpler method; another | M3, on the audit evidence (limited to Honduras) |
| 4 | **Map extent** (DEC-36): Honduras only, or Honduras with other countries as non-selectable context | Honduras only; Honduras with context | Honduras only is the smallest; context is needed only if "select Honduras" must be literal |
| 5 | **Format of the verbatim extracts** (DEC-37) | NetCDF-4 (keeps source attributes); NumPy archive; another | NetCDF-4 via the existing HDF5 dependency |
| 6 | **Package format details and storage location** (DEC-28) | JSON plus typed arrays; Parquet or Zarr; commit generated data or keep it as build output | JSON plus typed arrays; generated data not committed |
| 7 | **Frontend build tooling and i18n library** (DEC-38), and test and CI tooling (DEC-32) | See §9 | Minimal set, each dependency justified |

**Needed before the app is built (WP5–WP7)**

| # | Decision | Recommendation [R] |
|---|---|---|
| 8 | Definition of weighted percentiles, and whether to publish them (DEC-39) | Adopt a documented, published definition, or publish no percentiles in the slice |
| 9 | Accessibility target and browser matrix (DEC-20, DEC-21) | Needs your input |
| 10 | Who reviews the Spanish scientific wording (DEC-42) | Needs your input |
| 11 | Whether comparison statistics are shown (DEC-31) | Side-by-side only for the slice |
| 12 | Whether small real-data fixtures are committed (DEC-41) | Synthetic fixtures until DEC-34 |

**Can wait until after the slice**

| # | Decision |
|---|---|
| 13 | Hosting and deployment (DEC-33), project licence (DEC-12), update cadence and revision policy (DEC-35) |
| 14 | Acceptance of the residual licence risk before any public release (DEC-34) |
| 15 | Soil-moisture-derived content in repository documents at public release (DEC-40) |
| 16 | Authorization of the 1991–2025 backfill (DEC-29, stage 2) |
| 17 | Team capacity and target date (DEC-14); audience (DEC-01) |
| 18 | Numbers `05` and `08` remain unassigned (DEC-18) |

## 13. What this plan does not establish
- Nothing here has been built or tested; every size is a rough relative judgment.
- The download cost is an estimate; its lower bound rests on a measurement that exists only in the conversation (NV).
- Python 3.12 compatibility has been checked only as wheel availability, not by running the code.
- The behaviour of the conditional reads and of MapLibre with about 4,000 cells has not been tested.
- The two products' behaviour over the full 1991–2026 record has not been examined; the slice covers 2026 only.
- Whether the provider revises published values has not been measured.
