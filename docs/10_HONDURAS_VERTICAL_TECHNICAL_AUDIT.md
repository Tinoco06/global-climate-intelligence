# 10 — Honduras Vertical: Technical Audit (Phase 0)

**Status:** Draft for owner review — audit only. No product code, database, account, or commit was created.  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-17 (post-review status box added; body unchanged)

This report audits everything produced by the earlier research and validation (`06`, `09`, `11_HONDURAS_EXPLORER_PLAN.md`, and the artifacts in `/tmp`) before any implementation of **Honduras Climate Explorer**. It follows `AGENTS.md`. Graphify is not available. When this report was written no ADR existed; `docs/decisions/` was created afterwards (see the post-review status).

> **Second post-review note (2026-12-17).** After this audit the owner reoriented the product (ADR-0011): the AI assistant and climate outlooks returned to the first MVP, superseding in part ADR-0002. Python 3.12 was validated (ADR-0013: the 13 stored statistics reproduce byte for byte). Implementation decisions are ADR-0012 to ADR-0016. The architecture is documented in `08_SYSTEM_ARCHITECTURE.md`.

> **Post-review status (2026-12-17).** The owner reviewed this audit and decided Q1, Q2, Q3, Q4, Q7, Q8, and Q9. The body of this report is **kept as written** as the record of the audit; this box says what changed. Decisions are recorded in `decisions/` (ADR-0001 to ADR-0010), and the active plan is `12_HONDURAS_2026_SLICE_PLAN.md`.
>
> | Item | Outcome |
> |---|---|
> | Q1 conflict with A1 | **Resolved:** Honduras-only supersedes A1 for the first MVP (ADR-0001); `03` and `04` carry applicability notes |
> | Q2 original data | **Resolved:** verbatim partial extractions, no complete NetCDF files, documented as partial (ADR-0006) |
> | Q3 boundary | **Resolved:** Natural Earth, documented as not official (ADR-0007) |
> | Q4 soil-moisture content in documents | **Partly resolved:** the product is excluded from the public product with a documentary record and a required guard (ADR-0008). **Whether to remove or restrict soil-moisture-derived content in documents before a public release remains open (DEC-40)** |
> | Q5 numbering | **Resolved:** this report keeps `10`; the earlier plan is now `11`; the active plan is `12`. `05` and `08` remain unassigned |
> | Q6 earlier plan versus approved stack | **Resolved:** the earlier plan is marked superseded in part |
> | Q7 ADRs | **Resolved:** created |
> | Q8 Python | **Partly resolved:** Python 3.12 conditional on validation, which is **pending** (ADR-0009) |
> | Q9 basemap | **Resolved:** none initially (ADR-0005) |
> | Q10 frontend tooling, Q11 fixtures, Q12 language and accessibility, Q13 backfill | Language **resolved** (ADR-0010). Frontend tooling (DEC-38), fixtures (DEC-41), accessibility target (DEC-20), and the backfill (DEC-29) remain **open**; the backfill is not started |
> | T1 (valid-cell percentages in `09` §7) | **Corrected** in `09`, with the earlier values retained as an irreproducible historical result |
> | T2 to T7, T8 | T2 to T7 remain **pending implementation** work in the slice plan; T8 is handled by notices in `06` and `09` and by DEC-40 |
> | §9 architecture | **Superseded in part:** the owner removed FastAPI, the permanent API, and the database (ADR-0003). §9.2 (FastAPI service), §9.7 (endpoint list), and the `api/` directory in §10 are **historical**. The catalog, statistics, and layer formats of §9.4 to §9.6 remain the starting point, adapted to static files |
> | §11 phases | **Replaced** by the plan in `12` |

## 0. Decisions received and how this audit treats them

Approved by the owner in the Phase 0 request: Honduras-only MVP scope; React + TypeScript frontend; MapLibre GL JS map; Python + FastAPI backend; file-based storage of scientific files and processed results; no PostgreSQL, PostGIS, or Supabase; original and processed data kept separate; no other countries, forecasts, NDVI, or extra indicators; initial products SPI-3 CHIRPS and SPI-3 ERA5; the soil-moisture product excluded from public distribution until its licence conflict is resolved.

Several of these decisions conflict with earlier documents. They are listed in §12 and are **not resolved silently**.

## 1. Executive summary

**What is ready.**
- The access route to the two SPI-3 products works and is homogeneous: 72 yearly files, 1991–2026, with identical grids, versions, and licence text.
- The aggregation code is deterministic. **All 13 saved statistics files were recomputed now from the saved samples and are identical to the saved results.** The synthetic code check was re-run and passes (five outputs plus four cell counts).
- The approximation in the area-weighting method is negligible: at most 7.4·10⁻⁶ index units on the saved samples (new calculation).
- Two boundary datasets load and give statistics that differ by at most 0.0064 index units.

**What needs correction.**
- `09` §7 gives wrong "valid cells in window" percentages (69.4 % / 75.4 %). The saved final samples give **59.8 %** (soil moisture) and **65.7 %** (SPI-3 CHIRPS). The original figures came from a first, smaller window that was overwritten and cannot be reproduced.
- **No saved sample records its source `ETag`.** The ETags exist only as text in `09` §5.
- Several results exist only in the conversation, not as files: the "76 checks" script, the chunk-size measurement behind the 7–8 GB backfill estimate, the ZIP listings, and the first-window statistics.
- Everything produced lives in `/tmp` (about 15 MB of data and results plus a 44 MB virtual environment), outside Git and without backup.
- 46 lines of `09` and 11 lines of `06` contain soil-moisture-derived content, which bears on the owner's exclusion from public distribution.

