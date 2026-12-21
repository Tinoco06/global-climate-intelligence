# 06 — Data Sources Catalog

**Status:** Draft for owner review — research catalog, not an approved integration list  
**Project:** Global Climate Intelligence (GCI)  
**Last updated:** 2026-12-16 (all "current status" statements are as of this date); status note added 2026-12-17

> **Status note of 2026-12-17.** The first MVP uses **only the two GDO products SPI-3 CHIRPS and SPI-3 ERA5** (`decisions/ADR-0002`). All other products catalogued here are **not used by the first MVP** and remain research records. The GDO **soil-moisture anomaly (`smang`) is excluded from the public product** until its licence conflict is resolved (`decisions/ADR-0008`); its entries in this catalog are an **internal record** and are marked below. Natural Earth was chosen as the boundary for Honduras (`decisions/ADR-0007`, §10). Public-domain elevation was approved for map relief only (`decisions/ADR-0020`, §10.2). Nothing else in this catalog has been approved.

This document catalogs the candidate data products named by the project owner. It follows the checklist in `01_PROJECT_CONTEXT.md` §10. **No product listed here is approved for integration.** Selection is an owner decision (DEC-02, DEC-03; `04_MVP_SCOPE.md` §10).

## 1. Method, evidence labels, and limits of this research

**Evidence labels.** Every non-trivial statement carries one of these labels. They are never mixed.

| Label | Meaning |
|---|---|
| **[V]** | Verified: read on an official provider page on 2026-12-16 by a research agent; the source is named. |
| **[V+]** | As [V], and additionally re-read directly by the document author on 2026-12-16. |
| **[T]** / **[M]** | Used only for GDO, from `09_DATA_ACCESS_VALIDATION.md`: [T] tested in an executed validation; [M] read from the provider's own machine-readable data (file attributes, configuration JSON, listings, HTTP headers). |
| **[U]** | Unverified: not found on an official page, from memory, from a search snippet or secondary source, or the page could not be read. Must not be treated as fact. |
| **[R]** | Recommendation or analysis by the document author. Not a fact. |

**Limits of the evidence — read before relying on this catalog**
1. The page-reading tool used by the research returns a **machine-generated summary** of each page, not the raw text. Quoted wording is therefore strong evidence but not byte-checked. **All licence and attribution wording must be re-copied from the raw official pages before it is published in the application.**
2. Several official pages could not be read: NASA Earthdata and LP DAAC landing pages (HTTP 403), the JRC Data Catalogue (rejected requests), the SMAP user-guide PDFs and the MOD13 user guide (unreadable PDFs), the Copernicus "additional licence to use non-European contributions" (unreadable PDF), and the Nature paper for CHIRPS3 (login redirect). The dynamic GDO download page was later resolved through its public configuration (see `09_DATA_ACCESS_VALIDATION.md`). Items depending on unread pages are [U].
3. **Except for Copernicus GDO, no API, download, or account was tested.** For the other six products, statements about access describe what documentation says, and the only live check was an HTTP reachability check of three IRI/CCSR web addresses (all returned HTTP 200 on 2026-12-16), which shows the sites respond but not that their data services work. **GDO is the exception:** `09_DATA_ACCESS_VALIDATION.md` records an executed test in which small windows of three GDO files were read without an account and processed for Honduras. Statements in this document tagged [T] come from that test.
4. Google Earth Engine (GEE) catalog pages were used as secondary-looking evidence for some details. **The GEE terms of service were not researched.** GEE is not an approved access path (DEC-22).
5. Graphify was not available during this research (`AGENTS.md` §1).

## 2. Summary

| Product | Data class (see §14 for caveats) | Coverage | Spatial res. | Temporal res. | Record | Licence (as read) | Main risk |
|---|---|---|---|---|---|---|---|
| CHIRPS v3.0 | Observation-based gridded estimate (satellite–gauge blend) | 60°N–60°S, land | 0.05° | daily to annual; pentad/monthly base | 1981– | CC BY 4.0 [V+] | No coverage poleward of 60° |
| ERA5-Land | Reanalysis (provider terminology; see §14) | Global land | 0.1° (~9 km) | hourly; monthly | 1950– | "CC-BY" + Copernicus licence; conflicting texts | Model estimate; monthly latency unclear |
| GDO | Historical indicators (derived) | Varies by layer: −60°…90° (soil moisture), ±60° (SPI-CHIRPS), global (SPI-ERA5) [T] | 0.05°–1° by layer | 10-day / monthly | from 1981–2012 by layer | CC BY 4.0 per product, with a conflicting embedded statement; custom CEMS terms [M,V+] | Undocumented file routes; files rewritten in place; licence statements conflict (see `09_DATA_ACCESS_VALIDATION.md`); **the soil-moisture layer is excluded from the public product (ADR-0008)** |
| IRI seasonal | Seasonal forecast | Global with dry mask | 1° | 3-month means | NMME-based since 2017 | Images CC BY-ND 4.0; **no data licence** [V+] | **Service being sunset/migrated** [V+] |
| C3S seasonal | Seasonal forecast | Global | 1° | monthly (and daily) | hindcast 1993–2016 + real-time | CC-BY + additional non-European licence (unread) | Licence text unread; QA flags unexplained |
| MODIS NDVI (MOD13/MYD13) | Observation (satellite-derived) | Global | 250 m–0.05° | 16-day / monthly | Terra 2000–2026-12-01; Aqua 2002– | "No restrictions" per GEE; DOI citation | **Terra ended 2026-12-01** [V+] |
| NASA SMAP | L3: Observation. L4: model-assimilation (see §14) | Global land, masked | 36 km / 9 km | daily / 3-hourly | 2015– | NASA/NSIDC: citation required | Funding continuity unconfirmed; units unverified |

## 3. CHIRPS v3.0

