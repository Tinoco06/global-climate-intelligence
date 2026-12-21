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

## Amendment (2026-12-19): every stored season, schema 2.1.0
**Context.** The owner asked how the app could say more about 2027 for Honduran producers. GCI does not make its own forecasts (`05_NON_GOALS.md`), and the stored December 2026 files already held more seasons than the app showed. The owner approved showing them ("Sí, empieza", 2026-12-19). No new download and no new provider.

**What the stored files contain (checked on 2026-12-19).** IRI: one issue (`F` = December 2026) with leads 1–4, which are Jan–Mar, Feb–Apr, Mar–May and Apr–Jun 2027. NMME: `initial_time` = December 2026, with seasons that start from December 2026 through June 2027. The Dec–Feb season has lead 0 and is already under way, so it is left out.

**Decision.**
- The engine builds every season in the stored files with lead ≥ 1. It writes one file per source, variable and season: `outlook/<source>_<variable>_<YYYY-MM>.json`. YYYY-MM is the first month of the season.
- Before reading, the engine checks that each file belongs to the expected issue (IRI `F`, NMME `initial_time`). Every season of a source must share that source's grid, which is stored once as `cells_<source>.geojson`.
- `catalog.outlook` (schema 2.1.0):
  - `seasons[]`: each has `target`, `lead_months`, `valid` and `sources`, where `sources` lists only the sources that forecast that season. A season may also have a `predictability_note` flag.
  - `default_target`: the first season.
  - Refs in `sources[]` gain `target` and `lead_months`.
  - The top-level `valid` field is removed. The web reads a 2.0 package as a single season.
- `source_meta[*].lead_note` is generated from the issue and the stored seasons. It is no longer fixed text for Jan–Mar.
- **Lead time.**
  - The interface shows each season's lead.
  - It also states that these files carry no skill by lead, so GCI cannot show how reliability changes from one season to the next.
  - Seasons starting in April or May carry a context note about El Niño forecasts, not about the skill of these products. The note quotes a verified source: the El Niño trigger of the Honduran Red Cross / IFRC drought Early Action Protocol (2023) excludes the Apr–Jun and May–Jul seasons because of the "predictability barrier" (`docs/research/2026-12-17-alertas-y-base-evidencia.md`, T1).
- May–Jul and Jun–Aug 2027 exist only in NMME, which is raw and uncalibrated. The interface says so and never fills the IRI slot.
- Each season is a 3-month forecast, never a forecast for the calendar year 2027. The interface does not attach agricultural season names (Primera, Postrera) to these months: the planting dates for Choluteca and Valle are not supported by verified evidence (same research note, §5.3).

**Consequences.**
- The package now has 20 outlook files instead of 4, about 124 KiB in total.
- Jan–Mar 2027 values are unchanged: the cells, region summaries and grids are byte-for-byte equal to the 2.0 package.
- `build()` no longer takes a `target` argument.
- A monthly re-issue (`outlook-fetch --issue-month N`) extends the seasons on its own, with no code change.