**What must be resolved before implementation** (details in §12).
1. The approved "Honduras only" scope **contradicts the earlier approved decision A1** (global coverage from the first MVP) recorded in `03` and `04`.
2. The earlier plan (`11_HONDURAS_EXPLORER_PLAN.md`) recommended no framework, no API server, and no third-party runtime requests. The approved stack differs, so that plan is partly superseded.
3. "Original data" is undefined for this project. No NetCDF file is stored anywhere; only windows extracted by HTTP Range reads exist. Retaining full NetCDF files would mean about 24 GB instead of about 8 GB.
4. The boundary geometry is not decided, and neither candidate is an official national boundary.
5. Two documents are numbered `10_`.
6. ADRs are required by `AGENTS.md` §5 for these decisions and do not exist.

## 2. Inventory of data and files

### 2.0 Evidence classes used in this report

| Class | Meaning |
|---|---|
| **RE** | **Re-executed now**, during this audit |
| **HR** | **Historical result recovered:** a saved artifact exists; it was not re-executed |
| **NV** | **Not verifiable:** no artifact exists; the result appears only in the earlier conversation or in a document |
| **PD** | **Pending:** a test that has not been run |

### 2.1 Original data: where they are

**There are no original NetCDF files on this machine** (RE: none found by searching `/tmp`, `~/Documents`, `~/Downloads`, `~/Desktop`, and the repository; the rest of the disk was not searched). The earlier work read small windows directly from remote files by HTTP Range requests. What exists locally are **verbatim extracts** (`float32` values stored unchanged) and derived results.

Remote sources (public, unauthenticated) under `https://drought.emergency.copernicus.eu/data/Drought_Observatories_datasets/`:

| Product | Folder / version | Files (checked 2026-12-17) | Coverage | 2026 file `ETag` and `Last-Modified` (from `09` §5) |
|---|---|---|---|---|
| SPI-3 CHIRPS `spc03` | `GDO_CHIRPS_Standardized_Precipitation_Index_SPI3/ver3-0-0` | 36 yearly `.nc`, 1991–2026, no gaps (HR) | 1991-01-01 … 2026-10-21; 1,290 dekads | `"1c934312-662c1104bd37b"`, 2026-12-16 14:26:41 GMT |
| SPI-3 ERA5 `spa03` | `GDO_ERA5_Standardized_Precipitation_Index_SPI3/ver2-0-0` | 36 yearly `.nc`, 1991–2026, no gaps (HR) | 1991-01-01 … 2026-12-01; 1,294 dekads | `"67dfb61-662bf100e9b13"`, 2026-12-16 12:03:27 GMT |
| Soil moisture `smang` — **excluded from public distribution** | `GDO_Soil_Moisture_Index_Anomaly/ver3-0-1` | 32 yearly `.nc`, 1995–2026 | 1995-01-01 … 2026-12-01 | `"29048ffe-6625a870088da"`, 2026-12-11 12:06:51 GMT |

The ETags above were checked as unchanged on 2026-12-17 01:34 UTC, but that output exists only in the conversation (**NV**), so it is recorded here as a statement and not as evidence.

### 2.2 Local extracts (the only data held)

All are in `/tmp/gci-data/samples/`, as compressed NumPy archives with an embedded JSON `meta`. Values were re-read now (RE).

| File | Product | Dekads | Window | Valid cells | Range | Bytes / requests | Retrieved (UTC) | SHA-256 (12) | `ETag` stored |
|---|---|---|---|---|---|---|---|---|---|
| `spc03_hnd.npz` | SPI-3 CHIRPS | 2026-10-01, 10-11, 10-21 | 102 × 134 (0.05°) | 65.7 % | −4.63 … +2.20 | 12,582,912 / 5 | 2026-12-17 01:15:54 | `742a0fb17d42` | **No** |
| `spa03_hnd.npz` | SPI-3 ERA5 | 2026-11-11, 11-21, 12-01 | 20 × 26 (0.25°) | 100 % | −2.13 … +1.07 | 12,582,912 / 4 | 01:15:44 | `958f8b409ca5` | **No** |
| `spa03_hnd_cmp.npz` | SPI-3 ERA5 | 2026-10-21 … 12-01 (5) | 20 × 26 | 100 % | −2.68 … +1.07 | 19,922,944 / 6 | 01:17:54 | `509da5605a80` | **No** |
| `smang_hnd.npz`, `smang_hnd_cmp.npz` | Soil moisture (excluded) | 4 and 5 dekads | 102 × 134 | 59.8 % | −8.78 … +1.78 | 9,437,184 and 18,874,368 | 01:15:36, 01:17:43 | `abd62770e4e5`, `44fd2dbc9300` | **No** |

All windows cover the whole Honduras polygon (lon −89.575…−82.925, lat 17.775…12.725 at 0.05°; lon −89.375…−83.125, lat 17.625…12.875 at 0.25°). **The window extends to 17.8°N to include the remote islets** (RE, §6).

### 2.3 Variables, units, coordinates, missing values (from file metadata; recorded in `09` §5, partly in sample `meta`)

| | SPI-3 CHIRPS | SPI-3 ERA5 |
|---|---|---|
| Variable | `spc03(time, band=1, lat, lon)` | `spa03(time, band=1, lat, lon)` |
| Type | `float32` (RE: stored dtype) | `float32` (RE) |
| Full shape in a 2026 file | 30 × 1 × 2400 × 7200 | 34 × 1 × 720 × 1440 |
| Chunks | (1, 1, 2048, 2048) | (1, 1, 720, 1440) |
| Grid | EPSG:4326, 0.05°, cell centres lon −179.975…179.975, lat 59.975…−59.975 | EPSG:4326, 0.25°, lon −179.875…179.875, lat 89.875…−89.875 |
| Units | `dimensionless` | `dimensionless` |
| Missing value | `NaN` | `NaN` |
| Mask | Sea masked. Identical on every date (RE) | **No sea mask**: 100 % valid in the Honduras window (RE) |

The soil-moisture product uses `_FillValue = 1e20` and covers lat −60…90° (HR, `09` §5). These are **NV** as raw output; `meta` stores `fill_value`, `scale_factor`, and `chunks` for each sample.

