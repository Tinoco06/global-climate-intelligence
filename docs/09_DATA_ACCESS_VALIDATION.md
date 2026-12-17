# 09 — Data Access Validation: Copernicus GDO

**Status:** Draft for owner review — technical validation record, not an integration decision  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-16 (tests executed on the evening of 2026-12-16 local time, between about 01:10 and 01:30 UTC on 2026-12-17); notices and one correction added 2026-12-17

> **Notices of 2026-12-17.**
> 1. **Soil-moisture content.** This document analyses the GDO soil-moisture anomaly (`smang`), including statistics and quoted licence text. That product is **excluded from the public product** (`decisions/ADR-0008`). The content is retained as an **internal record**. Whether it must be removed or restricted before the repository is made public is **not decided** (DEC-40).
> 2. **Correction.** The valid-cell percentages in §7 were corrected (see the correction note there). No other result in this document was changed.
> 3. **Context.** The Phase 0 audit (`10_HONDURAS_VERTICAL_TECHNICAL_AUDIT.md`) classifies which results of this validation were re-executed, recovered from stored artifacts, or cannot be verified. The first MVP uses only SPI-3 CHIRPS and SPI-3 ERA5 (`decisions/ADR-0002`).

This document records an executed technical validation: can GCI obtain, read, and process real Copernicus Global Drought Observatory (GDO) raster data, and extract country-level statistics for Honduras. It follows `AGENTS.md` and builds on `06_DATA_SOURCES.md` §5. **It does not select a data source, an architecture, or a technology.** Items for owner decision are in §13–§14 and the register in `04_MVP_SCOPE.md` §10.

## 1. Scope, rules followed, and evidence labels

**Done:** discovery of GDO access routes; inspection of three real files; retrieval of small real samples; country statistics for Honduras with three boundary datasets and four aggregation methods; a code check against a hand-calculated case.

**Not done:** no frontend, backend, database, or production architecture; no account creation or credentials; no other product (ERA5-Land, C3S, CHIRPS direct, MODIS/VIIRS, SMAP, IRI) was tested; no scientific validation against independent observations; no commit.

**Evidence labels**

| Label | Meaning |
|---|---|
| **[T]** | Tested: executed in this validation and the result observed. Reproducible with §9. |
| **[M]** | Read from the provider's own machine-readable data during this validation: file attributes, product-configuration JSON, directory listings, HTTP headers. |
| **[V]** | Verified earlier on provider pages (`06_DATA_SOURCES.md`). |
| **[U]** | Not verified. |
| **[R]** | Recommendation or analysis by the author. Not a fact. |

**Safety of untrusted data.** Downloaded content was placed in its own directory (`/tmp/gci-data`, `/tmp/gci-val`), scripts in a separate directory (`/tmp/gci-scripts`), and Python was run in isolated mode (`-I`) with paths passed as arguments. The scripts and `curl` commands sent a generic `User-Agent` (`GCI-validation/0.1 (documentation research; read-only)`) with no personal data.

## 2. Summary of findings

1. **Numeric data are obtainable programmatically, without an account.** GDO publishes its indicator files in a public HTTPS tree (`/data/Drought_Observatories_datasets/...`) as yearly NetCDF-4 files and as ZIPs of GeoTIFFs, with `Accept-Ranges: bytes`. Three products were read successfully **[T]**.
2. **WMS and WCS do not provide numeric values.** WMS rejects `GetFeatureInfo` and `GetMetadata`. WCS returns 8-bit TIFFs with only 2–3 distinct values for the same area where the NetCDF holds continuous values **[T]**.
3. **Reading only the window needed is practical.** Honduras samples cost 9–20 MB per product instead of 109–688 MB per file **[T]**.
4. **Country statistics work and are method-sensitive in a measurable way.** An exact area-weighted method differs from centre-in-polygon by ≤ 0.0139 index units and from all-touched by ≤ 0.0367 for Honduras **[T]**. The boundary dataset changes results by ≤ 0.0064 **[T]**.
5. **Two GDO precipitation indicators disagree materially for the same country and date.** On 2026-10-21 the SPI-3 based on CHIRPS v3 puts **51.1 %** of Honduras's area at or below −1; the SPI-3 based on ERA5 puts **23.9 %** **[T]**. This is a scientific risk (§12), not a software defect.
6. **The routes are not documented as an API.** The file tree and the app endpoints work today, but the provider does not present them as a supported interface **[M]**. Files are **rewritten in place**, including past years **[M]**.
7. **Licence statements inside the same product conflict** (§11). CC BY 4.0 appears in four places; one embedded attribute states a non-commercial condition **[M]**. This needs confirmation from the provider before redistribution (DEC-16).
8. **Several earlier statements in `06_DATA_SOURCES.md` were wrong or outdated** (§15), notably the soil-moisture resolution and baseline.

## 3. Environment

| Item | Value |
|---|---|
| Machine | macOS (Darwin 25.6.0) |
| Python | 3.9.6 (system) in a throwaway virtual environment outside the repository |
| Libraries (pinned) | numpy 2.0.2, h5py 3.14.0, shapely 2.0.7 (GEOS 3.11.4), pyshp 3.1.10 |
| Network | HTTPS only; no credentials, cookies, or accounts |
| Repository changes | Only this document (and the consistency edits listed in §15). No code files, dependencies, or data were added to the repository |

The virtual environment and all downloaded data live under `/tmp` and are outside Git. They can be deleted at any time.

## 4. Access routes tested

Base host: `https://drought.emergency.copernicus.eu`.

| Route | What was tested | Result |
|---|---|---|
| **WMS** `/api/wms` | `GetCapabilities` (VERSION=1.1.1) | HTTP 200, 42,667 bytes; layers with time extents **[T]** |
| WMS `GetFeatureInfo` | Query on `smang` over Honduras, `INFO_FORMAT=text/plain` | HTTP 400 `Invalid request type`; the capabilities do not advertise it **[T]** |
| WMS `GetMetadata` | The link advertised in the capabilities, for `smang` and `spcST` | HTTP 400 `Invalid request type` **[T]** |
| WMS `GetMap` | Not tested. It returns a rendered image by definition. | **[U]** |
| **WCS 2.0.0** `/api/wcs` | `GetCapabilities`, `DescribeCoverage` for all 12 coverages, `GetCoverage` on a Honduras subset | See below **[T]** |
| Product-configuration JSON | `/services/config?appCode=gdo_download` (439,548 B) and `/services/productCfg?app=download` (10,113 B) | HTTP 200 JSON. Found by reading the download page's JavaScript. They carry each product's name, licence, `startDay`/`endDay`, file folder (`ftpUrl`), description, citation text, and catalogue link **[T,M]** |
| App endpoint `/services/getData2download` | `?format=nc` and `?format=tif`, `scale_id=gdo`, `action=getUrls`, `year=2026`, `prod_code=smang` | HTTP 200 JSON array with one URL: the yearly `.nc` or the yearly `.zip` **[T]**. It returns URLs only; it does not subset. |
| **Static file tree** `/data/Drought_Observatories_datasets/<folder>/<version>/` | Apache directory listings, `HEAD`, `Range` | HTTP 200; listing readable; `Accept-Ranges: bytes`; ranged `GET` returns HTTP 206 **[T]** |
| JRC Data Catalogue | Not read in this validation (requests were rejected earlier) | **[U]**. UUID links are in the configuration **[M]**. |

