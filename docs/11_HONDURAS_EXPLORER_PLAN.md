# 11 — Honduras Climate Explorer: Technical Plan (superseded in part)

**Status:** **Superseded in part on 2026-12-17.** It is kept as the **evidence record** for the first vertical (data availability §3, measured costs §3.3, risks §12). The **active plan** is `12_HONDURAS_2026_SLICE_PLAN.md`. Originally a draft proposal; this document was renumbered from `10_HONDURAS_EXPLORER_PLAN.md` to resolve a numbering clash with `10_HONDURAS_VERTICAL_TECHNICAL_AUDIT.md`.  
**Project:** Global Climate Intelligence (GCI)  
**Note (2026-12-17, later):** the product was reoriented (ADR-0011), so AI and outlooks are back in the first MVP; see `12_HONDURAS_2026_SLICE_PLAN.md` and `08_SYSTEM_ARCHITECTURE.md`.  
**Last updated:** 2026-12-17

> **What the owner's decisions of 2026-12-17 changed** (see `decisions/`): the architecture is now an **offline Python batch engine plus a static React/TypeScript/MapLibre application** (ADR-0003, ADR-0004), not the framework-free application recommended in §5 and §13 (DEC-27); there is **no external basemap** (ADR-0005); the boundary is **Natural Earth** (ADR-0007, resolves DEC-30); **side-by-side comparison without combining** is approved and **AI and forecasts are out of the first MVP** (ADR-0002, DEC-24); the interface is **Spanish with i18n** (ADR-0010, DEC-25); Python **3.12** is the initial version, conditional on validation (ADR-0009, DEC-26); extracts are **verbatim partial extractions** (ADR-0006); the **soil-moisture anomaly is excluded from the public product** with a required guard test (ADR-0008), so the soil-moisture mentions below are an internal record. The milestones in §7 are **replaced** by the plan in `12`; the historical backfill is **not started**. The status of each decision DEC-24 to DEC-35 is in `04_MVP_SCOPE.md` §10.1. Statements below that conflict with these decisions are historical and are not edited.

This plan defines the first functional vertical of GCI, **Honduras Climate Explorer**, and the minimum architecture, modules, tests, and decisions needed to build it end to end. It builds on `09_DATA_ACCESS_VALIDATION.md` (executed evidence), `06_DATA_SOURCES.md`, `03_PRODUCT_REQUIREMENTS.md`, `04_MVP_SCOPE.md`, and `AGENTS.md`. Evidence labels follow `09` §1: **[T]** tested, **[M]** read from provider machine-readable data, **[V]** verified earlier on provider pages, **[U]** unverified, **[R]** recommendation or analysis. Anything marked [R] or listed in §13 needs owner approval.

## 1. Vertical definition and constraints

**Journey (as requested):** 1. see a map → 2. select Honduras → 3. consult SPI-3 CHIRPS → 4. consult SPI-3 ERA5 → 5. see the spatial distribution → 6. read national statistics → 7. see the historical evolution → 8. compare both products → 9. see provenance, date, baseline, and limitations.

**Constraints (from the owner)** and how this plan honours them:

| Constraint | How the plan honours it |
|---|---|
| Do not wait for JRC | No provider contact is planned. The licence position used is in §9 and carries a stated residual risk. |
| No accounts or credentials | Only the public, unauthenticated GDO file tree is used **[T]**. |
| Soil moisture excluded while its licence conflicts | `smang` is not in the pipeline configuration, and a release check fails if any `smang` artifact or string appears in the published package (AC-H14). The sample files from the validation remain outside the repository. |
| Do not invent missing data | Missing cells stay missing (`null`); no interpolation, no gap filling, no extrapolation past each product's last date (§7). |
| Do not mix CHIRPS and ERA5 | Two separate datasets, separate panels and series, never averaged, merged, resampled into each other, or shown as one value. See the interpretation below. |
| Do not present a sample as full history | The published package declares its own temporal coverage, and the interface renders coverage from that declaration. A partial package is labelled "partial" (AC-H08). |
| Keep traceability and reproducibility | Per-file source identifiers, pinned tools, deterministic outputs, and golden tests that reproduce the validated numbers (§8, §10). |
| No unrelated features | AI explanations, forecasts, other countries, and soil moisture are out of this vertical (§2). |