### 2.4 Valid dates

- Dates stored in each sample were re-decoded from the stored day offsets and match (RE, 5/5 samples).
- The SPI products label each 10-day step with the **first day of the period** (provider attribute; recorded in `09` §6). Decoded dates follow the 1st / 11th / 21st pattern (RE: 2026-10-21 → 11-01 → 11-11 → 11-21 → 12-01).
- The 72-file survey (HR, `/tmp/gci-plan/yearly_survey.json`, re-read now) records 36 steps for every full year and 30 / 34 steps for 2026, which gives **1,290 and 1,294 dekads**. It stores only the first and last offsets, so the spacing of the other steps in each year is **PD**.

### 2.5 Baselines and their inconsistencies

| Item | Finding | Class |
|---|---|---|
| SPI-3 CHIRPS and SPI-3 ERA5 baseline | 1991–2020, stated **only in the provider's product configuration**, not inside the files | RE (config re-read now, both copies identical) |
| Soil moisture baseline | 1995–2024 in the configuration (RE); 1995–2023 in the file's abstract attribute | Config: RE. File abstract: **NV** (quoted in `09` §6; the raw output was not saved) |
| Configuration `endDay` for both SPI products | 2026-12-01; the CHIRPS file ends 2026-10-21 | RE (config), HR (file list) |
| Embedded `14_EXTENT_WKT` in CHIRPS files | ±50°; the grid spans ±60° and a provider README says the metadata is stale | HR (survey: all 36 files carry ±50°); README: NV |
| "actualized" in the CHIRPS product title, and the definition of the 3-month accumulation on a 10-day product | Not defined in the files | **PD** (no source found) |
| Dataset DOI | **No dataset DOI field** in the configuration for any of the three products (the ERA5 SPI entry cites the DOI of a scientific publication, which is not a dataset identifier). The ERA5 SPI also has no catalogue link in the configuration, only a UUID inside its files | RE (config keys searched now) |

### 2.6 Identifiers and checksums

- `ETag` and `Last-Modified`: recorded in `09` §5 (see §2.1). **Not stored with any sample.**
- The provider offers no cryptographic checksum. Each SPI file has a weak attribute (`32_CHECKSUM_VALUE`, "sum of abs values", one number) seen in the earlier inspection (NV).
- Retrieval dates: stored in each sample's `meta` (RE). Source URLs: stored in each sample's `meta` (RE).
- SHA-256 of every local artifact was computed now (the 12-character prefixes appear in this report; full hashes must be generated when a manifest is created).

### 2.7 Other artifacts in `/tmp`

| Directory | Content | Size | Recoverable by re-download? |
|---|---|---|---|
| `/tmp/gci-scripts` | 4 scripts | 24 KB | Yes: verbatim in `09` appendices (RE: identical, §3) |
| `/tmp/gci-data/samples` | 5 extracts | ≈ 400 KB | **Only if the provider has not rewritten the files** (HR §8) |
| `/tmp/gci-data/results` | 13 JSON result files (5 soil-moisture, 5 SPI-3 ERA5, 3 SPI-3 CHIRPS) | ≈ 40 KB | Reproducible from samples (RE: 13 of 13) |
| `/tmp/gci-data/boundaries` | 3 geometry files and API metadata | 6.9 MB | Yes (geoBoundaries snapshot URL is in `gb_meta.json`; Natural Earth versioned URL) |
| `/tmp/gci-val` | WMS/WCS captures, configuration JSON (440 KB), download-page JavaScript (6.7 MB), file listings | 7.1 MB | Mostly; the configuration and listings can change |
| `/tmp/gci-plan` | Configuration copy, listings, 72-file survey (51 KB) | 524 KB | Survey costs about 75 MB to redo |
| `/tmp/gci-test` | Synthetic test inputs and output | 12 KB | Regenerated by the test script |
| `/tmp/gci-venv` | Python environment | 44 MB | Re-creatable from pinned versions |

`/tmp` is not backed up; whether macOS removes these files was **not verified** (PD).

### 2.8 How the data were obtained

- Discovery by public JSON configuration of the provider's download page (`/services/config?appCode=gdo_download`, `/services/productCfg?app=download`), directory listings, and `HEAD` requests (`09` §4).
- Data reads by HTTP Range requests with a custom reader (`HttpRangeFile`, Appendix A of `09`), 1 MiB blocks.
- Boundaries by direct download (geoBoundaries snapshot URL; Natural Earth S3 URL), `09` §8.1.

## 3. Inventory of scripts and dependencies

### 3.1 Saved scripts (RE: all four re-hashed; appendices of `09` are byte-identical)

| Script | Lines | SHA-256 (12) | Purpose | Hard-coded or fragile points |
|---|---|---|---|---|
| `gci_inspect.py` | 118 | `352b0403cc27` | Range reader and remote metadata dump | No retries, backoff, conditional reads (`If-Range`/`ETag`), or checksum (RE: searched). Unbounded block cache |
| `gci_extract.py` | 75 | `752f5cbf8113` | Window for the last N time steps | Imports `/tmp/gci-scripts/gci_inspect.py` by absolute path; only "last N" steps |
| `gci_zonal.py` | 136 | `213686539e68` | Statistics by four methods | Weights computed once per sample (good); `ne:` loader fixed to the `ADM0_A3` field; percentile method is a convention (§5) |
| `gci_synthetic_test.py` | 66 | `5ed430ce844f` | Hand-calculated check of the zonal code | Writes to fixed `/tmp/gci-test` and calls fixed script paths |

### 3.2 Scripts that were run inline and **not saved** (NV)

The "76 checks" script; the HDF5 chunk-size measurement behind the 7–8 GB estimate; the 72-file survey (its output **was** saved); the geometry inspection; the TIFF parser for the WCS test; the ZIP central-directory listing. Their results appear in `09`, `11_HONDURAS_EXPLORER_PLAN.md`, or the conversation only.