**WCS details [T].** The 12 coverages are `smian`, `fpanv`, `spaST`, `spaLT`, `cdiad`, `cdirc`, `lfinx_300_lgs`, `twsan`, `msfTS`, `spcST`, `spcLT`, `spgTS`. Supported formats are JPEG, PNG, and `image/tiff`.
- `smian` is **Europe only** (lat 22.75–72.25, lon −25.25–50.25, 1 arc-minute cells). The global soil-moisture layer `smang` is **not** a WCS coverage.
- The SPI coverages require a `SELECTED_TIMESCALE` parameter; without it they return an error.
- Every coverage declares the unit `W.m-2.Sr-1`, which is a placeholder and not the product's unit.
- `GetCoverage` for a Honduras subset returned a **deflate-compressed TIFF with `BitsPerSample=8`, `SampleFormat=1` (unsigned integer), no NoData tag, and no scale or offset**. The decoded pixels held **3 distinct values (0, 1, 2)** for `fpanv` and **2 distinct values (0, 1)** for `spaST` (SPI-3 ERA5, 26×16 cells). The NetCDF holds continuous `float32` SPI values from −2.68 to +0.74 for the same product and area. What the classes mean was not determined **[U]**.
- No way to select the date was found in the requests tried **[U]**.

**Conclusion.** Numeric values are available only through the **file route**. WMS and WCS are display services.

**File naming [M].** `<code>_m_gdo_<YYYYMMDD>_<YYYYMMDD>_t.nc`, one file per calendar year (first and last dekad date). `<code>_m_gdo_..._t.zip` holds one GeoTIFF per dekad plus `copyright.txt`. Each folder has a `copyright.txt` and a version sub-folder (`ver3-0-1`, `ver3-0-0`, `ver2-0-0`). The SPI folders exist for other accumulation periods (01, 03, 06, 09, 12, 24, 48 per the configuration) **[M]**; only SPI-3 was tested.

## 5. Products validated

| | Soil Moisture Index Anomaly | SPI-3 ERA5 | SPI-3 CHIRPS v3 |
|---|---|---|---|
| Product code | `smang` | `spa03` | `spc03` |
| Folder / version | `GDO_Soil_Moisture_Index_Anomaly/ver3-0-1` | `GDO_ERA5_Standardized_Precipitation_Index_SPI3/ver2-0-0` | `GDO_CHIRPS_Standardized_Precipitation_Index_SPI3/ver3-0-0` |
| File read | `smang_m_gdo_20260101_20261201_t.nc` | `spa03_m_gdo_20260101_20261201_t.nc` | `spc03_m_gdo_20260101_20261021_t.nc` |
| Size (`Content-Length`) | 688,164,862 B | 108,919,649 B | 479,413,010 B |
| `Last-Modified` (GMT) | Fri, 11 Dec 2026 12:06:51 | Wed, 16 Dec 2026 12:03:27 | Wed, 16 Dec 2026 14:26:41 |
| `ETag` | `"29048ffe-6625a870088da"` | `"67dfb61-662bf100e9b13"` | `"1c934312-662c1104bd37b"` |
| Format | NetCDF-4 / HDF5 (magic bytes `\x89HDF`) **[T]** | same | same |
| Data variable | `smang(time=34, lat=3000, lon=7200)` | `spa03(time=34, band=1, lat=720, lon=1440)` | `spc03(time=30, band=1, lat=2400, lon=7200)` |
| Type / compression | `float32`, gzip level 4 + shuffle | same | same |
| Chunks | (5, 500, 1200) | (1, 1, 720, 1440) | (1, 1, 2048, 2048) |
| Grid | EPSG:4326, 0.05° (3 arc-min), cell centres lon −179.975…179.975, lat 89.975…−59.975 | EPSG:4326, 0.25°, lon −179.875…179.875, lat 89.875…−89.875 | EPSG:4326, 0.05°, lon −179.975…179.975, lat 59.975…−59.975 |
| Latitude coverage | **−60° to 90°** | **−90° to 90°** | **−60° to 60°** |
| Time axis | `days since 2026-01-01`, 34 steps 0…334 (2026-01-01 … 2026-12-01) | same | 30 steps 0…293 (2026-01-01 … **2026-10-21**) |
| Missing value | `_FillValue = 1.0e20` | `_FillValue = NaN` | `_FillValue = NaN` |
| Units | `dimensionless` | `dimensionless` | `dimensionless` |
| Baseline | See §6 | 1991–2020 (configuration only) | 1991–2020 (configuration only) |
| Method (as described) | Standardized deviation of daily LISFLOOD modelled soil moisture, top two layers, produced for GloFAS 4 | SPI-3 from ERA5 precipitation reanalysis | SPI-3 from CHIRPS v3 (gauge and satellite) |

All rows above come from file attributes, headers, and the configuration **[T,M]**.

## 6. How to identify dates, resolution, units, missing values, and baseline

| Item | Where to read it | What was found |
|---|---|---|
| **Dates** | `time` variable and its `units`/`calendar` (`proleptic_gregorian`) **[M]** | Values count days since 1 January of the file's year. Decoded dates for the comparison sample were 2026-10-21, 11-01, 11-11, 11-21, 12-01 **[T]**. The SPI files label each step with the first day of its 10-day period (`35_START_PERIOD 2026-01-01`, `36_END_PERIOD 2026-01-10` for the first step) **[M]**. The file-level attributes describe the first step only and several are stale (see below). |
| **Resolution** | Coordinate spacing, and attributes (`09.resolution: 3 arcmin`; `12_RESOLUTION: [0.25]`) **[M,T]** | 0.05° (`smang`, `spc03`); 0.25° (`spa03`) |
| **Units** | `units`; `07_DATA_UOM` **[M]** | `dimensionless`. They are standardized indices, not physical quantities. |
| **Missing values** | `_FillValue` **[M]** | `1e20` (`smang`); `NaN` (SPI). In the Honduras window the missing mask was identical on every date **[T]**. |
| **Baseline** | `smang`: abstract attribute. SPI: **not in the file**; only in the product configuration's `info` text **[M]** | `smang`: 1995–2023 in the file, **1995–2024 in the configuration**. SPI: 1991–2020 in the configuration. |
| **Version** | Folder name; `22.version_notes` (smang); `28_PRODUCT_VERSION` (SPI) **[M]** | 3.0.1 / 2.0.0 / 3.0.0 |
| **Interpretation legend** | `values_legend` **[M]** | ≤ −1: drier than normal (sub-classes −1 to −1.5, −1.5 to −2, ≤ −2); −1 to 1: near normal; ≥ 1: wetter than normal |

**Inconsistencies in the provider's metadata [T,M]** (none was resolved by the author):
1. `smang` baseline: 1995–2023 (file) vs 1995–2024 (configuration).
2. `smang` embedded `time_series_end_day: 2026-01-11` and `date_created: 2026-01-11`, although the file spans to 2026-12-01 and was modified on 2026-12-11. **Do not use embedded date attributes; use the `time` variable.**
3. `spc03` embedded `14_EXTENT_WKT` is ±50° latitude. The folder's `README.txt` (dated 2026-05-07) says the real extent is ±60° and that files produced before that date carry the wrong metadata. The grid itself spans ±60° **[T]**.
4. `spc03` on the server ends on **2026-10-21**, while the configuration's `endDay` and the WMS time extent say **2026-12-01**. The reason was not determined **[U]**.
5. Licence statements conflict (§11).
6. The 2019 soil-moisture factsheet cited in `06` §5 describes a different method and resolution from the current metadata (§15).

## 7. Sample retrieval results

Method: `h5py` over a small HTTP Range reader that fetches 1 MiB blocks and counts bytes and requests (Appendix A, B). Only the Honduras window of the most recent time steps was read.

| Product | Window (lon, lat) | Window cells | Time steps | Dates | HTTP requests | Bytes transferred | Share of file |
|---|---|---|---|---|---|---|---|
| `smang` | −89.575…−82.925, 17.775…12.725 | 102 × 134 | 5 | 2026-10-21 … 2026-12-01 | 6 | 18,874,368 | 2.74 % |
| `spa03` | −89.375…−83.125, 17.625…12.875 | 20 × 26 | 5 | 2026-10-21 … 2026-12-01 | 6 | 19,922,944 | 18.29 % |
| `spc03` | −89.575…−82.925, 17.775…12.725 | 102 × 134 | 3 | 2026-10-01 … 2026-10-21 | 5 | 12,582,912 | 2.62 % |