**Interpretation to confirm (DEC-24).** Step 8 says "compare" and the constraints say "do not mix". This plan reads that as: **side-by-side comparison with explicit differences, never a blended or averaged product**. If "mix" was meant to also forbid comparative statistics between the two products, §6.6 shrinks to side-by-side display only.

## 2. Scope boundaries

**In:** Honduras only; two products (SPI-3 CHIRPS, SPI-3 ERA5) from the GDO file tree; spatial grid view; national statistics; history; comparison; provenance and limitations panel; a world map used only to select Honduras.

**Out of this vertical:** other countries (the world map shows them as unavailable); soil moisture; forecasts and outlooks; AI explanations (approved for the wider MVP in A3, deferred here as an unrelated feature — **confirm in DEC-24**); user accounts; data export or API for third parties; other SPI accumulation periods; the GeoTIFF/ZIP route.

## 3. What exists today (evidence gathered 2026-12-17)

### 3.1 Data on disk
Only **samples** exist, all in `/tmp` (outside the repository, ephemeral) **[T]**:

| Sample | Dekads | Window |
|---|---|---|
| SPI-3 CHIRPS (`spc03`) | 2026-10-01 … 2026-10-21 (3) | 102 × 134 cells |
| SPI-3 ERA5 (`spa03`) | 2026-10-21 … 2026-12-01 (5) | 20 × 26 cells |
| Soil moisture (`smang`) | 2026-10-21 … 2026-12-01 (5) | 102 × 134 (**not to be used**) |

**There is no historical data on disk.** The vertical cannot show history until the backfill in §7 runs.

### 3.2 Data available at the source (checked 2026-12-17 01:34 UTC)
| | SPI-3 CHIRPS | SPI-3 ERA5 |
|---|---|---|
| Folder / version | `…SPI3/ver3-0-0` | `…SPI3/ver2-0-0` |
| Yearly files | 36 (1991–2026), no gaps **[T]** | 36 (1991–2026), no gaps **[T]** |
| Temporal coverage | 1991-01-01 … **2026-10-21** | 1991-01-01 … **2026-12-01** |
| Dekads | 35 × 36 + 30 = **1,290** | 35 × 36 + 34 = **1,294** |
| Common period | 1991-01-01 … 2026-10-21 (**1,290** dekads) | |
| Grid | 0.05°, 2400 × 7200, lat ±60° | 0.25°, 720 × 1440, global |
| Cells touching Honduras | ≈ 4,050 | ≈ 206 |
| Config `endDay` today | 2026-12-01 (differs from the files; unexplained) | 2026-12-01 |
| ETags vs `09` §5 | unchanged **[T]** | unchanged **[T]** |

**Homogeneity across all 72 yearly files [T]** (metadata of each file read; 75 MB transferred): every full year has 36 time steps; the grid, chunking, and product version are identical in every year; `09_LICENSE` is "Creative Commons Attribution v4" in all 72; the citation text is **byte-identical in all 72** (same hash) and states CC BY 4.0; update status is "final" in all 72; the embedded extent attribute of the CHIRPS files says ±50° in all 36, although the grid spans ±60° (known stale metadata, `09` §6). **The licence conflict found in the soil-moisture file does not appear in the SPI files.**

### 3.3 Real cost of the history (measured)
The exact compressed size of the chunk containing Honduras was read from the HDF5 index for every step of 2025 **[T]**:

| | Per step | Per full year | Share of the yearly file | Estimated full history |
|---|---|---|---|---|
| SPI-3 CHIRPS | 2.30 MB (one 2048² chunk) | 82.9 MB | 14.5 % | ≈ 3.0 GB, plus per-file index traffic and 1 MiB block rounding: **≈ 3.5–4 GB** **[R]** |
| SPI-3 ERA5 | 3.21 MB (one global chunk) | 115.5 MB | **100 %** | ≈ 4.2 GB (range reading saves nothing here) **[R]** |

**Backfill total ≈ 7–8 GB, serial, roughly 1–2 hours at the 1–1.6 MB/s throughput seen in the validation [R].** It is a one-time load; updates are about 3 MB per product per dekad.

### 3.4 Tools on this machine [T]
Python **3.9.6** only (the system interpreter; the validation worked, but 3.9 is old — verify its support status before relying on it **[U]**); Node **v26.15.0** and npm via nvm; `git`. Not installed: `uv`, `pyenv`, `brew`, `docker`, `gh`.

## 4. Reusable components and gaps

Reuse is assessed from the four validation scripts (`09` appendices, 395 lines total).

| Component | Reuse | Needed changes |
|---|---|---|
| `HttpRangeFile` (range reader) | **Reuse the idea and most of the code** | Add retries with backoff and a politeness delay; detect a file changing mid-read (conditional reads using `ETag`); bound the block cache; configurable User-Agent; no hard-coded paths. Currently none of these exist **[T]**. |
| `gci_inspect` (metadata dump) | Reuse as a metadata/provenance extractor | Return structured data instead of printing; skip unneeded output |
| `gci_extract` (window extraction) | Reuse the window logic | Select time ranges by date or year, not only "last N"; derive the window from the boundary's bounding box; remove the hard-coded import path; write an intermediate format |
| `gci_zonal` (country statistics) | **Reuse the M3 method**, which was verified against a hand calculation **[T]** | Compute cell weights **once per grid** and apply them to all dekads; keep M1/M2/M4 only as test comparisons; add area-class shares; structured output |
| `gci_synthetic_test` | Reuse as the seed of the unit tests | Add cases: a polygon smaller than one cell, an island part, all-missing cells, a cell with partial coverage |
| Boundary loaders (Natural Earth zip, GeoJSON) | Reuse | Validate geometry; record dataset version and licence |
| Result JSON from the validation | **Do not reuse as a schema** | Ad hoc; replaced by the package in §5. Use the validated numbers only as **golden values** for regression tests (§10) |

**Missing and to build:** source catalog and coverage manifest; resumable throttled orchestration; integrity checks (consecutive dekads, ranges, mask consistency); the static data package and provenance writer; the entire web interface; tests, CI configuration, and documentation.

## 5. Minimal architecture

**No microservices, no database, no API server, no runtime dependency on third-party services.** One offline batch pipeline produces a static data package, and a static web application reads it. This follows from the evidence: the whole Honduras data set is small (§5.3), the source changes at most every ten days, and a static design makes the result inspectable and reproducible.

```text
GDO public file tree (HTTPS, Range)
        │  discover → fetch windows (throttled, resumable, ETag-aware)
        ▼
[ Pipeline (batch CLI, runs on demand) ]
   catalog → extract window → verify → zonal statistics (M3) → export
        │                                   │
        ▼                                   ▼
 local cache (outside Git)          static data package (versioned)
 - raw windows per file+ETag        - manifest.json  (coverage, checksums)
 - run log                          - provenance.json
                                    - stats_<product>.json
                                    - grid_<product>_<year> (typed array)
                                    - boundaries.geojson (world + Honduras)
        │
        ▼
[ Static web application ]  → map → Honduras → grid, stats, history, compare, provenance
```

### 5.1 Principles
1. **Derived data are deterministic.** The same cached inputs and configuration give byte-identical packages. Timestamps live in provenance, not inside hashed data.
2. **The interface trusts only the manifest.** Coverage, dates, and labels come from the package, never from constants in the interface code.
3. **No external requests at runtime** (no basemap tiles, fonts, analytics, or CDNs) — fewer privacy, availability, and licence concerns [R] (DEC-17).
4. **One product per dataset.** Separate files, separate code paths for presentation, and no function that takes both products' values as one input except the documented comparison statistics (§6.6).