| # | Item | Findings |
|---|---|---|
| 1 | Provider and name | UC Santa Barbara Climate Hazards Center, with FEWS NET and USGS EROS [V]. "Climate Hazards Center Infrared Precipitation with Stations version 3 (CHIRPS3) Data Repository", **v3.0**, DOI 10.15780/G2JQ0P (2025) [V+]. Paper: Funk et al. (2026), Scientific Data 13, 718, doi:10.1038/s41597-026-07096-4 — DOI listed by CHC; **paper not read** [U]. Status: "CHIRPS v3.0 replaces the widely used CHIRPS v2.0"; v2.0 production "will continue through 2026" [V+]. |
| 2 | Variables and units | Precipitation only [V]. Units mm/day (daily) and mm/pentad (pentad), seen in GEE metadata [V]. The CHC README and daily readme do not state units or the fill value [U]. |
| 3 | Coverage | "It spans 60°N to 60°S and covers all longitudes" [V+]. Land only; no ocean, Greenland, Antarctica, or high-latitude regions [V]. Global, Africa, and Latin America variants exist [V]. |
| 4 | Spatial resolution | 0.05° [V]. No 0.25° variant was found [V]. The inputs (ERA5 about 0.25°, IMERG V07 0.1°) are resampled to 0.05°, so grid spacing is not the information scale [V]. |
| 5 | Temporal resolution | Daily, pentad, dekad, monthly, 2- to 6-monthly, annual [V+]. Pentad and monthly are the base products; others are derived [V]. Daily has two disaggregation flavours: **rnl** (ERA5, from 1981) and **sat** (IMERG Late V07, from 1998) [V]. |
| 6 | Historical availability | From 1981 [V]. **Preliminary** versions are released 2 days after each pentad ends; **Final** monthly, typically the third week of the following month [V]. On 2026-12-16 the monthly global GeoTIFF directory listed `chirps-v3.0.2026.11.tif`, modified 2026-12-16; whether it is preliminary or final is not stated [U]. |
| 7 | Forecast horizon | Not a forecast. (CHC separately offers "CHIRPS-GEFS" short-range forecasts [V]; **not investigated**.) |
| 8 | Access and formats | Open HTTPS directory `https://data.chc.ucsb.edu/products/CHIRPS/v3.0/` [V]. GeoTIFF, COG, BIL, and NetCDF depending on folder [V]; the monthly global NetCDF is a single 8.3 GiB file [V]. GEE collections `UCSB-CHC/CHIRPS/V3/DAILY_SAT` and `.../PENTAD` [V]; GEE lags the CHC server by about six weeks [V]. No login was seen [V]. Rate limits are not documented in what was read [U]. |
| 9 | Licence and attribution | "CHIRPS3 is in the public domain, as registered with Creative Commons, and is licensed under a Creative Commons Attribution 4.0 International License." [V+] GEE pages say only "public domain" [V]. Citation: "Climate Hazards Center Infrared Precipitation with Stations version 3 (CHIRPS3) Data Repository", doi:10.15780/G2JQ0P (2025), with an access date; also cite Funk et al. 2026 [V+]. **Contradiction:** CC BY 4.0 vs public domain. [R] Follow the stricter CC BY 4.0. |
| 10 | Limitations and suitability | A blend of satellite infrared estimates and station data [V]. v3.0 uses more than 90 station sources, applies a gauge-undercatch correction (so it is wetter than v2.0), and fills gaps with 0.25° ERA5 [V]. Daily values are disaggregated pentad totals; the daily readme recommends pentad or monthly totals and warns that daily extremes and wet-day counts differ by flavour [V]. **Suitability [R]:** well suited to precipitation anomalies at monthly/pentad scale between 60°N and 60°S. Countries above 60° (for example Canada, Russia, Norway, Sweden, Finland, Iceland) have partial or no coverage, so a coverage fraction is required (REQ-AGG-002). Compute baselines from the same version and tier because preliminary values are revised. |

## 4. ERA5-Land

Two CDS products are relevant. They are listed separately.

| # | Item | Findings |
|---|---|---|
| 1 | Provider and names | ECMWF for the Copernicus Climate Change Service (C3S) [V]. (a) **"ERA5-Land hourly data from 1950 to present"**, DOI 10.24381/cds.e2161bac, CDS id `reanalysis-era5-land`. (b) **"ERA5-Land monthly averaged data from 1950 to present"**, DOI 10.24381/cds.68d2bb30, id `reanalysis-era5-land-monthly-means`; a post-processed subset with two sub-products: monthly means of daily means, and monthly means by hour of day [V]. Reference paper: Muñoz-Sabater et al. 2021, ESSD 13, 4349–4383, doi:10.5194/essd-13-4349-2021 [V]. |
| 2 | Variables and units | Includes 2 m temperature (K), total precipitation (m of water), volumetric soil water layers 1–4 (m³ m⁻³; 0–7, 7–28, 28–100, 100–289 cm), evaporation components, runoff, snow, radiation, leaf area index, 10 m wind, and others [V]. **Accumulations** (precipitation, evaporation, fluxes) accumulate from the start of each day, reset at 00 UTC, and the 00 UTC value covers the previous 24 h; daily totals require differencing or using the next day's 00 UTC value [V]. Monthly means of flow variables are means of daily accumulations, not monthly totals [V]. The variable list for the hourly product was not rendered on the page; it is assumed equal to the monthly list [U]. |
| 3 | Coverage | Global, but **land only** (oceans masked) [V]. |
| 4 | Spatial resolution | Native about 9 km; distributed on a regular 0.1° × 0.1° grid [V]. |
| 5 | Temporal resolution | Hourly (a); monthly (b) [V]. |
| 6 | Historical availability and latency | Both start in January 1950 [V]. CDS pages: hourly "Daily" updates; monthly "with a delay of 2-3 months" [V]. A separate ECMWF documentation page says daily data lag about 5 days and monthly means follow about 5 days after month-end, and that preliminary data are later overwritten by consolidated data about two months later [V]. **These statements conflict; the real monthly latency is [U].** [R] Plan for 2–3 months for the monthly product until measured. |
| 7 | Forecast horizon | Not a forecast [V]. |
| 8 | Access and formats | Climate Data Store (CDS) with an account; the API token goes in `$HOME/.cdsapirc`; Python package `cdsapi>=0.7.7`; "One must agree to the Terms of Use of a dataset before downloading any data out of it" [V]. GRIB is documented; NetCDF output is [U]. Request limits (documented page): hourly ERA5-Land requests capped at 12,000 fields and monthly at 100,000; larger requests are queued; limits "are changed from time to time" [V]. An "Analysis ready data" tab exists and was not read [U]. GEE collections `ECMWF/ERA5_LAND/HOURLY` and `.../MONTHLY_AGGR` exist [V]. |
| 9 | Licence and attribution | **Conflicting official texts.** CDS dataset pages: "CC-BY licence" with no version [V]. The separate "Licence to use Copernicus Products" page (page title "rev. 12", footer "Version 1.2 (November 2019)") also applies [V]. Attribution under Copernicus licence clause 5.1: "Generated using Copernicus Climate Change Service information [Year]"; if modified, "Contains modified Copernicus Climate Change Service information [Year]"; publications must state that neither the European Commission nor ECMWF is responsible for any use [V]. Citation by DOI [V]. Whether the badge means CC BY 4.0 is [U]. **[R]** Apply both: CC-BY attribution, the Copernicus notice, the disclaimer, and the DOI citation; treat derived indicators (anomalies, country averages) as "modified". |
| 10 | Limitations and suitability | Model output driven by ERA5 forcing, not an observation; uncertainty "generally grows further back in time" [V]. **Known issues:** evaporation components swapped; monthly accumulations for Sep 2022–Feb 2024 were wrong in the monthly product and the faulty data are no longer downloadable; unrealistic Antarctic snow; sub-optimal forcing for 1950–1978; no uncertainty fields [V]. **Suitability [R]:** a single source of global land temperature, precipitation, and soil-moisture series, including high latitudes where CHIRPS has no data. Precipitation is a model estimate with known biases against stations, especially in complex terrain. Country aggregation needs the land mask and area weighting; small islands can contain few or no cells. |