Each extraction took about 6–12 seconds **[T]**. The bounding window is the Honduras bounding box (including the remote islets, see §8.1) plus about 0.2° padding.

**Total network use in this validation [T]:**

| Item | Bytes |
|---|---|
| Metadata inspections (7 × 1 MiB) | 7,340,032 |
| First extraction run (window too small; discarded, see below) | 34,603,008 |
| Final extraction run | 34,603,008 |
| Comparison extraction (`smang`, `spa03`, 5 dates each) | 38,797,312 |
| ZIP central directories (2 requests) | 83,137 |
| Configuration, capabilities, boundaries, listings | about 7.5 MB |
| **Approximately total** | **about 123 MB** |

Downloading the three whole files would have been 1,276.5 MB. **Of the 123 MB, about 35 MB was wasted** by a first extraction whose window stopped at 16.8°N and missed the northern islets. It was repeated with a window to 17.8°N. The first results were not used.

**Reading the sample [T].** Values were read as `float32`, missing cells identified (`1e20` or `NaN`), and the Honduras window summarized. Raw window statistics, with neighbouring countries and sea included:

| Product | Window used | Valid cells in window | Value range in window (first date shown) |
|---|---|---|---|
| `smang` | 102 × 134 (lat ≤ 17.8°N) | **59.8 %** (rest = sea, `1e20`) | −8.78 … +0.53 (2026-11-01) |
| `spa03` | 20 × 26 | 100 % (no sea mask) | −2.13 … +0.70 (2026-11-11) |
| `spc03` | 102 × 134 (lat ≤ 17.8°N) | **65.7 %** (rest = sea, `NaN`) | −3.38 … +2.20 (2026-10-01) |

**Correction of 2026-12-17 (re-executed).** The valid-cell percentages above were recalculated from the stored final samples during the Phase 0 audit and replace the earlier values. The value ranges were checked at the same time and are unchanged. The values that appeared here before were **69.4 % (`smang`) and 75.4 % (`spc03`)**. They came from a **first, smaller window (82 × 134 cells, lat ≤ 16.8°N)** that was overwritten when the window was extended to include the northern islets (§8.1). Those earlier values are a **historical result that cannot be reproduced**, because the first samples no longer exist. They are retained here only for traceability and are **not valid for the window described in §7**. The ranges illustrate that values lie outside the ±2 legend limits and that `spa03` has no sea mask.

## 8. Geographic test: Honduras

### 8.1 Boundaries used

No boundary dataset is approved (DEC-04). Honduras was a test case, and this section does not decide DEC-04.

| Dataset | Source and terms | Geometry |
|---|---|---|
| geoBoundaries gbOpen HND ADM0 (full) | API metadata **[T,M]**: source OpenStreetMap (Wambacher), `boundaryYearRepresented 2017`, source update 2023-01-19, build 2026-11-02. **Licence: Open Data Commons Open Database License 1.0** | MultiPolygon, 29 parts, ~45,231 vertices, valid |
| geoBoundaries gbOpen HND ADM0 (simplified) | same source and licence | MultiPolygon, ~5,329 vertices, valid |
| Natural Earth 10 m admin-0, v5.1.1 (`ne_10m_admin_0_countries`, `ADM0_A3 = HND`) | Public domain **[V]**; version read from the file **[T]** | MultiPolygon, 7 parts, ~1,184 vertices, valid |

**Remote islets.** Both full datasets include tiny polygons near (−83.93°, 17.41°), about 2–3 km² in total **[T]**. From the coordinates and general knowledge these appear to be the Swan Islands, a territory whose sovereignty is contested; that identification and the status of the territory were **not verified** in this validation **[U]**. If confirmed, their inclusion would be an example of the disputed-territory policy required by REQ-GEO-005 (DEC-04) **[R]**. The islets are negligible in area but extend the polygon's bounding box north to 17.42°, whereas the mainland and the Bay Islands end near 16.5°. This is why the first window (to 16.8°N) was too small.

**Area check.** The area obtained by summing exact cell-overlap weights on a sphere (radius 6371.0088 km) was **112,418 km²** (geoBoundaries full), 112,423 km² (simplified), and 112,642 km² (Natural Earth) **[T]**. geoBoundaries reports `meanAreaSqKM = 112,013.44` for the same polygon **[M]**. The author's value is 0.36 % higher; the cause was not determined (the provider's method is not stated) **[U]**.

### 8.2 Aggregation methods compared

Only cells with valid data are used. Cell area on a sphere: `R² · Δλ · |sin φ_n − sin φ_s|`.

| Method | Definition |
|---|---|
| **M1** | Cells whose centre lies in the polygon; unweighted mean |
| **M2** | All cells that touch the polygon; unweighted mean |
| **M3** | **Exact area-weighted:** weight = (fraction of the cell inside the polygon) × (cell area); mean over valid cells; also reports the valid-area fraction |
| **M4** | Cells whose centre lies in the polygon, weighted by cell area only (isolates the latitude effect) |

**Partial cells.** M3 treats a partially covered cell by its overlap fraction (intersection area with the polygon, computed with GEOS), and a cell without data contributes no weight. The reported `covered_valid_fraction` = valid weighted area ÷ total weighted area, which is the share of the country's area that has valid data (REQ-AGG-002).

**Code check (not a scientific result) [T].** `gci_zonal.py` was run on a synthetic 4×4 grid with a polygon covering overlap fractions 0.4/1/0.6 and one missing cell. All five outputs (M1, M2, M3, M4, valid fraction) and the four cell counts matched an independent hand calculation to 1e-9 (Appendix D).

### 8.3 Results

**Cell counts [T].** Each cell is classed as centre-inside / touched / fully inside / partial.

| Grid | geoBoundaries (full) | Natural Earth | Partial cells' share of country area |
|---|---|---|---|
| 0.05° (`smang`, `spc03`) | 3755 / 4053 / 3485 / 568 | 3773 / 4059 / 3497 / 562 | 7.4 % / 7.2 % |
| 0.25° (`spa03`) | 148 / 206 / 108 / 98 | 149 / 205 / 109 / 96 | 28.3 % / 27.7 % |

**Time series, M3 (geoBoundaries full) [T]:**

| Date | `smang` | `spa03` (SPI-3 ERA5) | `spc03` (SPI-3 CHIRPS) |
|---|---|---|---|
| 2026-10-01 | not read | not read | −0.982 |
| 2026-10-11 | not read | not read | −0.975 |
| 2026-10-21 | +0.149 | −0.651 | −1.085 |
| 2026-11-01 | −0.606 | −0.546 | not on server |
| 2026-11-11 | −0.455 | −0.578 | not on server |
| 2026-11-21 | −0.603 | −0.476 | not on server |
| 2026-12-01 | −0.808 | −0.231 | not on server |

**Sensitivity to the aggregation method (all dates, geoBoundaries full) [T].** Maximum absolute difference from M3:

| Product | M1 centre | M2 all-touched | M4 centre, area-weighted |
|---|---|---|---|
| `smang` (0.05°) | 0.0012 | 0.0136 | 0.0011 |
| `spc03` (0.05°) | 0.0034 | 0.0329 | 0.0018 |
| `spa03` (0.25°) | 0.0139 | 0.0367 | 0.0127 |

Honduras is a mid-size country at low latitude, so area weighting by latitude changes little. Differences were larger on the coarse 0.25° grid and for the all-touched method. **These magnitudes must not be assumed for small, island, or high-latitude countries; they were not tested.**

**Sensitivity to the boundary dataset [T].** Maximum absolute difference in M3, Natural Earth vs geoBoundaries (full): `smang` 0.0048, `spa03` 0.0043, `spc03` 0.0064. Simplified vs full geoBoundaries geometry differed by 0.001 or less in every value printed.

**Distribution within the country on the common date 2026-10-21, M3 [T]:**