### 3.3 Dependencies (RE: read now)

Python 3.9.6 (system interpreter; support status **not verified**), numpy 2.0.2, h5py 3.14.0 (HDF5 library 1.14.6), shapely 2.0.7 (GEOS 3.11.4), pyshp 3.1.10. Standard library otherwise. Environment: `/tmp/gci-venv`, not a lock file.

## 4. Validation results

| # | Item | Class | Result |
|---|---|---|---|
| 1 | Synthetic test of the zonal code (M1, M2, M3, M4, valid-area fraction, and the four cell counts) | **RE** | **All pass**, exit code 0. Matches an independent hand calculation to 1e-9 |
| 2 | "76 checks" (numbers in `09` tables vs stored result JSON) | **NV** for the original script; **RE** for an equivalent reconstruction | The original was an inline script and was not saved. The reconstruction, written now, ran 76 checks with **0 discrepancies**. **It checks the document against the JSON, not the JSON against the data** |
| 3 | Do the stored result JSON files reproduce from the stored samples with the stored script? | **RE** | **13 of 13 identical** |
| 4 | Stored result JSON files (13) | HR | Saved; **all 13 reproduced** (item 3) |
| 5 | `09` appendices equal the saved scripts | **RE** | 4 of 4 identical |
| 6 | The sample extracts (data read from the provider) | HR | Retrieved 2026-12-17 01:15–01:18 UTC; **not re-downloaded now** (not required) |
| 7 | Metadata inspection of the remote files (baseline text in the soil-moisture file, citation statement, fill value, chunk layout) | **NV** | Raw output not saved; sample `meta` keeps `fill_value`, `scale_factor`, `chunks`, `dtype`, `shape_full` |
| 8 | 72-file survey (steps, grid, version, licence text) | HR | Re-read from the saved JSON: 1,290 and 1,294 dekads, one licence label and one citation-text hash across all files |
| 9 | Chunk-size measurement (2.30 MB per CHIRPS step, 3.21 MB per ERA5 step; backfill ≈ 7–8 GB) | **NV** | The estimates in `11_HONDURAS_EXPLORER_PLAN.md` §3.3 rest on it. **PD:** re-run (about 10 MB of traffic) and save the script |
| 10 | WMS / WCS tests | HR (captures saved: capabilities, descriptions, two TIFFs) and **NV** (the `GetFeatureInfo` response) | Saved TIFFs are 8-bit; `meta_*.xml` holds the 20-byte rejection text |
| 11 | ZIP central-directory listings, `getData2download` replies, `ETag` re-check | **NV** | Printed only |
| 12 | Byte accounting (≈ 123 MB) | Partly HR | Sample `meta` holds the final and comparison runs; the first run and metadata reads are **NV** |
| 13 | `09` §7 table of "valid cells in window" | HR, **defective** | See §7, item T1 |
| 14 | Geometry properties (parts, vertices, validity, areas) | **RE** | §6 |
| 15 | Boundary licences (ODbL summary, Natural Earth terms) | **RE** | Fetched now (§6) |
| 16 | Full-year time axes of the 72 files (spacing of the 36 steps) | **PD** | Only counts and first/last offsets exist |
| 17 | Clean-machine reproduction | **PD** | Never run |
| 18 | Comparison of the products on other dates or in other countries | **PD** | One common date only (2026-10-21) |

## 5. Evaluation of aggregation methods

The four methods are implemented in `gci_zonal.py` and use only valid cells. Cell area is on a sphere (R = 6371.0088 km).

| | Definition |
|---|---|
| **M1** | Cells whose centre lies in the polygon; unweighted mean |
| **M2** | All cells touching the polygon; unweighted mean |
| **M3** | Fraction of each cell inside the polygon × spherical cell area; mean over valid cells; also the **valid-area fraction** |
| **M4** | Centre-in-polygon cells weighted by spherical cell area only |

**Results (HR, reproduced in RE item 3)** — Honduras, geoBoundaries (full), latest date of each product:

| Product, date | M1 | M2 | M3 | M4 |
|---|---|---|---|---|
| SPI-3 CHIRPS, 2026-10-21 | −1.081 | −1.073 | −1.085 | −1.083 |
| SPI-3 ERA5, 2026-12-01 | −0.235 | −0.268 | −0.231 | −0.235 |

**Maximum absolute difference from M3 across all saved dates (HR):** SPI-3 CHIRPS: M1 0.0034, M2 0.0329, M4 0.0018. SPI-3 ERA5: M1 0.0139, M2 0.0367, M4 0.0127. Soil-moisture figures are not reproduced here.

**Partial cells (RE, new calculation).** M3 multiplies the fraction of a cell covered, computed in degree space, by the spherical cell area. This was checked against an exact computation in an equal-area projection on the saved samples: the total weight differs by −0.00035 % (0.25°) and +0.00003 % (0.05°), and the mean differs by at most **7.4·10⁻⁶** (0.25°) and **4.7·10⁻⁷** (0.05°). **The approximation is negligible for Honduras.**

**Missing values.** Missing cells are excluded and the valid-area fraction is reported. For Honduras, the SPI-3 CHIRPS valid-area fraction is 99.996 % and SPI-3 ERA5 is 100.000 % (HR: values in the stored results, which RE item 3 reproduced; `09` §8.4 gives the cause as the Swan Islands cell and one Bay Islands cell). SPI-3 ERA5 has **no sea mask**, so a coastal 0.25° cell mixes land and sea precipitation, and 28 % of Honduras's area is in partially covered cells (HR).