### 5.2 Data package (schema v0, proposed)
| File | Content |
|---|---|
| `manifest.json` | package version; pipeline version (Git commit); per product: first and last date, number of dekads, number of expected dekads, **coverage status** (`complete` or `partial`), checksums of every file |
| `provenance.json` | per product: provider, product name and version, variable, units (`dimensionless`), grid resolution, temporal resolution and dekad labelling, data class, baseline value and **where it was read** (product configuration, not the file), licence and attribution text, limitations; per source file: file name, size, `ETag`, `Last-Modified`, retrieval time; boundary dataset, version, licence |
| `stats_<product>.json` | one record per dekad: date; area-weighted mean; p10, p50, p90; min; max; share of area ≤ −1 and ≤ −2; area shares per GDO legend class; valid-area fraction; valid area (km²); cell count |
| `grid_<product>_<year>` | per dekad, values for the cells inside Honduras as Float32 (unquantized), with `NaN` for missing; cell index list in a grid manifest |
| `boundaries.geojson` | world countries for selection (display only) and the Honduras polygon used for statistics |

### 5.3 Size estimate [R]
CHIRPS: ≈ 4,050 cells × 4 bytes × 1,290 dekads ≈ 21 MB (before compression). ERA5: ≈ 206 × 4 × 1,294 ≈ 1 MB. Statistics: under 1 MB. **Total ≈ 22 MB**, loaded lazily by year. The interface never downloads source NetCDF files (REQ-NFR-005).

### 5.4 Update and revision policy (to decide, DEC-35)
Source files are **rewritten in place, including past years** (the CHIRPS archive was regenerated on 2026-12-16) **[M]**. Proposed: a manual `update` run compares the `ETag` of all 72 files (cheap `HEAD` requests), re-extracts only changed years, records the old and new `ETag` in a change log, and re-publishes. If most files changed, the run repeats most of the backfill (§3.3).

## 6. Components and modules

Proposed layout (illustrative; nothing is created yet):

```text
config/            honduras.json  (country, bounding box rule, products, URL patterns, variable names, expected dekads)
pipeline/          sources · rangeio · catalog · extract · zonal · validate · package · cli
web/               index.html · src/{data,map,grid,stats,history,compare,provenance,text} · tests
tests/             unit, golden, integration
build/ cache/      generated, ignored by Git
docs/
```

### 6.1 Pipeline modules
| Module | Responsibility | Depends on |
|---|---|---|
| `rangeio` | Hardened HTTP Range reader (retry, backoff, delay, ETag-aware) | standard library |
| `sources` | Lists the yearly files, reads `HEAD` metadata, builds the source catalog | `rangeio` |
| `catalog` | Expected vs available dekads, coverage manifest, change detection | `sources` |
| `extract` | Reads the Honduras window per file and writes cache entries keyed by file + `ETag` | `rangeio`, h5py, numpy |
| `zonal` | Cell-weight table (exact overlap × spherical area) and statistics (M3 plus class shares) | shapely, numpy |
| `validate` | Integrity checks: consecutive dekads, value ranges, mask consistency across dekads, golden values | all above |
| `package` | Writes the static data package, provenance, checksums | `validate` |
| `cli` | Orchestrates `discover`, `fetch`, `build`, `verify`, `update`; resumable | all |

### 6.2 Web modules
| Module | Responsibility |
|---|---|
| `data` | Loads the manifest, provenance, statistics, and per-year grids lazily; refuses to render history beyond the manifest's coverage |
| `map` | World map from `boundaries.geojson`; Honduras selectable by pointer and by a searchable list; other countries visibly unavailable |
| `grid` | Spatial distribution for one dekad of one product, legend, date selector |
| `stats` | National statistics for the selected dekad, with a method link and a table view |
| `history` | Time series per product over its own coverage, with a data-table alternative |
| `compare` | Both products side by side on the same date axis (§6.6) |
| `provenance` | Provenance, baseline, dates, licence, attribution, and limitations (reachable in at most two interactions) |
| `text` | All user-facing wording, including limitations, with language support per DEC-25 |