| Product | Boundary | Mean | p10 | Median | p90 | Min | Max | Area ≤ −1 | Area ≤ −2 | Valid area | Cells |
|---|---|---|---|---|---|---|---|---|---|---|---|
| `smang` | geoBoundaries | +0.149 | −0.808 | +0.251 | +0.889 | −3.79 | +1.72 | 6.0 % | 1.1 % | 99.65 % | 3958 |
| `smang` | Natural Earth | +0.145 | −0.812 | +0.245 | +0.882 | −3.79 | +1.72 | 6.1 % | 1.1 % | 99.55 % | 3956 |
| `spa03` | geoBoundaries | −0.651 | −1.706 | −0.508 | +0.045 | −2.68 | +0.74 | 23.9 % | 6.3 % | 100.00 % | 206 |
| `spa03` | Natural Earth | −0.654 | −1.719 | −0.510 | +0.041 | −2.68 | +0.74 | 23.9 % | 6.3 % | 100.00 % | 205 |
| `spc03` | geoBoundaries | −1.085 | −2.183 | −1.028 | −0.082 | −3.86 | +1.10 | 51.1 % | 14.2 % | 100.00 % | 4050 |
| `spc03` | Natural Earth | −1.085 | −2.182 | −1.029 | −0.085 | −3.86 | +1.10 | 51.2 % | 14.2 % | 100.00 % | 4057 |

The percentile and "area ≤" figures are area-weighted. A value of "Area ≤ −1" is the share of the country's valid area at or below the GDO legend's "drier than normal" threshold.

### 8.4 Missing data inside the country [T]

| Product | Cells touching Honduras without data | Area without data (geoBoundaries / Natural Earth) | Where |
|---|---|---|---|
| `smang` | 95 / 103 | 390 km² (0.35 %) / 508 km² (0.45 %) | Coastal and island cells: Bay Islands, the Caribbean coast and lagoons of the Mosquitia, the Gulf of Fonseca, the Swan Islands. These are cells the land mask treats as sea. |
| `spc03` | 3 / 2 | 4.9 km² / 3.3 km² | The Swan Islands cell and one Bay Islands cell |
| `spa03` | 0 | 0 | No sea mask exists, so coastal 0.25° cells mix land and sea precipitation (§12) |

## 9. Reproducible procedure

All commands were run on 2026-12-16/17 and use a fixed directory layout. Scripts are in the appendices and must be saved under `/tmp/gci-scripts`: `gci_extract.py` loads `gci_inspect.py` from that exact path, so adjust the path in `gci_extract.py` if you use another location.

**Step 0 — Isolation and environment**
```sh
mkdir -p /tmp/gci-scripts /tmp/gci-data /tmp/gci-val
python3 -m venv /tmp/gci-venv
/tmp/gci-venv/bin/python -m pip install numpy==2.0.2 h5py==3.14.0 shapely==2.0.7 pyshp==3.1.10
```

**Step 1 — Discover products and file locations (public, small)**
```sh
B=https://drought.emergency.copernicus.eu
UA="GCI-validation/0.1 (documentation research; read-only)"
curl -s -A "$UA" "$B/services/config?appCode=gdo_download"  -o /tmp/gci-val/cfg_download.json
curl -s -A "$UA" "$B/services/productCfg?app=download"       -o /tmp/gci-val/productCfg_download.json
curl -s -A "$UA" "$B/data/Drought_Observatories_datasets/GDO_Soil_Moisture_Index_Anomaly/ver3-0-1/"
curl -s -A "$UA" "$B/data/Drought_Observatories_datasets/GDO_Soil_Moisture_Index_Anomaly/copyright.txt"
curl -s -A "$UA" "$B/services/getData2download?format=nc&scale_id=gdo&action=getUrls&year=2026&prod_code=smang"
```

**Step 2 — Inspect a remote file's structure without downloading it (Appendix A)**
```sh
D=$B/data/Drought_Observatories_datasets
/tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_inspect.py "$D/GDO_Soil_Moisture_Index_Anomaly/ver3-0-1/smang_m_gdo_20260101_20261201_t.nc"
/tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_inspect.py "$D/GDO_ERA5_Standardized_Precipitation_Index_SPI3/ver2-0-0/spa03_m_gdo_20260101_20261201_t.nc"
/tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_inspect.py "$D/GDO_CHIRPS_Standardized_Precipitation_Index_SPI3/ver3-0-0/spc03_m_gdo_20260101_20261021_t.nc"
```

**Step 3 — Extract the Honduras window of the latest time steps (Appendix B)**
```sh
mkdir -p /tmp/gci-data/samples
/tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_extract.py "$D/GDO_Soil_Moisture_Index_Anomaly/ver3-0-1/smang_m_gdo_20260101_20261201_t.nc" smang -89.6 12.7 -82.9 17.8 5 /tmp/gci-data/samples/smang_hnd_cmp.npz
/tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_extract.py "$D/GDO_ERA5_Standardized_Precipitation_Index_SPI3/ver2-0-0/spa03_m_gdo_20260101_20261201_t.nc" spa03 -89.6 12.7 -82.9 17.8 5 /tmp/gci-data/samples/spa03_hnd_cmp.npz
/tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_extract.py "$D/GDO_CHIRPS_Standardized_Precipitation_Index_SPI3/ver3-0-0/spc03_m_gdo_20260101_20261021_t.nc" spc03 -89.6 12.7 -82.9 17.8 3 /tmp/gci-data/samples/spc03_hnd.npz
```
Arguments are: URL, variable, min lon, min lat, max lon, max lat, number of last time steps, output file. In zsh, pass the four coordinates as separate words (a quoted variable will not split). Because the provider rewrites files, later runs will return newer dates and possibly different values; compare `ETag` and `Last-Modified` first (§5).

**Step 4 — Download boundaries (small)**
```sh
mkdir -p /tmp/gci-data/boundaries && cd /tmp/gci-data/boundaries
curl -s -A "$UA" "https://www.geoboundaries.org/api/current/gbOpen/HND/ADM0/" -o gb_meta.json
# read gjDownloadURL and simplifiedGeometryGeoJSON from gb_meta.json, then:
curl -sL -A "$UA" "<gjDownloadURL>"                -o hnd_gb_adm0.geojson
curl -sL -A "$UA" "<simplifiedGeometryGeoJSON>"    -o hnd_gb_adm0_simplified.geojson
curl -sL -A "$UA" "https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_0_countries.zip" -o ne_10m_admin_0_countries.zip
```

**Step 5 — Verify the zonal code against the hand-calculated case (Appendix D)**
```sh
/tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_synthetic_test.py
```

**Step 6 — Country statistics (Appendix C)**
```sh
mkdir -p /tmp/gci-data/results
for p in smang_hnd_cmp spa03_hnd_cmp spc03_hnd; do
  /tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_zonal.py /tmp/gci-data/samples/$p.npz "geojson:/tmp/gci-data/boundaries/hnd_gb_adm0.geojson" /tmp/gci-data/results/${p}_gbfull.json
  /tmp/gci-venv/bin/python -I /tmp/gci-scripts/gci_zonal.py /tmp/gci-data/samples/$p.npz "ne:/tmp/gci-data/boundaries/ne_10m_admin_0_countries.zip:HND" /tmp/gci-data/results/${p}_ne.json
done
```
To reproduce another country, change the bounding box in Step 3 and the polygon selection in Step 6. Only Honduras was run.

## 10. Limitations found