## 5. Copernicus Global Drought Observatory (GDO)

GDO is the JRC's global counterpart to the European Drought Observatory, part of the Copernicus Emergency Management Service (CEMS) [V]. The **Combined Drought Indicator (CDI) is tagged "EDO"** (Europe) in the WMS layer table, not global [V]. No global CDI was found [U].

**Layers read from the WMS GetCapabilities on 2026-12-16** (`https://drought.emergency.copernicus.eu/api/wms?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.1.1`) [V]:

| Layer | Indicator | Cadence and extent in WMS | Resolution / notes |
|---|---|---|---|
| smang (**excluded from the public product, ADR-0008**) | Soil Moisture Index Anomaly | 10-day, 1995-01-01 to 2026-12-01 | **Corrected by `09`:** 0.05° (3 arc-min), lat −60°…90°, from LISFLOOD daily soil moisture for GloFAS 4; baseline 1995–2023 (file) or 1995–2024 (configuration) [T,M]. The earlier "0.1°, global" came from a 2019 factsheet and is obsolete. |
| fpanv | fAPAR Anomaly (VIIRS) | 10-day, 2012-01-21 to 2026-12-01 | Resolution not found [U] |
| spaST / spaLT | SPI, ERA5 (short / long term) | 10-day / monthly, from 1991 | The WMS abstract of spaST describes a soil-moisture product, a **metadata inconsistency**. **Updated by `09`:** the SPI-3 file itself documents ERA5 precipitation reanalysis input, 0.25°, global, baseline 1991–2020 (configuration only) [T,M]; accumulation periods 01, 03, 06, 09, 12, 24, 48 are listed in the configuration [M]. |
| spcST / spcLT | SPI, CHIRPS (short / long term) | 10-day / monthly, from 1991 | **Updated by `09`:** CHIRPS v3 input, 0.05°, lat ±60°, baseline 1991–2020 (stated in the product configuration, not in the files) [T,M]. The SPI-3 file on the server ends 2026-10-21, although the WMS extent says 2026-12-01 [T]. |
| spgTS | SPI, GPCC | monthly, 1981-01 to 2026-11 | "reference period 1981-2010, 1° resolution" [V] |
| rdria | Risk of Drought Impact for Agriculture (RDrI-Agri) | 10-day, from 2010 | 1°, global [V] |
| twsan | GRACE TWS Anomaly | no time extent | monthly 1°, baseline 2002–2017 [V] |
| msfTS | Forecasts of Unusually Wet and Dry conditions | single date, 2026-12-01 | Abstract says "over Europe"; global coverage not confirmed [V] |
| (none) | SPEI, heat/cold wave index, wetland drought index | n/a | SPEI appears on the homepage but is **not** a WMS layer [V] |