### 6.3 Boundaries
Both validated datasets work **[T]** (`09` §8). Proposed for this vertical: **Natural Earth 10 m** for selection and statistics, because it is public domain **[V]**; geoBoundaries data used in the validation is ODbL **[T]**, which adds share-alike terms. Differences in Honduras statistics between the two are ≤ 0.0064 **[T]**. The tiny remote islet polygons (`09` §8.1) stay in the polygon; the policy is documented as a limitation. **This is DEC-30 and needs approval.**

### 6.4 Spatial distribution
Cells are drawn as rectangles from the grid definition (origin, step, indices), with the GDO legend classes from the files' `values_legend` attribute **[M]**: ≤ −2, −2 to −1.5, −1.5 to −1 (drier than normal); −1 to 1 (near normal); 1 to 1.5, 1.5 to 2, ≥ 2 (wetter than normal). Missing cells use a distinct "no data" style. The project uses **its own colour-blind-safe palette** (the provider's palette is not known **[U]**) and documents it. Both products use identical class boundaries and the same palette so that images are comparable, with the resolution difference stated beside them.

### 6.5 National statistics
For each dekad and product: area-weighted mean over valid cells with exact partial-cell overlap (method M3), percentiles, min and max, the share of area ≤ −1 and ≤ −2, class shares, and the **valid-area fraction** (REQ-AGG-002). Wording must say "area-weighted mean of cell values" and **must not call it an SPI of the country**: a spatial mean of standardized values is not re-standardized and should not be read against the same thresholds as a cell **[R]**.

### 6.6 Comparison (to be approved, DEC-31)
Only on the **common period** (1991-01-01 … 2026-10-21). Proposed content: both national series on one date axis with distinct styling and no combined line; side-by-side maps of one chosen dekad with the same scale and the grid-size difference shown; and a short set of agreement statistics computed from the two national series (for example correlation, mean absolute difference, and the share of dekads in which both fall in the same legend class), each labelled "derived by GCI". **No difference map is proposed**: the two grids differ (0.05° vs 0.25°), and resampling one onto the other would modify the data. In the validation the two products disagreed materially for Honduras on 2026-10-21 (51.1 % vs 23.9 % of area ≤ −1) **[T]**, which the comparison must present neutrally and not adjudicate.

### 6.7 Provenance and limitations (minimum content)
Provider and product titles exactly as in the files; version; baseline **1991–2020 and its source ("GDO product configuration; not stated in the files")** **[M]**; dekad dates and their labelling (first day of the period) **[M]**; units (`dimensionless`); resolution; data class "Historical indicator"; the source file `ETag` and retrieval time; the licence and attribution text from §9; and these limitations:
- The CHIRPS-based product's title says "**actualized**" SPI, and the files do not define the term **[M]**; wording must quote the provider and not interpret it **[U]**.
- How the 3-month accumulation relates to the dekad is not defined in the files **[U]**.
- CHIRPS v3 uses ERA5 in parts of its processing **[V]** (`06` §3), so agreement between the two is **not independent confirmation**.
- The 0.25° ERA5 product has no sea mask, and 28 % of Honduras's area falls in partially covered cells **[T]**.
- The CHIRPS-based series ends on 2026-10-21, and the ERA5-based series on 2026-12-01 **[T]**; they are compared only on the common period.
- Source files can be revised, so past values may change on re-ingest **[M]**.

## 7. Delivery order (end to end first)