1. **Routes are undocumented.** The configuration endpoints and `getData2download` were found by reading the web app's JavaScript. The file tree is publicly listable, but no document describes it as a supported interface **[M]**.
2. **Files are mutable.** All yearly files in the CHIRPS-SPI folder were modified on 2026-12-16 between 13:20 and 14:26, and in the ERA5-SPI folder on 2026-12-15/16 **[M]**. Past years can change, so an ingested value is not immutable. Reproducibility requires recording `ETag`, `Last-Modified`, folder version, and retrieval time.
3. **Large files.** Yearly files are 109–688 MB (ZIPs are larger). The three products' complete archives are about 21.9 GB (`smang`, 1995–2026), 19.6 GB (`spc03`, 1991–2026), and 4.0 GB (`spa03`, 1991–2026) as `.nc`, using the listings' rounded sizes **[M]**. The other six SPI accumulation periods exist for each SPI family **[M]** and were not sized.
4. **Range reading depends on chunking.** The extraction was cheap because the chunks are large compared with the window. For `spa03` each time step is one global chunk, so one step costs about 4 MB regardless of window size (19.9 MB were transferred for 5 steps) **[T]**.
5. **Product extent differs.** Soil moisture: −60°…90°; SPI-CHIRPS: ±60°; SPI-ERA5: global. No product was tested on a country outside its extent.
6. **`spc03` ends 2026-10-21** on the server (unexplained, §6).
7. **No sea mask in `spa03`.**
8. **WMS and WCS are not numeric** (§4).
9. **Honduras only.** One country, one season of dekads, three boundary datasets.
10. **No independent check.** The values were not compared with station data or any other source.
11. **The time chunk length differs:** 5 steps for `smang` and 1 step for the SPI files, so the cost of reading a long time series differs by product **[T]**.
12. **The embedded file metadata is partly stale** (§6).
13. **Script limitations.** The scripts use only the standard library and the four pinned packages. `gci_extract.py` has the path of `gci_inspect.py` hard-coded. The HTTP reader has no retries, caching to disk, or integrity check beyond HTTP status.

## 11. Access requirements

| Requirement | Finding |
|---|---|
| Authentication | None for any route used **[T]** |
| Rate limits and quotas | None documented **[U]**. No throttling was observed: every request other than the deliberate probes (which returned HTTP 400) returned HTTP 200 or 206. The number of requests was not counted and was modest (dozens), so this says nothing about sustained load **[T]**. |
| Automated-access policy | Not found in the pages read **[U]** |
| Transport | HTTPS; `Accept-Ranges: bytes`; HTTP/2 **[T]** |
| **Licence (product level)** | `copyright.txt` in each product folder (3 read), the `DATASET_COPYRIGHT` attribute inside each file, and the product configuration state: "(c) European Union, 2026 … licensed under the Creative Commons Attribution 4.0 International (CC BY 4.0) license … Reuse is allowed for non-commercial and commercial purposes, provided appropriate credit is given ("(c) European Union, Joint Research Centre") and changes are clearly indicated." **[M]** |
| **Conflicting statement** | The `05.citation_statement` attribute inside `smang_…2026….nc` says "Reproduction for non-commercial purposes is authorised, provided the source is acknowledged" and asks for the acknowledgement "European Drought Observatory, https://edo.jrc.ec.europa.eu (C) European Commission - JRC, 2012 - 202x" **[M]** |
| Site terms | The general terms page (`06` §5): CEMS attribution notice, "information purposes only", and "some data … are restricted according to article 53" **[V]** |
| Attribution to apply if all statements are honoured **[R]** | "(c) European Union, Joint Research Centre", a link to CC BY 4.0, an indication that data were modified (country aggregation, window extraction), and the CEMS notice from the terms page |
| Redistribution of derived data | **Not established.** Which statement governs is for the provider to confirm (DEC-16). The provider contact listed in the SPI files is a functional mailbox `JRC-EMS-DROUGHT@ec.europa.eu` **[M]**. It was not contacted; that is an owner decision. |
| Boundary licence | geoBoundaries (this country): ODbL 1.0, which has share-alike and attribution conditions; Natural Earth: public domain **[T,V]**. The effect on the open-source licence (DEC-12) and on redistribution of derived products needs review. |

## 12. Scientific risks

1. **Two GDO precipitation indicators disagree.** On 2026-10-21 the SPI-3 from CHIRPS v3 has a country mean of −1.085 with 51.1 % of the area ≤ −1, and the SPI-3 from ERA5 has a mean of −0.651 with 23.9 % ≤ −1 **[T]**. Both are labelled SPI-3 with the same stated baseline (1991–2020, configuration only). The files do not explain the difference, and no independent data were used to judge which is closer to observed conditions. **Showing both without explanation, or showing one as authoritative, would be unsupported** (REQ-IND-005).
2. **Soil moisture anomaly is a hydrological model product,** not an observation, derived from LISFLOOD for GloFAS 4 **[M]**. On 2026-10-21 its country mean was +0.149, in the legend's "near normal" band. The SPI-3 from CHIRPS (−1.085) fell in the "drier than normal" band, and the SPI-3 from ERA5 (−0.651) was in the "near normal" band on its dry side **[T]**. These are different quantities and should not be compared as if equivalent.
3. **Baseline ambiguity.** `smang` has two stated baselines (1995–2023 and 1995–2024). The SPI baseline is not inside the files.
4. **Coarse grid and no sea mask for `spa03`.** 28 % of Honduras's area lies in partially covered 0.25° cells, and those cells mix land and sea precipitation **[T]**.
5. **Index values outside the legend range.** Within Honduras on 2026-10-21 the minimum values were −3.79 (`smang`) and −3.86 (`spc03`), and the stored sample window (which includes neighbouring areas) reaches −8.78 for `smang` on 2026-11-01 (re-executed on 2026-12-17), whereas the legend stops at ±2 **[T]**. The statistical treatment of extremes was not examined **[U]**.
6. **Coverage of the products differs** (§10). A country-level "no value" must be distinguished from "near normal".
7. **The latest dekad and recent history can change** because files are rewritten **[M]**. Whether published values are revised, and by how much, was not measured **[U]**.
8. **The method of aggregation matters, particularly for coarse grids and the all-touched method** (§8.3).
9. **Disputed or remote territory** inside a country polygon (Swan Islands) changes bounding boxes and coverage fractions (§8.1).
10. **Misreading display classes as values.** The WCS output has only a few integer classes and an unrelated unit declaration **[T]**.
11. **Data class.** All three products are derived indicators (from reanalysis, a gauge–satellite blend, or a hydrological model), so the "Historical indicator" class in `03` §3 is appropriate. The labelled classes of their inputs differ and must be shown **[R]**.

## 13. Integration recommendation [R]

These are recommendations from the evidence. They are not decisions, and the owner decides (DEC-02, DEC-05, DEC-15, DEC-16).

1. **Technical feasibility is established for the file route.** The GDO file tree can be read programmatically, without credentials, with partial reads. A scheduled server-side job could read the latest dekad and precompute country values, so the browser never touches source files (REQ-NFR-005).
2. **Do not make GDO a hard dependency until the licence question and the endpoint stability question are answered.** Ask the provider (a) which licence statement governs, (b) whether the file tree is a supported public interface and what usage load is acceptable, and (c) whether revisions of published dekads are announced.
3. **If a GDO indicator is chosen for the MVP, choose one first.** Summary of the evidence per candidate:

   | Candidate | In favour | Against |
   |---|---|---|
   | SPI-3 ERA5 (`spa03`) | Global latitude coverage; smallest files (≈109 MB/yr); full set to 2026-12-01 | 0.25° grid; no sea mask; 28 % of Honduras's area in partial cells; disagrees with the CHIRPS variant |
   | SPI-3 CHIRPS (`spc03`) | 0.05° grid; land mask; gauge–satellite basis | No coverage beyond ±60°; ends 2026-10-21 on the server; large files (≈550 MB/yr); extent metadata wrong in files before 2026-05-07 |
   | Soil moisture anomaly (`smang`) | 0.05°; extent −60…90°; relevant to agriculture (A4) | Model product; two stated baselines; sea mask removes ≈0.35–0.45 % of Honduras's area; largest files (≈688 MB/yr) |