**Assessment.**
- M3 is the method that treats partial cells and missing data explicitly. **It is the only one of the four to propose for production**, with the valid-area fraction always reported.
- M2 (all touched) differs most and over-counts boundary cells; **not recommended**.
- M1 and M4 are acceptable approximations at 0.05° for Honduras and less so at 0.25°.
- **Limits of this evidence:** only Honduras was tested; no small, island, high-latitude, or antimeridian-crossing country. The sensitivity must not be generalized.
- **Percentiles** use cumulative-weight interpolation implemented in the script. It is not a published standard, so the production method must be documented and tested separately **(PD)**.

**Comparison of the two products (HR, reproduced) on the only common sample date, 2026-10-21:**

| | SPI-3 CHIRPS | SPI-3 ERA5 |
|---|---|---|
| Area-weighted mean | −1.085 | −0.651 |
| p10 / median / p90 | −2.183 / −1.028 / −0.082 | −1.706 / −0.508 / +0.045 |
| Area ≤ −1 / ≤ −2 | 51.1 % / 14.2 % | 23.9 % / 6.3 % |
| Valid area | 99.996 % | 100.000 % |

These differ materially. The files do not explain why, and no independent data were used to judge. CHIRPS v3 itself uses ERA5 in parts of its processing (`06` §3), so agreement would not be independent confirmation.

## 6. Evaluation of geographic boundaries

### 6.1 The three geometries (RE: inspected and compared now)

| Geometry | Source and licence | Parts | Vertices | Valid | Area (km²)¹ | Mainland (km²)¹ | Bounds |
|---|---|---|---|---|---|---|---|
| geoBoundaries gbOpen, full | OpenStreetMap (Wambacher), year represented 2017, source updated 2023-01-19, build 2026-11-02; **ODbL 1.0** (API metadata, HR) | 29 | 45,231 | Yes | 112,417.7 | 112,081.8 | lon −89.357…−83.135, lat 12.981…17.418 |
| geoBoundaries gbOpen, simplified | Same | 29 | 5,329 | Yes | 112,423.2 | 112,088.2 | lon −89.356…−83.135, lat 12.981…17.418 |
| Natural Earth 10 m, v5.1.1 (`VERSION.txt` read now) | Public domain | 7 | 1,184 | Yes | 112,641.6 | 112,310.6 | lon −89.364…−83.130, lat 12.980…17.419 |

¹ Area on a sphere of radius 6371.0088 km using an equal-area transform. geoBoundaries' own metadata reports 112,013.44 km² for the same polygon (HR); the method behind that figure is not stated, so the 0.36 % gap is unexplained.

### 6.2 Differences between them (RE, new calculation)

| Pair | Symmetric difference | Share of area | Maximum boundary offset (Hausdorff) |
|---|---|---|---|
| geoBoundaries full vs simplified | 85.4 km² | 0.076 % | ≈ 0.10 km |
| geoBoundaries full vs Natural Earth | **2,472.2 km²** | **2.199 %** | **≈ 19.7 km** |
| geoBoundaries simplified vs Natural Earth | 2,464.9 km² | 2.192 % | ≈ 19.7 km |

The net area differs by 0.2 %, but the symmetric difference is 2.2 % because each dataset contains area the other lacks (1,124 km² only in geoBoundaries; 1,348 km² only in Natural Earth), in about 700 small pieces. The largest pieces (60–140 km²) lie near lon −85.3, lat 14.2 and along the Caribbean side near lon −84…−83.5, lat 15.2–15.5. The causes (coastline detail, lagoons, border data) were **not investigated**; the locations suggest border and coastal differences **[R]**.

Both full datasets contain tiny polygons near (−83.93, 17.41) (1.2–2.6 km² each). The identification of these islets and the status of the territory are **not verified** (`09` §8.1).

### 6.3 Effect on Honduras statistics (HR, reproduced)

- Maximum absolute difference in the area-weighted mean between Natural Earth and geoBoundaries (full): SPI-3 CHIRPS **0.0064**, SPI-3 ERA5 **0.0043**.
- geoBoundaries simplified vs full: 0.001 or less in every printed value.
- Valid-area fraction depends only marginally on the polygon: SPI-3 CHIRPS 99.996 % (geoBoundaries) vs 99.997 % (Natural Earth); SPI-3 ERA5 100 % with either (HR, derived from the stored results).
- **Implication:** a 2.2 % polygon difference changes the statistics by less than 0.01 index units for Honduras, but that is one country and a smooth field. It is not a general result. **The polygon used to *display* the country and the polygon used to *compute* its statistics must be the same**; mixing them would show a boundary that does not match the numbers.

### 6.4 Licence conditions (RE: official pages fetched now; not legal advice)

| | Finding |
|---|---|
| **geoBoundaries (this country): ODbL 1.0** | The official summary: share, create, and adapt are allowed. **Attribution is required for any public use of the database or works produced from it.** If an *adapted database* is used publicly it must be offered under ODbL (share-alike). **The summary does not say whether a map or numbers derived from an unadapted database trigger share-alike** and refers to the full licence text for that question. The licence page linked by the API is `openstreetmap.org/copyright`. |
| **Natural Earth** | "All versions … are in the public domain." "No permission is needed to use Natural Earth." "Crediting the authors is unnecessary." A short credit ("Made with Natural Earth.") is suggested but optional. The terms page offers no credit or disclaimer about disputed areas. |

**Whether the Honduras statistics and any redistributed polygon would be an "adapted database" under ODbL has not been determined** and needs a legal reading of the full text (PD).

### 6.5 Assessment and provisional choice

- **Neither dataset is an official national boundary.** geoBoundaries (this country) derives from OpenStreetMap; Natural Earth is a cartographic dataset. If "official boundaries" is a requirement, another source is needed. The World Bank Official Boundaries dataset (CC BY 4.0) was catalogued but **never tested** (`06` §10) (PD).
- Natural Earth is the **simplest to adopt**: public domain, no share-alike question, small (1,184 vertices). Its cartographic scale (1:10 million) implies lower positional accuracy; the accuracy was not verified **[U]**.
- geoBoundaries (full) is more detailed (45k vertices) but carries ODbL obligations that are not fully resolved.
- **Provisional recommendation [R]:** use **one** dataset for display and statistics, and treat **Natural Earth as the development default** because it has no unresolved licence question. This is **not a final selection**; the owner decides (§12, Q3), with the "official boundary" question and a legal reading of ODbL as inputs.