| Milestone | Content | Exit condition |
|---|---|---|
| **M0 — Decisions** | Owner answers §13 | Approved decision list recorded in `04` §10 |
| **M1 — Thin slice** | Pipeline and interface for **one year (2026)** for both products: map, selection, grid, statistics, a one-year series, provenance | The full journey works in a browser, and the interface labels the package **"partial: 2026"** because the manifest says so. This slice uses real data from the 2026 files (≈ 70 MB CHIRPS, ≈ 110 MB ERA5, from 30 and 34 measured chunk sizes). |
| **M2 — Full history** | Authorized backfill 1991–2025; full series; comparison | Manifest `complete` for both products; AC-H06, AC-H07 met |
| **M3 — Hardening** | Tests, accessibility, performance, reproducibility from a clean machine, documentation | AC-H01 to AC-H16 met and evidenced |
| **M4 — Release candidate** | Deployment and public release | Only after DEC-12, DEC-33, DEC-34 |

No other country or product is added before M3 passes.

**Backfill safeguards [R]:** serial requests with a fixed delay, a descriptive User-Agent, resumable by file, no parallel connections to the provider, and a log. The backfill (≈ 7–8 GB) needs explicit approval (DEC-29).

## 8. Reproducibility and traceability
- Pinned tool versions and library versions (those validated: numpy 2.0.2, h5py 3.14.0, shapely 2.0.7, pyshp 3.1.10 on Python 3.9.6); a lock mechanism chosen under DEC-26.
- Every package records the pipeline commit, the boundary dataset version, and, for each source file, `ETag`, `Last-Modified`, and retrieval time.
- A cache entry is valid only if its source `ETag` still matches.
- Package checksums are verified by `verify` and by the interface on load.
- A clean-machine run is a milestone check (AC-H15).

## 9. Licence and attribution position (for this vertical)
| Point | Position |
|---|---|
| SPI products | All 72 files state CC BY 4.0 and carry the same citation text **[T]**; the product configuration states the same **[M]**. Credit required: "(c) European Union, Joint Research Centre"; changes must be indicated **[M]**. |
| Our derived outputs | Country statistics, extracted windows, and re-gridded arrays are **modified data**; the interface states this. |
| Residual risks (not resolved, no provider contact) | The site terms mention restricted data under Article 53 and a different attribution notice **[V]**; **which statement governs the SPI files beyond their own CC BY text is unconfirmed**; upstream terms for ERA5 (Copernicus licence) and CHIRPS (CC BY 4.0) apply to inputs and have not been analyzed for the derived SPI **[U]**. |
| Action proposed | Display the credit, a CC BY 4.0 link, a "modified" notice, and the CEMS notice from the site terms. Keep a `LICENSES` record in the package. The owner accepts the residual risk before public release (DEC-34). **Local development and internal demos do not depend on this.** |

## 10. Tests

| Level | What | Tool decision |
|---|---|---|
| Unit | Zonal weights and statistics against hand-calculated cases (partial cell, island part, polygon smaller than a cell, missing cells, all-missing) | DEC-32 |
| **Golden** | Pipeline reproduces the validated numbers for 2026-10-21: with Natural Earth, SPI-3 CHIRPS **−1.085** and SPI-3 ERA5 **−0.654**; with geoBoundaries, **−1.085** and **−0.651**; valid-area fractions 99.996 % (SPI-3 CHIRPS) and 100.000 % (SPI-3 ERA5) | DEC-32 |
| Data integrity | Consecutive dekads; expected counts (1,290 and 1,294 at the time of writing); value ranges; identical missing mask across dekads; no `smang` anywhere | DEC-32 |
| Source spot-check | Re-read a random sample of dekads directly from the remote file and compare with the package | DEC-32 |
| Contract | Package files match the schema; the interface rejects a manifest with unknown fields or bad checksums | DEC-32 |
| Reproducibility | Two runs from the same cache give identical checksums | DEC-32 |
| End to end | The 9-step journey in a real browser; keyboard-only path; partial-package labelling | DEC-32 |
| Accessibility | Automated scan plus a manual checklist | DEC-20, DEC-32 |
| Guard | A test fails if any panel combines values of both products into one number outside §6.6 | DEC-32 |