4. **Aggregation.** For Honduras, the exact area-weighted mean with a valid-area fraction (M3) agrees closely with simpler methods on 0.05° grids and differs a little more on 0.25°. The all-touched method differed the most and is the least defensible. **[R]** Prefer M3 or an equivalent, report the valid-area fraction, and test small, island, high-latitude, and 180°-crossing countries before generalizing (DEC-05, DEC-06).
5. **Provenance.** Record folder version, file name, `ETag`, `Last-Modified`, retrieval time, and the baseline source for every ingested update (REQ-PRV-001, REQ-PRV-005).
6. **Ingestion volume.** A first global history load of one product is on the order of 4–22 GB for the SPI-3 and soil-moisture archives (§10), and an update of one dekad is on the order of 3–20 MB per product, estimated by dividing file size by the number of steps **[R]**; it was not measured for the whole globe.
7. **Boundaries.** Both datasets worked. Natural Earth is public domain; the geoBoundaries data used here is ODbL. Decide with the licence question in mind (DEC-04, DEC-12).

## 14. Pending verification

1. Confirmation from the provider of the governing licence, the Article 53 scope, the status of the file tree as a supported interface, acceptable load, and revision policy.
2. Why `spc03` ends 2026-10-21; whether preliminary data exist after that.
3. Which `smang` baseline is correct (1995–2023 or 1995–2024); where SPI baselines are formally documented.
4. The meaning of the WCS categories, and whether any date selection exists.
5. The ZIP/GeoTIFF route was listed but **no GeoTIFF was read**.
6. Other SPI accumulation periods and the products not tested (SPEI, fAPAR anomaly, RDrI-Agri, CDI).
7. Aggregation tests on small countries, island states, high-latitude countries, and countries crossing ±180°.
8. A comparison of the SPI variants against independent observations.
9. Whether published values are revised and by how much (compare repeated retrievals over time).
10. A global run to measure whole-world update time and size.
11. Whether the JRC Data Catalogue records (UUIDs) provide DOIs and stable metadata.

## 15. Corrections to earlier documents

The following statements in `06_DATA_SOURCES.md` §5 were superseded by this validation. They were updated in the same change, with a pointer to this document:
- **Soil-moisture resolution and baseline:** the 2019 factsheet (0.1°, baseline 2001–2017, MODIS/ESA CCI ensemble) does not describe the current product, which is 3 arc-minute (0.05°), LISFLOOD-based, baseline 1995–2023/2024 **[M]**.
- **File access:** "file access and formats unverified" is now verified for three products.
- **Licence:** per-product CC BY 4.0 statements exist, together with a conflicting embedded statement.
- **WCS:** exists, but it is not numeric.
- **Extent:** soil moisture does not cover the globe (−60°…90°); SPI-CHIRPS is ±60°.

`04_MVP_SCOPE.md` §4.1 and §4.2 were updated to remove the claim that GDO file access is unverified.

---

# Appendices: scripts exactly as executed

The four scripts below are verbatim copies of the files run during this validation. They are validation aids, not project code, and are not part of the repository source tree. Save them under `/tmp/gci-scripts/` (see §9).

## Appendix A — gci_inspect.py

Inspects a remote NetCDF-4/HDF5 file using HTTP Range requests only, and defines the `HttpRangeFile` reader reused by Appendix B.

```python
#!/usr/bin/env python3
"""Inspect a remote NetCDF-4/HDF5 file using HTTP Range requests only.

Usage: python -I gci_inspect.py URL

Prints file size, global attributes, dimensions, variables (shape, dtype, chunks,
compression, attributes) and the first/last values of 1-D coordinate variables.
Reports how many bytes / requests were actually transferred.
No data variable is read in full: only metadata and coordinate arrays.
"""
import io
import sys
import urllib.request

import h5py
import numpy as np

UA = "GCI-validation/0.1 (documentation research; read-only)"


class HttpRangeFile(io.RawIOBase):
    """Read-only, seekable file object backed by HTTP Range requests with a block cache."""

    def __init__(self, url, block=1 << 20):
        self.url, self.block, self.pos = url, block, 0
        self.cache, self.requests, self.bytes = {}, 0, 0
        req = urllib.request.Request(url, method="HEAD", headers={"User-Agent": UA})
        with urllib.request.urlopen(req, timeout=60) as r:
            self.size = int(r.headers["Content-Length"])
            if r.headers.get("Accept-Ranges") != "bytes":
                raise RuntimeError("server does not advertise Accept-Ranges: bytes")

    def readable(self):
        return True

    def seekable(self):
        return True

    def tell(self):
        return self.pos

    def seek(self, off, whence=0):
        self.pos = {0: off, 1: self.pos + off, 2: self.size + off}[whence]
        return self.pos

    def _fetch_run(self, first, last):
        start, end = first * self.block, min((last + 1) * self.block, self.size) - 1
        req = urllib.request.Request(
            self.url, headers={"User-Agent": UA, "Range": f"bytes={start}-{end}"}
        )
        with urllib.request.urlopen(req, timeout=120) as r:
            if r.status != 206:
                raise RuntimeError(f"expected HTTP 206, got {r.status}")
            data = r.read()
        self.requests += 1
        self.bytes += len(data)
        for i in range(first, last + 1):
            self.cache[i] = data[(i - first) * self.block : (i - first + 1) * self.block]

    def readinto(self, buf):
        n = min(len(buf), max(0, self.size - self.pos))
        if n == 0:
            return 0
        b0, b1 = self.pos // self.block, (self.pos + n - 1) // self.block
        i = b0
        while i <= b1:  # fetch each contiguous run of missing blocks with ONE request
            if i in self.cache:
                i += 1
                continue
            j = i
            while j + 1 <= b1 and (j + 1) not in self.cache:
                j += 1
            self._fetch_run(i, j)
            i = j + 1
        out = b"".join(self.cache[k] for k in range(b0, b1 + 1))
        off = self.pos - b0 * self.block
        buf[:n] = out[off : off + n]
        self.pos += n
        return n


def dec(v):
    if isinstance(v, bytes):
        return v.decode("utf-8", "replace")
    if isinstance(v, np.ndarray) and v.dtype.kind in "SO":
        return [dec(x) for x in v.tolist()]
    if isinstance(v, np.ndarray):
        return v.tolist() if v.size <= 8 else f"<array {v.shape} {v.dtype}>"
    return v


def main(url):
    f = HttpRangeFile(url)
    print(f"URL: {url}\nfile size: {f.size:,} bytes ({f.size/1e6:.1f} MB)")
    with h5py.File(f, "r") as h:
        print("\n-- global attributes --")
        for k, v in h.attrs.items():
            print(f"  {k}: {str(dec(v))[:200]}")
        print("\n-- variables --")
        for name, ds in h.items():
            if not isinstance(ds, h5py.Dataset):
                print(f"  [group] {name}")
                continue
            print(f"  {name}: shape={ds.shape} dtype={ds.dtype} chunks={ds.chunks} "
                  f"compression={ds.compression}({ds.compression_opts}) shuffle={ds.shuffle}")
            for k, v in ds.attrs.items():
                if k in ("DIMENSION_LIST", "REFERENCE_LIST"):
                    continue
                print(f"      @{k} = {str(dec(v))[:160]}")
            if ds.ndim == 1 and ds.size > 1 and ds.dtype.kind in "fiu":
                a = ds[:]
                print(f"      first={a[0]!r} second={a[1]!r} last={a[-1]!r} n={a.size}")
    print(f"\nHTTP requests: {f.requests}; bytes transferred: {f.bytes:,} "
          f"({100*f.bytes/f.size:.3f}% of file)")


if __name__ == "__main__":
    main(sys.argv[1])
```

## Appendix B — gci_extract.py

Extracts a longitude/latitude window for the most recent time steps from a remote file, and records provenance and byte accounting.