## 7. Pending scientific and technical problems

| ID | Problem | Evidence | Needed |
|---|---|---|---|
| **T1** | `09` §7 states valid-cell percentages of 69.4 % (soil moisture) and 75.4 % (SPI-3 CHIRPS) for the stored window. The stored final samples give **59.8 %** and **65.7 %**. The value ranges in that table are correct. The original figures came from a first window (lat ≤ 16.8°N) that was overwritten | RE | Correct the table; the disclaimer under it does not state the right values |
| T2 | No sample or result file records `ETag`, source file hash, script hash, or package versions | RE | Provenance fields in any new output |
| T3 | Results needed by the plan exist only in the conversation (§3.2, §4 items 7, 9, 11) | NV | Re-run and save as scripts |
| T4 | Hard-coded paths in `gci_extract.py` and the test | RE | Refactor |
| T5 | No retries, conditional reads, or bounded cache in the reader | RE | Harden before a backfill |
| T6 | Full-year time axes unverified beyond counts | PD | Check spacing in all 72 files |
| T7 | Percentile definition is an unpublished convention | RE | Document or replace |
| T8 | 46 lines in `09`, 11 in `06`, 7 in the plan, 2 in `04` and 1 in `02` mention soil moisture (`09` also quotes the conflicting licence text and gives its statistics) | RE | Owner decision on documentation (Q4) |
| S1 | The two SPI-3 products disagree on Honduras on the only common sample date | HR | Neutral presentation; more dates |
| S2 | Baseline of the SPI products is stated only in the provider's configuration | RE | Show its source; do not present as file metadata |
| S3 | Meaning of "actualized" (CHIRPS title) and of the 3-month window on a 10-day product | PD | Quote the provider; mark unverified |
| S4 | The CHIRPS-based series ends 2026-10-21; configuration says 2026-12-01 | RE | Compare only on the common period |
| S5 | A spatial mean of cell SPI values is not itself a standardized country index | Analysis | Wording: "area-weighted mean of cell values" |
| S6 | ERA5 SPI has no sea mask | RE | Show valid-area fraction and the limitation |
| S7 | Source files are rewritten, including past years | HR | See §8 |
| S8 | Method sensitivity measured only for Honduras | HR | Test other cases before generalizing |

## 8. Reproducibility risks

| ID | Risk | Severity | Mitigation |
|---|---|---|---|
| RP1 | All evidence is in `/tmp`, outside Git, without backup | **High** | Preserve what §9 lists |
| RP2 | The provider rewrites files in place, so the exact bytes of the samples may not be obtainable again. The CHIRPS archive was regenerated on 2026-12-16 (HR: listing times) | **High** | Keep the small fixtures and the reference results; record `ETag` for every future read |
| RP3 | Samples lack `ETag`; the link between a sample and the file version rests on text in `09` | Medium | Provenance in every extract |
| RP4 | Key results exist only in the conversation (§3.2) | Medium | Re-run and save |
| RP5 | The 76-check reconstruction verifies documents against results, not results against data. Only RE item 3 does the latter | Medium | Keep item 3's approach as a test |
| RP6 | Environment is a directory, not a lock; Python 3.9.6 | Medium | Pin and choose the interpreter (Q8) |
| RP7 | The first-window data and statistics are gone | Low (superseded) | Correct `09` §7 |
| RP8 | The provider's configuration, listings, and the geoBoundaries "current" API can change | Medium | Use snapshot URLs and store the small evidence files |
| RP9 | No Git commit exists; documents and scripts have no history | Medium | Commit only on the owner's instruction |
| RP10 | A clean-machine reproduction has never been run | Medium | Phase 1 exit criterion |

### 8.1 What to keep in the repository

| Item | Size | Keep in Git? | Why |
|---|---|---|---|
| Validation scripts (verbatim, with hashes) | 24 KB | Yes, as reference | The only repo copy is inside `09`; the production engine will supersede them |
| Pinned dependency lock file | few KB | Yes | Reproducibility |
| Source manifest (URLs, sizes, `ETag`, `Last-Modified`, retrieval time) for the 72 SPI files | tens of KB | Yes | Provenance; the 72-file survey is a starting point but lacks `ETag` |
| Product metadata extract (three product entries from the provider configuration; geoBoundaries `gb_meta.json`; Natural Earth `VERSION`) | few KB | Yes | Baselines, licence text, catalogue links |
| **Reference results** (SPI products only: 8 stats files, ≈ 22 KB) | 22 KB | Yes | Golden values for regression tests |
| Small real fixtures: `spa03_hnd_cmp.npz` (11 KB), `spc03_hnd.npz` (103 KB) | 114 KB | **Recommended, with conditions** | Real-data tests. CC BY requires attribution; public release awaits DEC-34 |
| Synthetic test fixtures | small | Yes | No licence question |
| Soil-moisture samples and results (7 files) | ≈ 300 KB | **No** | Owner exclusion |
| Raw NetCDF files | up to 24 GB | **No** | Not justified in Git |
| Boundary files | 6.9 MB | No (manifest with URL and SHA-256) | Re-downloadable; keep hashes |
| Configuration JSON (440 KB), download JavaScript (6.7 MB), WMS/WCS captures | 7 MB | No (keep a few KB of excerpts) | Third-party content |
| Virtual environment | 44 MB | No | Recreated from the lock file |

## 9. Recommended architecture for Honduras

> **Superseded in part on 2026-12-17 (ADR-0003):** FastAPI, the permanent API, and the database are **not** part of the architecture. The component list, the FastAPI contracts (§9.7), and the directory tree (§10) below are kept as the audit's original proposal. The adjusted architecture is in `12_HONDURAS_2026_SLICE_PLAN.md` §4.