## 11. Acceptance criteria (proposed; all [P] until approved)

| ID | Criterion | Verification |
|---|---|---|
| AC-H01 | The initial view is a world map; only Honduras is selectable; other countries are visibly unavailable; selection works by pointer and by keyboard | E2E |
| AC-H02 | After selection the user can pick SPI-3 CHIRPS or SPI-3 ERA5; each opens its own view | E2E |
| AC-H03 | The spatial view shows one dekad as cells with the legend classes and a distinct "no data" style; the date selector offers only dates present in the manifest; the default is that product's latest date, shown explicitly | E2E, contract |
| AC-H04 | National statistics (§6.5) appear for the selected dekad, with the valid-area fraction and a link to the method; a table is available | E2E, unit |
| AC-H05 | Statistics reproduce the golden values (§10) within 0.0005 | Golden |
| AC-H06 | The history shows each product over its own coverage, the first and last dates are visible, nothing is extrapolated, and a data-table alternative exists | E2E, integrity |
| AC-H07 | The comparison shows both products without any blended series and uses only the common period; agreement statistics, if approved (DEC-31), match an independent calculation | E2E, unit |
| AC-H08 | The interface derives its coverage statement from `manifest.json`; a package marked `partial` is labelled with its exact range and cannot be presented as complete | Contract, E2E |
| AC-H09 | The provenance panel opens in at most two interactions and shows every field listed in §6.7 | E2E |
| AC-H10 | Missing values appear as missing; no value is interpolated, filled, or extended past a product's last date | Integrity |
| AC-H11 | The package passes `verify` (checksums, expected dekads, ranges, mask) | Integrity |
| AC-H12 | Source spot-checks match the remote files exactly | Spot-check |
| AC-H13 | Accessibility target met on the main journey (DEC-20) | Accessibility |
| AC-H14 | No soil-moisture data, name, or sample is present in the package, the interface, or the repository | Guard |
| AC-H15 | A person who did not write the instructions reproduces the package from a clean machine; the checksums match for identical inputs | Recorded dry run |
| AC-H16 | The interface makes no network request except to its own origin | E2E |

## 12. Risks

| ID | Risk | Evidence | Mitigation |
|---|---|---|---|
| RSK-H01 | The two SPI-3 products disagree materially | 51.1 % vs 23.9 % of area ≤ −1 on 2026-10-21 **[T]** | Neutral side-by-side presentation; no adjudication; explain input differences (§6.7) |
| RSK-H02 | Source files are rewritten, including past years | Listing times **[M]** | `ETag` per file; change log; reproducible from a recorded cache |
| RSK-H03 | Undocumented, unsupported access routes | `09` §10 | Polite client; cache; fail visibly; keep a documented fallback of manual retrieval |
| RSK-H04 | Residual licence uncertainty beyond the files' CC BY text | §9 | Attribution and "modified" notice; owner risk acceptance (DEC-34) |
| RSK-H05 | Misreading a national mean as a country SPI | §6.5 | Precise wording; table of cell-level distribution |
| RSK-H06 | Terms "actualized" and "3-month accumulation" undefined in files | §6.7 | Quote the provider; list as unverified |
| RSK-H07 | CHIRPS v3 and ERA5 not independent | `06` §3 **[V]** | State it beside the comparison |
| RSK-H08 | Different last dates (2026-10-21 vs 2026-12-01) invite wrong comparison | §3.2 **[T]** | Compare only on the common period |
| RSK-H09 | Coastal and sea mixing in the 0.25° product; 28 % partial cells | `09` §8 **[T]** | Show valid-area fraction and the limitation |
| RSK-H10 | Old toolchain (Python 3.9.6) | §3.4 | Decide the interpreter under DEC-26 before the pipeline is built |
| RSK-H11 | Backfill load on the provider (≈ 7–8 GB) | §3.3 | Serial, delayed, resumable; explicit approval |
| RSK-H12 | Scope creep into other countries or products | Owner constraint | Milestone gate (§7) |
| RSK-H13 | Generalizing Honduras's method sensitivity to other countries | `09` §8.3 | Not assumed; tests on other countries come after M3 |