```python
#!/usr/bin/env python3
"""Extract a lon/lat window for selected time steps from a remote GDO NetCDF-4 file
using HTTP Range requests only (no full download).

Usage:
  python -I gci_extract.py URL VAR MINLON MINLAT MAXLON MAXLAT LAST_N OUT.npz

  LAST_N  number of most recent time steps to read (contiguous, at the end of the file)

Output: compressed .npz with arrays data[T,Y,X] (raw values, fill NOT yet masked),
lat[Y], lon[X], days[T] and a JSON string `meta` with provenance and accounting.
Also prints a short summary. Run with `python -I` and pass paths as arguments.
"""
import datetime as dt
import importlib.util
import json
import sys

import h5py
import numpy as np

# Re-use HttpRangeFile from gci_inspect.py (isolated mode does not add the script dir to sys.path)
spec = importlib.util.spec_from_file_location("gci_inspect", "/tmp/gci-scripts/gci_inspect.py")
gi = importlib.util.module_from_spec(spec)
spec.loader.exec_module(gi)


def window_indices(coord, lo, hi):
    """Indices of cells whose CENTRE lies in [lo, hi]; works for ascending or descending axes."""
    idx = np.where((coord >= lo) & (coord <= hi))[0]
    return int(idx.min()), int(idx.max()) + 1


def main(url, var, minlon, minlat, maxlon, maxlat, last_n, out):
    f = gi.HttpRangeFile(url)
    with h5py.File(f, "r") as h:
        ds = h[var]
        lat, lon, days = h["lat"][:], h["lon"][:], h["time"][:]
        i0, i1 = window_indices(lat, minlat, maxlat)
        j0, j1 = window_indices(lon, minlon, maxlon)
        T = ds.shape[0]
        t0 = T - last_n
        sl = [slice(t0, T)] + [slice(None)] * (ds.ndim - 3) + [slice(i0, i1), slice(j0, j1)]
        data = ds[tuple(sl)]
        data = data.reshape(data.shape[0], i1 - i0, j1 - j0)  # drop singleton band axis if any
        fill = ds.attrs.get("_FillValue")
        scale = float(np.ravel(ds.attrs.get("scale_factor", [1.0]))[0])
        offset = float(np.ravel(ds.attrs.get("add_offset", [0.0]))[0])
        t_units = gi.dec(h["time"].attrs["units"])
        base = dt.datetime.strptime(t_units.split("since")[1].strip(), "%Y-%m-%d %H:%M:%S")
        dates = [(base + dt.timedelta(days=int(d))).date().isoformat() for d in days[t0:]]
        meta = dict(
            url=url, variable=var, file_bytes=f.size, shape_full=list(ds.shape),
            chunks=list(ds.chunks) if ds.chunks else None, dtype=str(ds.dtype),
            fill_value=None if fill is None else float(np.ravel(fill)[0]),
            scale_factor=scale, add_offset=offset, time_units=t_units,
            time_steps_read=list(range(t0, T)), dates_read=dates,
            window_lon=[float(lon[j0]), float(lon[j1 - 1])],
            window_lat=[float(lat[i0]), float(lat[i1 - 1])],
            window_shape=list(data.shape[1:]),
            cell_size_lon=float(abs(lon[1] - lon[0])), cell_size_lat=float(abs(lat[1] - lat[0])),
            http_requests=f.requests, bytes_transferred=f.bytes,
            fraction_of_file=f.bytes / f.size,
            retrieved_utc=dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        )
    np.savez_compressed(out, data=data, lat=lat[i0:i1], lon=lon[j0:j1], days=days[t0:], meta=json.dumps(meta))
    print(json.dumps({k: meta[k] for k in (
        "variable", "dates_read", "window_shape", "window_lon", "window_lat", "cell_size_lon",
        "chunks", "fill_value", "http_requests", "bytes_transferred", "file_bytes")}, indent=1))
    print(f"bytes transferred = {f.bytes:,} ({100*f.bytes/f.size:.2f}% of the {f.size/1e6:.0f} MB file)")


if __name__ == "__main__":
    a = sys.argv
    main(a[1], a[2], *map(float, a[3:7]), int(a[7]), a[8])
```

## Appendix C — gci_zonal.py

Computes country statistics for a sample with four aggregation methods (M1–M4).

```python
#!/usr/bin/env python3
"""Zonal statistics of a small gridded sample for one country polygon, four aggregation methods.

Usage:
  python -I gci_zonal.py SAMPLE.npz BOUNDARY_SPEC OUT.json
  BOUNDARY_SPEC = geojson:/path/file.geojson   |   ne:/path/ne_10m_admin_0_countries.zip:ADM0_A3

Grid assumptions (checked at run time): regular lon/lat grid, WGS84 degrees, cell CENTRES in
`lat`/`lon`, so each cell spans centre +/- half cell size.

Methods (all use only cells with VALID data; missing = NaN or |value|>=1e19):
  M1 centre-in-polygon, unweighted mean
  M2 all-touched (any overlap with polygon), unweighted mean
  M3 exact area-weighted: weight = (fraction of the cell inside the polygon) x (spherical cell area)
  M4 centre-in-polygon, weighted by spherical cell area only (isolates the latitude effect)

Also reported for M3: covered_valid_fraction = valid weighted area / total weighted area of the
polygon, i.e. the share of the country's area for which the product has valid data (REQ-AGG-002).
Cell area uses a sphere of radius 6371.0088 km: A = R^2 * dlon(rad) * |sin(lat_n) - sin(lat_s)|.
"""
import io
import json
import sys
import zipfile

import numpy as np
import shapefile  # pyshp
import shapely
from shapely.geometry import shape

R_KM = 6371.0088


def load_geometry(spec):
    kind, rest = spec.split(":", 1)
    if kind == "geojson":
        gj = json.load(open(rest))
        geoms = [shape(f["geometry"]) for f in gj["features"]]
        g = shapely.union_all(geoms) if len(geoms) > 1 else geoms[0]
        label = f"geojson:{rest.split('/')[-1]}"
    elif kind == "ne":
        path, code = rest.rsplit(":", 1)
        z = zipfile.ZipFile(path)
        base = [n for n in z.namelist() if n.endswith(".shp")][0][:-4]
        r = shapefile.Reader(shp=io.BytesIO(z.read(base + ".shp")), dbf=io.BytesIO(z.read(base + ".dbf")),
                             shx=io.BytesIO(z.read(base + ".shx")))
        names = [f[0] for f in r.fields[1:]]
        hit = [sr for sr in r.iterShapeRecords() if dict(zip(names, sr.record))["ADM0_A3"] == code]
        assert len(hit) == 1, f"expected 1 feature for {code}, got {len(hit)}"
        g = shape(hit[0].shape.__geo_interface__)
        label = f"naturalearth:{path.split('/')[-1]}:{code}"
    else:
        raise SystemExit("unknown boundary kind")
    if not g.is_valid:
        g = shapely.make_valid(g)
    return g, label


def wquantile(values, weights, q):
    o = np.argsort(values)
    v, w = values[o], weights[o]
    c = np.cumsum(w) - 0.5 * w
    return float(np.interp(q * w.sum(), c, v))


def main(npz_path, bspec, out):
    z = np.load(npz_path, allow_pickle=False)
    data, lat, lon = z["data"].astype("float64"), z["lat"], z["lon"]
    meta = json.loads(str(z["meta"]))
    dlon, dlat = abs(lon[1] - lon[0]), abs(lat[1] - lat[0])
    geom, blabel = load_geometry(bspec)
    minx, miny, maxx, maxy = geom.bounds
    assert lon.min() - dlon / 2 <= minx and lon.max() + dlon / 2 >= maxx, "window does not cover polygon in lon"
    assert lat.min() - dlat / 2 <= miny and lat.max() + dlat / 2 >= maxy, "window does not cover polygon in lat"

    LON, LAT = np.meshgrid(lon, lat)
    lo, la = LON.ravel(), LAT.ravel()
    cells = shapely.box(lo - dlon / 2, la - dlat / 2, lo + dlon / 2, la + dlat / 2)
    shapely.prepare(geom)
    centre_in = shapely.contains_xy(geom, lo, la)
    touched = shapely.intersects(geom, cells)
    inside = shapely.contains(geom, cells)
    frac = np.zeros(lo.size)
    frac[inside] = 1.0
    partial = touched & ~inside
    frac[partial] = shapely.area(shapely.intersection(geom, cells[partial])) / (dlon * dlat)
    area_km2 = (R_KM ** 2) * np.radians(dlon) * np.abs(
        np.sin(np.radians(la + dlat / 2)) - np.sin(np.radians(la - dlat / 2)))
    w_exact = frac * area_km2
    w_centre = centre_in * area_km2

    fill = meta["fill_value"]
    res = dict(boundary=blabel, sample=npz_path.split("/")[-1], variable=meta["variable"],
               cell_deg=[dlon, dlat], n_cells_window=int(lo.size),
               n_cells_centre_in=int(centre_in.sum()), n_cells_touched=int(touched.sum()),
               n_cells_fully_inside=int(inside.sum()), n_cells_partial=int(partial.sum()),
               polygon_area_km2_from_cells=float(w_exact.sum()),
               partial_cells_share_of_area=float(w_exact[partial].sum() / w_exact.sum()),
               dates={})
    for t, date in enumerate(meta["dates_read"]):
        v = data[t].ravel()
        bad = np.isnan(v)
        if fill is not None and not np.isnan(fill):
            bad |= (v == fill) | (np.abs(v) >= 1e19)
        v = np.where(bad, np.nan, v * meta["scale_factor"] + meta["add_offset"])
        ok = ~bad
        d = {}
        m = centre_in & ok
        d["M1_centre_unweighted"] = dict(mean=float(v[m].mean()), n=int(m.sum()))
        m = touched & ok
        d["M2_all_touched_unweighted"] = dict(mean=float(v[m].mean()), n=int(m.sum()))
        wv = w_exact * ok
        d["M3_exact_area_weighted"] = dict(
            mean=float((wv[ok] * v[ok]).sum() / wv.sum()), n=int((wv > 0).sum()),
            covered_valid_fraction=float(wv.sum() / w_exact.sum()),
            valid_area_km2=float(wv.sum()),
            p10=wquantile(v[wv > 0], wv[wv > 0], 0.10), p50=wquantile(v[wv > 0], wv[wv > 0], 0.50),
            p90=wquantile(v[wv > 0], wv[wv > 0], 0.90),
            min=float(v[wv > 0].min()), max=float(v[wv > 0].max()),
            share_le_minus1=float(wv[(v <= -1) & (wv > 0)].sum() / wv.sum()),
            share_le_minus2=float(wv[(v <= -2) & (wv > 0)].sum() / wv.sum()))
        wc = w_centre * ok
        d["M4_centre_area_weighted"] = dict(mean=float((wc[ok] * v[ok]).sum() / wc.sum()), n=int((wc > 0).sum()))
        res["dates"][date] = d
    json.dump(res, open(out, "w"), indent=1)
    print(f"{res['variable']} | {blabel} | cells: centre-in={res['n_cells_centre_in']} touched={res['n_cells_touched']} "
          f"inside={res['n_cells_fully_inside']} partial={res['n_cells_partial']} | area from cells = "
          f"{res['polygon_area_km2_from_cells']:.0f} km2 | partial-cell share of area = {100*res['partial_cells_share_of_area']:.1f}%")
    for date, d in res["dates"].items():
        m3 = d["M3_exact_area_weighted"]
        print(f"  {date}  M1={d['M1_centre_unweighted']['mean']:+.3f}  M2={d['M2_all_touched_unweighted']['mean']:+.3f}  "
              f"M3={m3['mean']:+.3f}  M4={d['M4_centre_area_weighted']['mean']:+.3f}  | valid area {100*m3['covered_valid_fraction']:.1f}%")


if __name__ == "__main__":
    main(*sys.argv[1:4])
```