Based on what exists and the approved stack. Nothing here is implemented.

### 9.1 Principles
1. **Heavy computation is offline.** Ingestion and statistics run by the Climate Data Engine's command line, not inside API requests. The API only reads prepared files. This is what the validation shows is feasible (the whole Honduras data set is small; `11_HONDURAS_EXPLORER_PLAN.md` §5.3).
2. **Original and processed data are separate trees.** The processed tree is rebuildable from the original tree plus configuration and never writes into it.
3. **Every output carries provenance** (source URL, `ETag`, `Last-Modified`, retrieval time, engine version, boundary dataset and hash).
4. **The product list is an allow-list.** The configuration names only `spc03` and `spa03`; a test fails if `smang` appears anywhere in processed outputs or the API.
5. **No mixing of the two products** in any stored or served value; the comparison endpoint returns two separate series.

### 9.2 Components and responsibilities

| Component | Responsibility | Does not do |
|---|---|---|
| **Climate Data Engine** (Python package + CLI) | Discover source files; read windows by Range with retries and `ETag` checks; write verbatim extracts to the original tree; compute cell weights and statistics (M3); validate (consecutive dekads, ranges, mask consistency, golden values); write the processed tree and catalog; update runs | Serve HTTP; hold state in a database |
| **FastAPI service** | Read-only access to the catalog, statistics, layers, boundaries, and provenance; HTTP caching with `ETag`; input validation; stable response models | Compute statistics; write data; authenticate users (not required) |
| **Web (React + TypeScript + MapLibre GL JS)** | Map and selection, layers, statistics, history, comparison, provenance and limitation panels | Read source NetCDF; combine the two products |

### 9.3 Original vs processed data
- **Original (`data/original`)** is append-only and content-addressed by source file and `ETag`. It holds the **verbatim extracts** (values unchanged, `float32`) with their source metadata. **Open question Q2:** whether "original" must also mean the full NetCDF files (≈ 24 GB: CHIRPS 19.6 GB, ERA5 4.0 GB for SPI-3 alone) or the extracts (≈ 8 GB downloaded, ≈ 75 MB stored).
- **Processed (`data/processed`)** holds statistics, layers, the catalog, and a build manifest with checksums.

### 9.4 Catalog JSON (preliminary)
`catalog.json`: `schema_version`; `package_id` and `built_at`; `engine` (version, commit); `boundaries[]` (`id`, dataset, version, licence, source URL, SHA-256, role); `products[]`:
- `id`, `title` (provider text verbatim), `provider`, `variable`, `units`, `data_class` ("Historical indicator");
- `grid` (resolution, extent, size), `temporal` (step, label convention);
- `baseline` (`value`, `source` = "provider product configuration"), `legend` (class limits from the provider);
- `coverage` (`first`, `last`, `expected_dekads`, `available_dekads`, `status` = `complete` | `partial`);
- `sources[]` (URL, size, `ETag`, `Last-Modified`, retrieved);
- `licence` (id, text, attribution, modification notice), `limitations[]` (ids).

### 9.5 Statistical results format
`processed/stats/<product>/<boundary>.json`: `method` (`m3_exact_area_weighted_v1`) and its documented definition; `records[]`, one per dekad: `date`, `mean`, `p10`, `p50`, `p90`, `min`, `max`, `share_le_minus1`, `share_le_minus2`, `class_shares`, `valid_area_fraction`, `valid_area_km2`, `n_cells`. Missing values are `null`, never zero. A CSV export may be added for people; JSON is the contract.

### 9.6 MapLibre layer format (preliminary)
- A style with **no basemap tiles** and no external glyph or sprite requests (any text label needs a self-hosted glyph source). Basemap policy is Q9.
- `cells_<product>` GeoJSON, written once: one polygon per cell inside the Honduras buffer, integer `cell_id` (used with `promoteId`), `inside_fraction`.
- `values_<product>_<date>`: a compact array aligned with the cell order (`float32`; `null` for missing).
- The client joins values to cells through feature state and colours them by class limits from the catalog; a distinct "no data" class is used. **The speed of updating about 4,000 features on a date change was not tested** (PD).
- A table view of the same values for accessibility, because a WebGL map is not accessible by itself.

### 9.7 FastAPI contracts (preliminary, read-only, `/api/v1`)

| Method and path | Returns |
|---|---|
| `GET /health` | status, package id |
| `GET /catalog` | the catalog (§9.4) |
| `GET /products/{id}` | product metadata and provenance |
| `GET /products/{id}/dekads` | available dates and coverage status |
| `GET /products/{id}/stats?from=&to=&boundary=` | statistics series (§9.5) |
| `GET /products/{id}/stats/{date}` | one dekad, with class shares |
| `GET /layers/{id}/cells` | static cell geometry |
| `GET /layers/{id}/values/{date}` | values array |
| `GET /boundaries/{id}` | polygon and dataset provenance |
| `GET /compare?a=spc03&b=spa03&from=&to=` | **two separate series** on the common period; agreement statistics only if approved (DEC-31) |
| `GET /methods/{id}` | method definition and limitations |

Common behaviour: every response names `package_id` and `coverage_status`; `ETag` and `Cache-Control`; unknown product or date gives 404; invalid parameters give 422; a missing package gives 503. A request for the excluded product returns 404 as if it did not exist.

## 10. Proposed directory structure (not created)

```text
global-climate-intelligence/
├── docs/                          # documentation and docs/decisions/ (ADRs)
├── engine/                        # Climate Data Engine (Python package + CLI), tests
│   └── config/honduras.json       # allow-listed products, window rule, boundary reference
├── api/                           # FastAPI application, models, tests
├── web/                           # React + TypeScript + MapLibre, tests
├── reference/                     # committed, small: scripts, golden results, fixtures, source manifests, metadata extracts, lock files
├── data/                          # not in Git (README only)
│   ├── original/                  # verbatim extracts + source metadata, append-only
│   ├── processed/                 # catalog.json, stats/, layers/, boundaries/, build manifest
│   └── cache/                     # downloads in progress
└── .gitignore
```

