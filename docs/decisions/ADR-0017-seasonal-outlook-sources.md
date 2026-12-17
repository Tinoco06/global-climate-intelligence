# ADR-0017: Seasonal outlook sources (IRI calibrated and NMME raw), shown separately

**Status:** Accepted (implementation decision under ADR-0011, 2026-12-17; reversible). Redistribution of IRI-derived values in a public release needs an owner decision (licence not verified).
**Date:** 2026-12-17
**Related:** ADR-0002 (sources never combined), ADR-0006 (originals kept verbatim), ADR-0011, ADR-0015, ADR-0016

## Context
The owner asked for a real seasonal outlook for January–March 2027 over Honduras, with attention to Choluteca and Valle. The outlook had to come from downloadable data (grids, probabilities, metadata), not images, and sources had to be compared without being merged.

## Evaluation (2026-12-16/17)

| Source | Extractable data | Result |
|---|---|---|
| **IRI / Columbia**: Data Library `NMME_Seasonal_Forecast/{Precipitation,Temperature}_ELR` | Yes. NetCDF-3 subset by URL. The web pages require sign-in, but the Data Library's own notice says downloads do not. | **Integrated.** December 2026 issue (Last-Modified 2026-12-15). Lead L=1 = Jan–Mar 2027; the mapping was checked by correlating each lead with the NMME seasons (L1↔JFM 0.77, best of 7). 1° grid. Categories Below_Normal, Normal and Above_Normal, in %. ELR calibration, inferred from the dataset name. The method documentation, reference period and licence are **not verified**. |
| **NOAA CPC NMME**: `NMME/prob/netcdf/{prate,tmp2m}.202612.prob.seas.nc` | Yes. Anonymous HTTPS, NetCDF-3. | **Integrated.** Issued 2026-12-07. Probabilities are the share of the 79 members in each tercile; tercile limits come from the 1982–2010 hindcasts (CPC NMME_PROB_descr). The `units` attribute says "percent", but the values are fractions. The seasonal `target` is the **first** month of the season: checked against the monthly coverage, and by correlation (0.91 for months t..t+2 vs 0.84 for t−1..t+1). The `.adj` files are not used because their adjustment is undocumented. Licence: public domain under the general NWS notice. |
| **C3S** multi-system | Requires a CDS account and an API key. | Not integrated. Possible if the owner creates an account. |
| **Central America Climate Forum** (CRRH-SICA), LXXXII | Press reports an outlook for Dec 2026–Apr 2027. The official document was not located; the outputs are zone maps in PDF. | Not integrated. No probabilities were transcribed. |

## Decision
- Integrate the IRI (calibrated) and NMME (raw ensemble) forecasts for precipitation and 2 m temperature, for the 2026-12 issue and the 2027-01…03 target. Each source keeps its own probabilities, method and limitations. **No combined or averaged forecast.**
- Store the downloaded files unchanged in `data/original/outlook/<source>/`, with their SHA-256, URL, Last-Modified and retrieval time (ADR-0006). The engine (`gci_engine.outlook`, `netcdf3`) builds `outlook/<source>_<var>.json` with per-cell probabilities and area-weighted mean probabilities per region, plus `outlook/cells_<source>.geojson`. They are listed in the manifest and verified by the web app.
- Map: the most likely scenario when it reaches ≥ 40 %, in bins 40/50/60/70. Below 40 % the cell shows "no clear tilt". The interface states that the unconditional chance of each scenario is 33 %.
- Departments: the 1° grid (~110 km) puts Choluteca (≈0.37 cell equivalents) and Valle (≈0.13) far below the coarse-resolution threshold. The interface says the result describes the zone, not the department.
- HTTPS certificate verification is never disabled. When Python's CA store lacks a newer root (IRI's chain ends in SSL.com TLS RSA Root CA 2022), the system `curl` downloads the file and verifies it against the OS trust store.

## Consequences
- Raw NMME probabilities can reach 100 % (temperature, Jan–Mar 2027). The interface explains that uncalibrated ensembles can overstate confidence, and shows the calibrated IRI probabilities beside them.
- Open: IRI licence and reference climatology; owner decision before any public redistribution (alongside DEC-34). Monthly re-issue requires running `gci-engine outlook-fetch --issue-month N` and choosing the new target.