## Appendix D — gci_synthetic_test.py

Code verification against a hand-calculated synthetic case. This is not a scientific result.

```python
#!/usr/bin/env python3
"""Code verification (NOT a scientific result): checks gci_zonal.py against a hand-calculated case.

Usage: python -I gci_synthetic_test.py
Writes only to /tmp/gci-test. Exits non-zero if any expected value does not match.

Synthetic setup: 4x4 grid of 1-degree cells (lon centres 0.5..3.5, lat centres 3.5..0.5), values 1..16,
one missing cell (NaN) inside the polygon, polygon = square lon 0.6..2.6, lat 0.6..2.6.
Per-axis overlap fractions: [0.4, 1.0, 0.6, 0.0]. Expected values are computed here WITHOUT shapely.
"""
import json
import math
import os
import subprocess
import sys

import numpy as np

os.makedirs("/tmp/gci-test", exist_ok=True)
lon = np.array([0.5, 1.5, 2.5, 3.5])
lat = np.array([3.5, 2.5, 1.5, 0.5])
v = np.arange(16, dtype="float64").reshape(4, 4) + 1.0
v[1, 1] = np.nan
meta = dict(variable="synthetic", fill_value=float("nan"), scale_factor=1.0, add_offset=0.0,
            dates_read=["T0"], cell_size_lon=1.0, cell_size_lat=1.0)
np.savez_compressed("/tmp/gci-test/syn.npz", data=v[None], lat=lat, lon=lon, days=np.array([0]),
                    meta=json.dumps(meta))
poly = {"type": "FeatureCollection", "features": [{"type": "Feature", "properties": {}, "geometry": {
    "type": "Polygon", "coordinates": [[[0.6, 0.6], [2.6, 0.6], [2.6, 2.6], [0.6, 2.6], [0.6, 0.6]]]}}]}
json.dump(poly, open("/tmp/gci-test/sq.geojson", "w"))
out = subprocess.run([sys.executable, "-I", "/tmp/gci-scripts/gci_zonal.py", "/tmp/gci-test/syn.npz",
                      "geojson:/tmp/gci-test/sq.geojson", "/tmp/gci-test/syn_out.json"],
                     capture_output=True, text=True)
print(out.stdout or out.stderr)
res = json.load(open("/tmp/gci-test/syn_out.json"))
r = res["dates"]["T0"]

fx = np.array([0.4, 1.0, 0.6, 0.0])           # lon overlap fraction per column
fy = np.array([0.0, 0.6, 1.0, 0.4])           # lat overlap fraction per row
R = 6371.0088
area = np.array([R * R * math.radians(1) * abs(math.sin(math.radians(l + 0.5)) - math.sin(math.radians(l - 0.5)))
                 for l in lat])
frac = np.outer(fy, fx)
ok = ~np.isnan(v)
vv = np.nan_to_num(v)
cin = np.outer([0, 1, 1, 0], [0, 1, 1, 0]).astype(bool)
exp = dict(
    M1=v[cin & ok].mean(),
    M2=v[(frac > 0) & ok].mean(),
    M3=(frac * area[:, None] * ok * vv).sum() / (frac * area[:, None] * ok).sum(),
    M4=(cin * area[:, None] * ok * vv).sum() / (cin * area[:, None] * ok).sum(),
    cover=(frac * area[:, None] * ok).sum() / (frac * area[:, None]).sum())
got = dict(M1=r["M1_centre_unweighted"]["mean"], M2=r["M2_all_touched_unweighted"]["mean"],
           M3=r["M3_exact_area_weighted"]["mean"], M4=r["M4_centre_area_weighted"]["mean"],
           cover=r["M3_exact_area_weighted"]["covered_valid_fraction"])
allok = True
for k in exp:
    good = abs(exp[k] - got[k]) < 1e-9
    allok &= good
    print(f"{k:5s} expected={exp[k]:.10f} code={got[k]:.10f}  {'OK' if good else 'MISMATCH'}")
counts = (res["n_cells_centre_in"], res["n_cells_touched"], res["n_cells_fully_inside"], res["n_cells_partial"])
good = counts == (4, 9, 1, 8)
allok &= good
print("cells centre-in/touched/inside/partial:", counts, "expected (4, 9, 1, 8)", "OK" if good else "MISMATCH")
print("ALL SYNTHETIC CHECKS PASS" if allok else "SYNTHETIC CHECK FAILED")
sys.exit(0 if allok else 1)
```