## 13. Decisions needed from the owner

IDs continue the register in `04` §10, where they are recorded as **Open**.

| ID | Decision | Options and trade-offs | Recommendation |
|---|---|---|---|
| **DEC-24** | Scope interpretation: "compare" without blending; AI and forecasts out of this vertical | (a) Comparison statistics allowed as in §6.6; (b) side-by-side display only. AI/forecast deferral confirmed or not | (a), with the deferral confirmed **[R]** |
| **DEC-25** | Interface language(s) for the vertical (extends DEC-11) | Spanish; English; both. More languages mean more text to review for scientific accuracy | Needs your input; depends on the audience (DEC-01) |
| **DEC-26** | Pipeline language, Python version, and how it is installed and pinned | (a) Python, reusing the validated code and libraries; installing a maintained interpreter on this machine. (b) Keep 3.9.6 for now. (c) JavaScript for everything, which means rewriting HDF5 and geometry handling | (a), on evidence of code reuse and the validated libraries, not popularity **[R]** |
| **DEC-27** | Web approach | (a) No framework: plain modules, no build step, canvas/SVG, no basemap, no runtime dependencies beyond a small charting choice. (b) A UI framework and a map library with external basemap tiles. Criteria: licence, size, accessibility, offline, privacy, maintainability by two developers | (a) as the starting point **[R]**; any library requires approval per dependency |
| **DEC-28** | Package format and where generated data lives | (a) Plain JSON plus typed arrays, as in §5.2. (b) Parquet or Zarr, which need extra reader libraries in the browser. Commit stats only vs commit nothing generated (build artifact) | (a); generated grids not committed to Git until DEC-16 is settled **[R]** |
| **DEC-29** | Authorize the history backfill (≈ 7–8 GB from the provider, serial, throttled) | Authorize full; authorize in stages (2021–2026 first); do not authorize | Stages: 2026 first (M1), then full (M2) **[R]** |
| **DEC-30** | Boundary dataset for the vertical (instance of DEC-04) | Natural Earth (public domain) vs geoBoundaries (ODbL) | Natural Earth **[R]** |
| **DEC-31** | Comparison statistics and wording; scientific review | Correlation; mean absolute difference; same-class share; none | Approve a short list; have the wording reviewed **[R]** |
| **DEC-32** | Test and CI tooling | Python standard `unittest` vs a third-party runner; Node's built-in test runner; a browser-automation tool (a large dev dependency) for E2E and accessibility checks | Minimal set first; every dev dependency justified **[R]** |
| **DEC-33** | Hosting and public release timing | Local only for now; static hosting later | Defer until M3 **[R]** |
| **DEC-34** | Acceptance of the residual licence risk for the SPI products (§9) | Accept with attribution and "modified" notice; or hold public release | Your decision before public release; local work proceeds meanwhile |
| **DEC-35** | Update cadence and revision policy | Manual per dekad; scheduled later | Manual first **[R]** |

**Existing open decisions that also matter here:** DEC-01 audience, DEC-12 licence, DEC-13 hosting, DEC-14 capacity and date (**no estimates are given in this plan**), DEC-17 privacy and logging, DEC-18 numbering (`05` and `08` unassigned), DEC-20/21 accessibility and device targets.

## 14. What this plan does not establish
- Nothing here has been built, and no interface technology has been tested.
- The backfill cost is an estimate from measured chunk sizes, and total time is extrapolated from validation throughput.
- The real behaviour of the two products over the full 1991–2026 history for Honduras has not been examined; only 2026 samples have.
- Whether provider-published values for past dekads change after re-ingest has not been measured.
- The provider's definitions of "actualized" and of the 3-month accumulation on a 10-day product are unknown.