## 11. Implementation plan by phases

| Phase | Content | Exit condition |
|---|---|---|
| **0 — Audit (this report)** | Audit and owner decisions | Report reviewed; §12 answered |
| **1 — Foundations** | ADRs; structure; pinned environment; preserve §8.1 items; correct `09` §7; save the unsaved scripts; harden the Range reader; engine core with unit and golden tests | Golden values reproduced; clean-machine reproduction recorded |
| **2 — Vertical slice, 2026 only** | Engine run for 2026; minimal API; minimal web (map, selection, grid, statistics, provenance); coverage status `partial` shown | Full journey works end to end on real 2026 data; AC from `11_HONDURAS_EXPLORER_PLAN.md` §11 that apply |
| **3 — History** | Authorized backfill 1991–2025 | Manifest `complete`; consecutive-dekad checks pass |
| **4 — Comparison and provenance** | Compare view, limitation texts, accessibility | Acceptance criteria met |
| **5 — Hardening and release candidate** | Performance, accessibility, reproducibility, deployment decision | Owner approval |

No other country or product is added before Phase 5. No schedule is given: capacity and date are unknown (DEC-14).

## 12. Questions requiring owner approval

| # | Question | Why it matters / options | Recommendation |
|---|---|---|---|
| **Q1** | The new decision "Honduras only" conflicts with the approved decision **A1** ("global coverage from the first MVP") in `03` §2 and with REQ-UX-001, REQ-GEO-001, goal G1 and AC-01 in `03`/`04`. Does Honduras-only supersede A1 for the MVP? | Documents must stay consistent (`AGENTS.md` §4) | Yes, recorded in an ADR, with `03`/`04` updated after approval |
| **Q2** | What is "original data"? (a) Verbatim extracts of the needed windows; (b) the full yearly NetCDF files | (a) about 8 GB downloaded, about 75 MB stored; (b) about 24 GB for SPI-3 alone, much more load on the provider | (a), with provenance; (b) only if you require the unmodified files |
| **Q3** | Boundary geometry (and whether "official" is required) | §6 | Natural Earth as development default; final choice after ODbL reading and the "official" question |
| **Q4** | Soil-moisture content in repository documents (`09`: 46 lines, `06`: 11, plan: 7, `04`: 2) | Your exclusion applies to public distribution; the repository may become public | Keep until a decision; for public release, remove or restrict derived numbers and the licence quotation |
| **Q5** | Two documents are numbered `10_` (`10_HONDURAS_EXPLORER_PLAN.md` and this report); `05` and `08` are unassigned (DEC-18) | Clarity | Renumber the plan, or mark it superseded |
| **Q6** | The earlier plan recommended no framework, no API server, no basemap, and no third-party runtime requests. The approved stack differs. Mark the plan superseded in part and update DEC-26/27/28 statuses? | Consistency | Yes |
| **Q7** | Create `docs/decisions/` and record ADRs for: Honduras-only scope; stack; file-based storage and separation; soil-moisture exclusion | `AGENTS.md` §5 requires them | Yes (first ADRs now needed) |
| **Q8** | Python version and how it is installed and pinned (DEC-26). The system interpreter is 3.9.6; its support status is unverified, and compatibility of the approved libraries with it was not checked | Foundation of the engine and API | Choose a maintained version before Phase 1 |
| **Q9** | MapLibre basemap policy: none (cells and boundaries only), or an external tile provider | An external provider adds third-party requests, terms, attribution, and privacy considerations | None for the vertical |
| **Q10** | Frontend build and test tooling (bundler, test runners, browser automation) | Not covered by the approved stack; dependencies need approval | Propose a minimal set in Phase 1 for approval |
| **Q11** | Commit real-data fixtures (114 KB) given DEC-34 (licence risk acceptance before public release)? | Fixtures are CC BY derived data | Commit only after DEC-34, or keep fixtures local meanwhile |
| **Q12** | Interface language (DEC-25) and accessibility target (DEC-20) for a WebGL map | Open from earlier | Needs your input |
| **Q13** | Authorize the backfill (DEC-29) and confirm that re-reading the 2026 files is acceptable if the provider has rewritten them | Reproducibility of the golden values | Authorize 2026 first |

## 13. Recommendation

**Ready.**
- The access route and structure of the two SPI-3 products.
- The M3 aggregation method and its code, which is deterministic, hand-verified, and reproduces every stored result.
- The synthetic test (re-run and passing).
- Natural Earth and geoBoundaries geometry loading, with measured effects on the Honduras statistics.

**Needs correction.**
- `09` §7 valid-cell percentages (T1).
- Missing provenance in samples and results (T2): `ETag`, hashes, script and package versions.
- Results that exist only in the conversation (T3).
- Hard-coded paths, absent retries and conditional reads (T4, T5).
- Preservation of the artifacts that live only in `/tmp` (§8.1).
- Consistency of `03`, `04`, `11_HONDURAS_EXPLORER_PLAN.md`, and the numbering with the approved decisions.

**Must be resolved before implementation begins.**
- Q1 (conflict with A1), Q2 (definition of original data), Q3 (boundary), Q7 (ADRs), Q8 (Python), Q9 (basemap policy), and Q4 (soil-moisture content in documents).

**What this audit cannot establish.** Whether the two SPI-3 products agree on any date other than 2026-10-21; the real behaviour over 1991–2026; whether published values are revised; the meaning of "actualized"; the accuracy of either boundary against an official source; how ODbL applies to the derived statistics; and the performance of the MapLibre layer design. None of these was tested.