| # | Item | Findings |
|---|---|---|
| 1 | Provider and name | JRC / Copernicus Emergency Management Service, "Global Drought Observatory" [V]. DOIs for individual indicators not obtained (JRC Data Catalogue rejected requests) [U]. |
| 2–6 | Variables, coverage, resolution, cadence, history | See the table above. **Superseded by `09`:** the 2019 soil-moisture factsheet (10-day, 0.1°, global, an ensemble of LISFLOOD, MODIS land-surface temperature, and ESA CCI microwave data, baseline 2001–2017) does **not** describe the current product, whose own metadata states 3 arc-min, daily LISFLOOD modelled soil moisture in the top two layers produced for GloFAS 4, and a 1995–2023/2024 baseline [M]. The factsheet's stated weaknesses should not be assumed to apply to the current product [R]. RDrI-Agri (factsheet dated 2021 [V]): 10-day, 1°, global; RISK = HAZARD × EXPOSURE × VULNERABILITY normalised 0–1; hazard from SPI, soil-moisture anomaly and fAPAR anomaly; arid and cold regions masked. Factsheets may predate current methods: WMS shows `smang` from 1995 while the factsheet baseline is 2001–2017 [U]. The fAPAR-VIIRS and SPI factsheets were unreadable. |
| 7 | Forecast horizon | Only `msfTS` is forecast-based; its horizon is not stated in what was read [U]. Other layers are not forecasts. |
| 8 | Access and formats | Official routes: map viewer, download page, report, and a WMS [V]. The WMS is a map-image service, not a data-value API; it states "no fees" and "no constraints"; supported CRS include EPSG:4326 and 3857 [V]. **Updated by `09` (tested 2026-12-16):** the dynamic download page is configured by public JSON, and the files themselves are in a public, unauthenticated HTTPS tree as yearly NetCDF-4 files and ZIPs of GeoTIFFs, with HTTP Range support; three products were read successfully [T]. These routes are **not documented as an API** [M]. WMS `GetFeatureInfo`/`GetMetadata` are rejected, and a WCS 2.0.0 service exists but returned 8-bit categorical TIFFs, not continuous values [T]. A search snippet says users who downloaded certain datasets before February 2024 should fetch recomputed versions [U]. |
| 9 | Licence and attribution | Terms page (https://drought.emergency.copernicus.eu/terms&conditions/) [V+]: users "are granted free access to the data" for "reproduction; distribution; communication to the public; adaptation, modification and combination with other data and information". Attribution: "Generated using Copernicus Emergency Management Service information [Year]"; modified: "Contains modified Copernicus Emergency Management Service information [Year]". Data are "for information purposes only", "does not constitute in any way an early warning", "as is". "Some data ... are restricted according to article 53"; access "only to specific users and upon registration". No standard licence (such as CC-BY) is named on that page; the terms rest on Regulation (EU) 2021/696. **Updated by `09`:** the product folders, the files' `DATASET_COPYRIGHT` attribute, and the product configuration state CC BY 4.0 with the credit "(c) European Union, Joint Research Centre" and an obligation to indicate changes [M]; but an embedded `citation_statement` in the soil-moisture file states a non-commercial condition [M]. Which statement governs is unresolved (DEC-16). Whether upstream-data terms (ERA5, CHIRPS, GPCC, VIIRS, GRACE) apply to each indicator was not checked [U]. |
| 10 | Limitations and suitability | The indicators are derived from model and satellite inputs. RDrI-Agri is a modelled composite risk, **not observed drought** [V]. At 1° (about 110 km) country summaries are coarse for small countries. **[R]** Attractive because they are pre-computed and drought-specific; coverage is not uniformly global (see §2). **Updated by `09`:** file access and formats are now verified for three products. Remaining conditions before any decision: the licence conflict, the stability of undocumented routes, the baseline ambiguity, and the disagreement between the SPI-3 variants for the same country (`09` §12). |

## 6. IRI seasonal forecasts

**Continuity status — the most important finding for this product.**
- IRI Data Library (IRIDL) sunset notice, 2025-11-11: it "will no longer be staffed sufficiently to continue operating in its current form" by April 2026 [V+]. Update of 2026-05-21: "The full shutdown will most likely happen by the end of October 2026, possibly earlier" [V+]. Latest dated notice on the page: 2026-08-25, reporting that beta testing of the replacement "is still ongoing" and that changes "might still follow until we end the beta test" [V+].
- The replacement is **forecast.ccsr.columbia.edu** at Columbia Climate School's Center for Climate Systems Research (CCSR) [V+]. The IRI seasonal-forecast page says forecasts "are being moved" there and that the IRI page "will be retired" [V]. The IRI home pages, the old Data Library, and forecast.ccsr all returned HTTP 200 on 2026-12-16 (reachability only). Whether the IRIDL data services still work, and whether forecast.ccsr has left beta, is **[U]**.

| # | Item | Findings |
|---|---|---|
| 1 | Provider and name | IRI / CCSR, Columbia University. "IRI Seasonal Climate Forecast": probabilistic precipitation and temperature forecast based on recalibrated NMME output since April 2017 [V]. No DOI found [U]. Recommended citation: Kirtman et al. (2014), BAMS 95, 585–601, doi:10.1175/BAMS-D-12-00050.1 [V]. |
| 2 | Variables and units | Precipitation and 2 m temperature as **tercile probabilities** (below, near, above normal), plus a "flexible forecast" for exceeding a chosen percentile [V]. File formats and units of the probability products are not documented on the pages read [U]. The beta service reports NMME model fields in mm/day and °C [V]; those are not the probability product. |
| 3 | Coverage | Global with a dry mask: forecasts are produced only where at least 10% of training years had more than 1 mm precipitation over a 3-month season (rule since June 2024) [V]. |
| 4 | Spatial resolution | Model output interpolated to a 1° grid; precipitation maps smoothed with a 9×9-point Gaussian filter [V]. |
| 5 | Temporal resolution | 3-month seasonal means [V]. |
| 6 | Historical availability | Training and climatology base period 1991–2020 [V]. System in use since April 2017; real-time verification since 1998 [V]. Whether forecast.ccsr archives past forecasts is unclear: its "about" page says past forecasts are archived [V], but data access to the archive is [U]. |
| 7 | Forecast horizon and schedule | Issued around the 15th of each month [V]. The CCSR page says seasonal maps cover the next six months [V]. The IRI methodology page does not state lead times or target seasons [U]. The latest seasonal post on forecast.ccsr was dated 2026-12-15 [V]. |
| 8 | Access and formats | Old route: Data Library maprooms and OPeNDAP, being shut down; Maprooms "will no longer be maintained" [V]. New route: forecast.ccsr pages and PNG images. A May 2026 notice says OPeNDAP download "should be fully functional" on forecast.ccsr [V+], but the home and terms pages mention no OPeNDAP, NetCDF, or API [V]. **Data access is therefore unclear.** IRI published a list of alternative data sources on 2026-01-30 (links on the sunset page; not opened) [V]. |
| 9 | Licence and attribution | forecast.ccsr images: "licensed under the Creative Commons Attribution-NoDerivatives 4.0 International License (CC BY-ND 4.0)" [V+]. Credit line: "© CCSR/IRI, Columbia University. Source: https://forecast.ccsr.columbia.edu. Licensed under CC BY-ND 4.0." [V+] Images must be shared "as published: do not edit, re-color or relabel" [V+]. **"Any data used to create the images is not covered and is not currently distributed."** [V+] Cite Kirtman et al. (2014) for seasonal maps [V]. **Contradiction:** the old IRI licensing page, undated, was read in one fetch as "Current seasonal and subseasonal forecasts can be downloaded without a license", while a search snippet described different terms (current data needs a licence; older data free) [U]. A listing of commercial prices came from a snippet only [U]. |
| 10 | Limitations and suitability | IRI calls it "a research product" and directs users to NOAA CPC or national meteorological services for official forecasts [V]. Method: four NMME models recalibrated with extended logistic regression and averaged with equal weight [V]; **contradiction:** the forecast.ccsr "about" page describes "a re-calibrated super-ensemble of North American NMME and European C3S models" [V]. Skill documentation: cross-validated RPSS and reliability diagrams [V]. **Suitability [R]:** tercile probabilities suit a map of shifted odds, not a "wetter/drier year" statement. Given the service transition, the lack of a data licence, and the CC BY-ND image terms (which prevent GCI from re-styling or relabelling images), **IRI should not be a hard MVP dependency**. |

## 7. Copernicus C3S seasonal forecasts

Datasets on the Climate Data Store, all provided by ECMWF for C3S [V]:

| Dataset (CDS title) | DOI | Notes |
|---|---|---|
| Seasonal forecast daily and subdaily data on single levels | 10.24381/cds.181d637e | 6-hourly or daily, 1°, GRIB |
| Seasonal forecast monthly statistics on single levels | 10.24381/cds.68dd14c3 | Monthly, 1°; 38 variables including `2m_temperature`, `total_precipitation`, `sea_surface_temperature`; product types include ensemble mean and hindcast climate mean |
| Seasonal forecast anomalies on single levels | 10.24381/cds.7e37c951 | Post-processed monthly anomalies, bias-adjusted by subtracting each system's hindcast mean for the same start and lead time; the stated anomaly reference period was not found [U] |

Pressure-level variants exist and were not opened [V]. CDS pages show hindcasts 1993–2016 and forecasts from 2017 to present; actual hindcast periods differ by system [V].

| # | Item | Findings |
|---|---|---|
| 1 | Provider | ECMWF on behalf of C3S [V]. |
| 2 | Variables and units | Full lists are on the "Detailed list of parameters" page, which was not opened; **units are [U]**. |
| 3 | Coverage | Global [V]. |
| 4 | Spatial resolution | 1° × 1° regular grid on CDS; native model resolutions range from about 0.5° to about 2.8° [V]. |
| 5 | Temporal resolution | Monthly statistics and anomalies; daily and subdaily in the original dataset [V]. |
| 6 | Historical availability | Common hindcast period 1993–2016 [V]. Per-system hindcast periods: ECMWF SEAS5 1981–2016; Météo-France System9 1993–2024; UK Met Office GloSea6 1993–2016; DWD GCFS2.2 1993–2023; NCEP CFSv2 1993–2016; JMA CPS4 1993–2020; BoM ACCESS-S2 1993–2018 [V]. CMCC SPS4 and ECCC periods **differ between two ECMWF pages** (CMCC 1993–2022 vs 1993–2024; ECCC 1993–2024 vs 1980–2023) [V]. Hindcasts have fewer members than real-time forecasts (SEAS5: 51 vs 25 as stated) [V]. |
| 7 | Forecast horizon and schedule | `leadtime_month` 1–6 in the monthly download form; the forecast range is "at least 6 calendar months" and varies by centre (for example ECMWF 215 days, Météo-France 7 calendar months, DWD 6 calendar months, CMCC 184 days) [V]. ECMWF data are released on the 6th at 12 UTC; other centres and C3S graphical products on the 10th at 12 UTC [V]. The multi-system page is stamped both "status 2026-04-10" and "last updated 2026-11-05", so its table may be out of date [V]. |
| 8 | Access and formats | CDS web form or `cdsapi` (≥ 0.7.7); register, put the token in `~/.cdsapirc`, accept each dataset's terms [V]. GRIB by default; NetCDF4 is labelled "experimental" in the monthly form [V]. **Current queue and request limits could not be confirmed** (live limits page returned 404; an archived 2021 page cites 15 simultaneous requests and volume caps) [U]. Some new-system start dates are available only through the API [V]. |
| 9 | Licence and attribution | "CC-BY licence" plus an "Additional licence to use non European contributions"; both must be accepted; metadata licence field is "other" [V]. **The text of the additional licence could not be read** [U]. Attribution guidance is from an archived 2020 page [U]: credit the Copernicus service, cite each dataset version, "Generated using"/"Contains modified" Copernicus Climate Change Service information [Year]. **Redistribution or commercial-use terms are therefore unverified.** |
| 10 | Limitations and suitability | Probabilities must be computed from ensemble member counts and each system's own hindcast climatology because of model bias [V]. The multi-system probability is an unweighted mean across systems [V]. Provider graphical products offer tercile probabilities and related exceedance products; skill is given by Spearman correlation with ERA5, ROC area, and RPS [V]. **Known data issues:** DWD GCFS2.2 snow-depth processing errors (2026-11-10 announcement); BoM ACCESS-S2 sea-surface-height fix with hindcasts being republished (2026-12-10); JMA CPS4 added in April 2026 [V]. The CDS quality tab marks the monthly-statistics dataset "QA Not Passed" for Data Records consistency and uncertainty, Metadata interoperability, and Documentation quality control; **what this implies is unknown** [V]. **Suitability [R]:** a defensible, provider-documented, reusable source for a seasonal forecast layer, using monthly statistics or anomalies with lead months 1–6, presented as a 3-month or monthly area-averaged probability shift with the contributing systems listed. It must never be presented as a calendar-year forecast. |
| — | Ready-made C3S charts | C3S publishes graphical seasonal forecast charts (deterministic and probabilistic maps for 1- and 3-month means) [V]. Terms of use or attribution for reuse or embedding were not found, and no public API for chart data was found [U]. |

Contributing systems at April 2026 (CDS `system` keyword): ECMWF SEAS5 v5.1 (51); Météo-France System9 (9); UK Met Office GloSea6-GC5.1 (610); DWD GCFS2.2 (22); CMCC SPS4 (4); NCEP CFSv2 (2); JMA CPS4 (4); ECCC CanESM5.1p1bc (4) and GEM5.2-NEMO (5); BoM ACCESS-S2 (2) [V]. The system-keyword numbers repeat across centres and must be used with the right centre. The ECMWF system note says users should use `system=51` hindcasts with new real-time forecasts and not `system=5` [V].

## 8. MODIS NDVI (MOD13 / MYD13) and VIIRS continuity

**Mission status — critical.**
- "On Tuesday, December 1, 2026, Terra MODIS ended science data collection as part of the planned decommissioning activities." [V+] (page submitted 2026-12-08, updated 2026-12-14). "The Aqua MODIS instrument is in good health and will continue to collect science data until the end of the Aqua mission." No Aqua end date was found [V+].
- NASA CMR notices on Terra collections say acquisitions ceased on 2026-12-01 and direct users to the VIIRS equivalents VJ213 (primary) and VJ113 (secondary) [V]. The same notices on Suomi NPP VNP13 products say data delivery "ceased on November 2, 2026" [V].
- An older MODIS Land page says Terra ends in December 2025 and Aqua in August 2026; this contradicts NASA MCST and CMR and is out of date [V]. Aqua's real end date is [U].
- Both satellites drift from their original orbits (Terra since 2020, Aqua since 2021), which affects strict 16-day repeat of observations [V].

| # | Item | Findings |
|---|---|---|
| 1 | Provider and products | NASA LP DAAC at USGS EROS. Collection 6.1 (version 061), DOIs of the form `10.5067/MODIS/<short name>.061` [V]: MOD13Q1 (Terra, 16-day, 250 m), MOD13A1 (500 m), MOD13A2 (1 km), MOD13A3 (monthly, 1 km), **MOD13C1** (16-day, 0.05° climate-modeling grid), **MOD13C2** (monthly, 0.05°), and the Aqua equivalents MYD13A1, A2, C1, C2, Q1. No released MODIS Collection 7 vegetation product was found; Collection 7 reprocessing was announced as planned for summer 2025 [U]. |
| 2 | Variables and units | NDVI and EVI; stored as integers with scale 0.0001 (valid range −2000 to 10000), physical range −0.2 to 1.0, unitless [V]. SummaryQA classes (0 good, 1 marginal, 2 snow/ice, 3 cloudy) are documented for the 0.05° product [V]. |
| 3 | Coverage | Global [V]. |
| 4 | Spatial resolution | 250 m, 500 m, 1 km (sinusoidal tiles) and 0.05° (3,600 × 7,200 cells) for the CMG products [V]. |
| 5 | Temporal resolution | 16-day and monthly [V]. |
| 6 | Historical availability | Terra from 2000-02 (monthly 2000-02-01); Aqua from 2002-07 [V]. Official latency was not found; GEE ingestion ends about 2026-11-17 (Terra) [V]. |
| 7 | Forecast horizon | Not a forecast. |
| 8 | Access and formats | NASA Earthdata Login is required for NASA direct downloads (as described by the `earthaccess` documentation) [V]; catalog queries via CMR; cloud-hosted paths `s3://lp-prod-protected/...` and `s3://lp-prod-public/...` [V]. CMR lists no OPeNDAP, ESI, or Harmony subsetting for MOD13C1 [V]. Also hosted in GEE for the Terra collections [V]. AppEEARS, native HDF-EOS format, fill values, and rate limits are [U]. |
| 9 | Licence and attribution | GEE page for MOD13Q1: "MODIS data and products acquired through the LP DAAC have no restrictions on subsequent use, sale, or redistribution." [V] Citation of the dataset DOI is asked for VIIRS products; the official EOSDIS data-use page was not readable [U]. **[R]** Cite the product DOI. |
| 10 | Limitations and suitability | NDVI is satellite-observed reflectance, an observation, not reanalysis [V]. NASA Earth Observatory: "vegetation growth is limited by water so the relative density of vegetation is a good indicator of agricultural drought", while low NDVI can also arise from other causes such as cold or cloud [V]. **[R]** Present NDVI as a vegetation-condition indicator, not a drought measurement. Cloud and snow contamination are problems in the tropics and at high latitudes; monthly means can be biased by cloud gaps [R]. **Continuity [R]:** Terra's record is closed (2000 to 2026-12-01); Aqua is open-ended with an unknown end date; Suomi NPP VIIRS ended 2026-11-02; NOAA-20 (VJ113C1, from 2018-01-01) and NOAA-21 (VJ213C1, from 2023-02-10) are the forward record [V]. A MODIS-to-VIIRS transition needs cross-sensor consistency checks that were not studied [U]. The GEE VNP13A1 entry is titled "16-Day" yet lists 8-day cadence [V], an internal inconsistency. |

## 9. NASA SMAP (Soil Moisture Active Passive)

**Mission status.** NASA GSFC lists the mission as "Operational" and in "extended operation phase"; the radiometer "has been operating flawlessly" [V]. NASA lists it as an "Active Mission" [V]. The radar failed in July 2015, so all measurements since then are from the radiometer [V]. NSIDC reported 2026 processing activity (reprocessing, a new minor version of Level-4 from 1 August 2026) [V], and GEE shows data to 2026-12-13/14 [V]. SMAP was among missions in the 2026 NASA Earth Science Senior Review; the outcome was not found, and the evidence of participation is a search snippet [U]. **Extension funding beyond FY2026 is unconfirmed [U].** NSIDC states that its SMAP pages "will be retired in mid-December 2026" with redirection to NASA Earthdata pages, so URLs may change [V]. A related Sentinel-1 product (SPL2SMAP_S) had its forward processing paused on 2026-07-01; this does not affect the three products below [V].

| # | Item | SPL3SMP v9 | SPL3SMP_E v6 | SPL4SMGP v8 |
|---|---|---|---|---|
| 1 | Provider and name | NSIDC DAAC. "SMAP L3 Radiometer Global Daily 36 km EASE-Grid Soil Moisture", DOI 10.5067/4XXOGX0OOW1S [V] | NSIDC DAAC. "SMAP Enhanced L3 Radiometer Global and Polar Grid Daily 9 km EASE-Grid Soil Moisture", DOI 10.5067/M20OXIZHY3RJ [V] | NSIDC DAAC. "SMAP L4 Global 3-hourly 9 km EASE-Grid Surface and Root Zone Soil Moisture Geophysical Data", DOI 10.5067/T5RUATAQREF8 [V] |
| 2 | Variables and units | Surface soil moisture, brightness temperature; **units not stated on the pages read** (cm³/cm³ from memory) [U] | As SPL3SMP; GEE gives volume fraction, AM and PM bands [V] | Surface (0–5 cm) and root-zone (0–100 cm) soil moisture as volume fraction, plus wetness and percentile bands [V]. GEE lists some doubtful units (for example surface pressure in K); verify against the NSIDC specification [V] |
| 3 | Coverage | 85.044°N–85.044°S; measures only where ground is not water-covered or frozen [V]. Dense vegetation/RFI masks [U] | Global; same limits [V] | 85.044°N–85.044°S; gap-free over land because model-based [V] |
| 4 | Spatial resolution | 36 km EASE-Grid 2.0 [V] | 9 km grid from disaggregated brightness temperature; effective resolution is coarser [V] | 9 km EASE-Grid 2.0 [V] |
| 5 | Temporal resolution | Daily composite; revisit 2–3 days, so pixels are not observed daily [V] | Daily, AM and PM; 2–3 day revisit [V] | 3-hourly [V] |
| 6 | Historical availability / latency | From 2015-03-31; mean latency about 1 d 05 h (required 2 d 02 h) [V] | From 2015-03-31 per NSIDC; GEE v006 holds only 2023-12-04 onward, v005 holds earlier data [V] | From 2015-03-31; mean latency about 2 d 16 h (required 7 d) [V] |
| 7 | Forecast horizon | Not a forecast [V] | Not a forecast [V] | No forecast horizon stated; reading is "not a forecast" [R] |
| 8 | Access and formats | Earthdata Login (free); NSIDC Data Access Tool, Earthdata Search, HTTPS, `earthaccess`, Harmony, Worldview, Earthdata Cloud S3 (us-west-2), AppEEARS; HDF5 [V]. No 36 km GEE asset found [V] | As SPL3SMP; GEE `NASA/SMAP/SPL3SMP_E/006` [V] | As SPL3SMP; GEE `NASA/SMAP/SPL4SMGP/008` [V] |
| 9 | Licence and attribution | "As a condition of using these data, you must cite the use of this data set." [V] GEE pages say "in the public domain and is available without restriction on use and distribution" [V]. The formal NASA data-policy page returned HTTP 403 [U] | Same | Same; a data.gov record for the previous version says no licence information was provided (secondary) [U] |
| 10 | Limitations | Retrieval quality flags (recommended / uncertain / skipped) must be applied; conditions triggering them are not stated on the pages read [V,U]. 36 km pixels are coarse for small countries [V] | GEE anomaly bands are "experimental"; downscaled product [V] | During instrument outages (2019-06-19 to 2019-07-23; 2022-08-06 to 2022-09-20) values are "based on land model simulations alone" [V]. Soil parameters "are based on texture composites"; absolute values may be off [V]. Version changes alter inputs, so pin the version [V]. Accuracy figures unverified [U] |

**Suitability [R].** SPL4SMGP is the most convenient SMAP product for country summaries because it is gap-free and includes root-zone moisture, but it is a **model-assimilation product** and must not be labelled "observation". SPL3SMP is an observation but has gaps and coarse resolution. SMAP requires a separate Earthdata access path and carries continuity risk. It is better suited to a later phase than to a minimal MVP.

## 10. Supplementary: country boundary datasets

Not in the owner's candidate list. Included because country selection and aggregation (REQ-GEO-001, REQ-AGG-001) require a boundary dataset (DEC-04). No dataset was recommended when this section was written. **Update 2026-12-17:** the owner chose **Natural Earth** for Honduras (`decisions/ADR-0007`), documenting that it is not an official national boundary; see `10_HONDURAS_VERTICAL_TECHNICAL_AUDIT.md` §6 for the comparison with geoBoundaries.

| Dataset | Terms (as read) | Version and formats | Disputed borders | Notes |
|---|---|---|---|---|
| Natural Earth admin-0 countries | "in the public domain"; "No permission is needed to use Natural Earth"; "Crediting the authors is unnecessary" [V] | v5.1.1 shown as current; Shapefile, geoDB or TIFF; 10 m, 50 m, 110 m scales [V]. Update cadence unknown [U] | "de facto" status; disputed boundaries marked; about 30 point-of-view variants [V] | Small-island handling at each scale not verified [U] |
| geoBoundaries (gbOpen) | "compatible with CC-BY 4.0 or ODbL"; "Attribution to geoBoundaries is required" [V] | Latest GitHub release v6.0.0 (2023-09-14); the site says builds are "currently about weekly" [V]. GeoJSON/shapefile availability not confirmed [U] | "Every country is represented as that country represents itself", so polygons can overlap [V] | gbHumanitarian/gbAuthoritative licences not verified [U] |
| World Bank Official Boundaries | "Creative Commons Attribution 4.0" [V] | Version 2; Shapefile, GeoPackage, Parquet, GeoJSON [V] | Handling not explained; includes a layer for areas of non-determined legal status [V,U] | Bank internal rules for external maps noted [V] |

### 10.1 Natural Earth admin-1 (departments) — added 2026-12-17

| Item | Finding |
|---|---|
| Product | Natural Earth 10 m `ne_10m_admin_1_states_provinces`, version 5.1.1 (`VERSION.txt` read) [T] |
| Download | `https://naturalearth.s3.amazonaws.com/10m_cultural/ne_10m_admin_1_states_provinces.zip`, 14,909,524 bytes, `Last-Modified` 2022-05-13 [T] |
| Honduras | 18 departments (`adm0_a3 = HND`), type "Department", ISO 3166-2 codes (HN-CH Choluteca, HN-VA Valle, …), all valid geometries; their union equals the Natural Earth admin-0 polygon (symmetric difference 0.0 km²) [T] |
| Terms | Public domain (same terms as admin-0, §10) [V] |
| Use | Department statistics (ADR-0012). Not an official boundary |

### 10.2 Elevation for map relief — added 2026-12-17

| Item | Finding |
|---|---|
| Service | "Terrain Tiles" (Tilezen Joerd) on the AWS Registry of Open Data, `https://registry.opendata.aws/terrain-tiles/`: terrarium PNG, 256 × 256 pixels, Web Mercator XYZ [T] |
| Sources | Each tile names its sources in the `x-amz-meta-x-imagery-sources` header. Only SRTM, GMTED2010 and ETOPO1 are accepted; any other source stops the download. Tiles naming each source: SRTM 258, GMTED2010 214, ETOPO1 167; one tile can name several [T] |
| Terms | Public domain for SRTM and GMTED2010 (USGS) and ETOPO1 (NOAA), with courtesy credit lines, as stated on the service's attribution page `https://github.com/tilezen/joerd/blob/master/docs/attribution.md` (read 2026-12-17) [V] |
| Download | Once, offline: 28.86 MB of originals; the code caps it at 32 MB [T] |
| Use | Relief shading and an optional 3D view under the climate layer (ADR-0020). Geographic context only: not climate data, not for navigation or measurement |
| Limits | 0.14–0.37 % of sea pixels decode above 0 m, up to 186 m [T]. The sea is drawn flat |

### 10.3 ENSO index for the analog years (RONI, NOAA CPC) — added 2026-12-19

| Item | Finding |
|---|---|
| File | `https://www.cpc.ncep.noaa.gov/data/indices/RONI.ascii.txt`, plain text, columns `SEAS YR ANOM`, DJF 1950 onwards. The copy of 2026-12-03 (`Last-Modified` 19:31:55 GMT, 14,768 bytes) ends at SON 2026 [T] |
| Status | The official ENSO index of CPC since 2026-02-01 (NWS notice PNS 26-05) [V]. The ONI is still published but is no longer official, and `oni.ascii.txt` moved from ERSSTv5 to ERSSTv6 in 2026 [T] (research note `docs/research/2026-12-19-analogos-enso.md` §2) |
| Definition | Niño 3.4 anomaly minus the tropical-mean anomaly, rescaled; base 1991–2020; El Niño at ≥ +0.5 for at least 5 consecutive overlapping seasons [V] |
| Terms | CPC's "Disclaimer" link points to the general NWS notice `https://www.weather.gov/disclaimer/` [T, 2026-12-19]: public domain unless a page says otherwise; no endorsement claim; modified content not presented as official [V] |
| Freshness | Updated around the 5th of each month; recent values can change for up to two months [V] |
| Use | Selection of the analog episodes only (ADR-0025). Downloaded by hand (`gci-engine enso-fetch`), stored verbatim with SHA-256; never requested by the interface |

## 11. Latency and freshness (as documented)

| Product | Documented update / latency | Note |
|---|---|---|
| CHIRPS v3 | Preliminary 2 days after each pentad; final about the third week of the next month [V] | Preliminary values are revised |
| ERA5-Land hourly | Daily; about 5 days behind [V] | Preliminary data overwritten about 2 months later [V] |
| ERA5-Land monthly | "2–3 months" (CDS) vs "about 5 days after month-end" (ECMWF doc) [V] — **conflict** | Measure before relying on it |
| GDO | 10-day for most layers; monthly for some [V] | |
| IRI seasonal | Around the 15th of each month [V] | Service in transition |
| C3S seasonal | Release on the 6th (ECMWF) / 10th (other centres) [V] | |
| MODIS | Latency not documented on pages read [U] | Terra ended 2026-12-01 |
| SMAP | L3 about 1.2–1.3 days; L4 about 2.7 days (mean) [V] | |

## 12. Licence and attribution matrix

| Product | Licence as read | Attribution as read | Open questions (DEC-16) |
|---|---|---|---|
| CHIRPS v3 | CC BY 4.0 (CHC) / public domain (GEE) | Dataset citation and DOI | None beyond re-copying raw text |
| ERA5-Land | "CC-BY" (CDS) and Copernicus licence | Copernicus notice, DOI, disclaimer | Which text governs; version of "CC-BY" |
| GDO | CC BY 4.0 per product (folders, files, configuration) **and** a conflicting non-commercial statement inside the soil-moisture file (**that product is excluded from the public product, ADR-0008; the SPI-3 files show no such conflict: all 72 state CC BY 4.0 with identical citation text, `10_HONDURAS_VERTICAL_TECHNICAL_AUDIT.md` §2**); site terms with Article 53 restrictions [M,V+] | "(c) European Union, Joint Research Centre"; indicate changes; CEMS notice | Which statement governs; Article 53 scope; upstream data terms (`09` §11) |
| IRI / CCSR | Images CC BY-ND 4.0; data not licensed or distributed | Credit line as in §6 | Cannot modify or re-style images; data right-to-use absent |
| C3S seasonal | "CC-BY" plus additional non-European licence | Copernicus notice | **Additional licence text unread**; redistribution/commercial use |
| MODIS | "No restrictions" per GEE | DOI citation | Official LP DAAC text unread |
| SMAP | Citation required (NSIDC); "public domain" (GEE) | DOI citation | Official NASA policy unread |
| Boundaries | Public domain / CC BY 4.0 or ODbL / CC BY 4.0 | By dataset | Disputed-border policy |
| Elevation (SRTM, GMTED2010, ETOPO1) | Public domain [V] | Courtesy credit lines, shown in the map's layer options | Re-copy the raw attribution text before a public release |

Whether GCI may **redistribute** derived, processed data (for example, country-level series published through the application or the repository) is **not yet established for any product** and requires owner and legal review (DEC-16).

## 13. Continuity and dependency risk register

| ID | Risk | Evidence | Impact |
|---|---|---|---|
| RSK-D1 | IRI Data Library sunset and migration; no data licence; image-only access with no-derivatives terms | §6 [V+] | IRI not suitable as a hard dependency |
| RSK-D2 | Terra MODIS ended 2026-12-01; Aqua end date unknown; SNPP VIIRS delivery ceased 2026-11-02 | §8 [V+,V] | NDVI record needs a sensor-transition strategy |
| RSK-D3 | SMAP extension funding unconfirmed; NSIDC pages retiring | §9 [V,U] | Possible product end; URL changes |
| RSK-D4 | CHIRPS v2.0 production ends after 2026 | §3 [V+] | Use v3.0 only |
| RSK-D5 | CDS limits and licence text changes; "QA Not Passed" flags | §4, §7 [V,U] | Needs a pre-integration check and caching |
| RSK-D6 | GEE lags provider servers by weeks; GEE terms not reviewed | §3, §4, §8 [V] | Do not rely on GEE for freshness |
| RSK-D7 | GDO file routes are undocumented as an API and files are rewritten in place, including past years | `09` §4, §10 [T,M] | Source stability, immutability, and licence need provider confirmation |

## 14. Data-class assignment (for `03_PRODUCT_REQUIREMENTS.md` §3)

**These assignments are proposals [R]. Items marked "ambiguous" need scientific review by the owner; they are not resolved here.**

| Product | Proposed class | Comment |
|---|---|---|
| CHIRPS v3 | Observation (merged satellite–gauge estimate) — **ambiguous** | It blends satellite and station data, but also uses ERA5 to fill gaps and, in the rnl daily product, for temporal disaggregation [V]. It is observation-based, not a pure measurement. |
| ERA5-Land | Reanalysis (provider terminology) — **ambiguous** | The CDS identifies the dataset as reanalysis [V]. It is described as model simulation forced by ERA5 [V]. The platform's definition (combining observations with a model/assimilation system) is a looser fit; the label needs scientific review. |
| GDO layers (SPI, soil moisture anomaly [excluded from the public product, ADR-0008], fAPAR anomaly) | Historical indicator | Derived from model and satellite inputs. |
| GDO RDrI-Agri | Historical indicator (modelled risk composite) | Not observed drought [V]. |
| GDO `msfTS` | Seasonal forecast | Horizon and coverage unverified [U]. |
| IRI seasonal | Seasonal forecast | |
| C3S seasonal | Seasonal forecast | Multi-system ensemble; probabilistic when derived from members. |
| MODIS/VIIRS NDVI | Observation (satellite-derived index) | |
| SMAP L3 | Observation (retrieval from brightness temperature) | |
| SMAP L4 | Model-assimilation analysis — **ambiguous** | Not an observation [V]; does not map cleanly to the platform's classes. |

## 15. Aggregation constraints identified (inputs to DEC-05 and DEC-06)

These are constraints found in the research. The aggregation method is **not** decided here.
- **Coverage gaps by product:** CHIRPS ±60°, no ocean; ERA5-Land land only; SMAP masks water and frozen ground and has retrieval flags; IRI has a dry mask; NDVI has cloud and snow contamination.
- **Grid coarseness:** C3S, IRI, and some GDO layers are 1° (about 110 km); SMAP L3 is 36 km. Small countries and island states may contain few or no cells.
- **Weighting:** ERA5-Land and CHIRPS are on regular latitude–longitude grids, so cell area varies with latitude [R]; SMAP uses an equal-area grid [V].
- **Provider guidance on resolution:** CHIRPS states its 0.05° spacing is not the information scale of its inputs [V]. SMAP enhanced 9 km is downscaled [V].
- **Anomaly baselines differ by product:** IRI 1991–2020 [V]; GDO layers use various baselines [V]; C3S uses each system's 1993–2016 hindcast [V]. A single baseline is not possible for all products (DEC-07).

## 16. Not investigated

- CHIRPS-GEFS short-range forecasts.
- GEE terms of service and quotas (DEC-22).
- Other precipitation or drought sources not on the owner's list (for example GPCC, IMERG).
- SPI/SPEI computation methodology for GCI-derived indicators.
- Cross-sensor continuity between MODIS and VIIRS NDVI.
- Actual download volumes and storage cost per product.

## 17. Consolidated verification gaps

| ID | Gap | Product |
|---|---|---|
| VG-01 | CHIRPS units and fill value; whether latest monthly file is preliminary or final; paper not read | CHIRPS |
| VG-02 | CHIRPS licence: CC BY 4.0 vs public domain | CHIRPS |
| VG-03 | ERA5-Land monthly latency conflict; version of "CC-BY"; NetCDF availability; hourly variable list | ERA5-Land |
| VG-04 | GDO: indicator DOIs; verbatim terms page; upstream-data terms; licence conflict; why the SPI-CHIRPS file ends 2026-10-21; open items in `09` §14 (file access and formats are now verified for three products) | GDO |
| VG-05 | IRIDL and forecast.ccsr operational status; data access and licence; methodology (NMME vs NMME + C3S); lead and season labels; licensing-page contradiction | IRI |
| VG-06 | Additional non-European licence text; current CDS limits; variable units; anomaly reference period; "QA Not Passed" meaning; chart reuse terms; hindcast-period discrepancies | C3S |
| VG-07 | Official LP DAAC citation and use text; AppEEARS; HDF format; fill values; Collection 7; Aqua end date | MODIS |
| VG-08 | SMAP units, masks, accuracy; formal NASA policy; version string after 2026-08-01; funding continuity | SMAP |
| VG-09 | Boundary datasets: update cadence, small-island handling, other licences | Boundaries |
| VG-10 | No integration or download was tested for any product other than three GDO files (`09`) | All except GDO |
