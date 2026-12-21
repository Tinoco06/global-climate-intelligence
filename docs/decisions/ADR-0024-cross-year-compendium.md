# ADR-0024: Cross-year compendium: historical band and position of the last year, as counts

**Status:** Accepted. Owner decisions of 2026-12-19, answering the proposal of that day: build the "Banda histórica" and the "Posición de 2026"; speak of order only as counts ("Conteos, sin «récord»"); not the per-year summary table or the per-cell frequency map. Amends the "side by side only" decision of the same day (design note 2026-12-17 §4.5, question 5) for these two statistics only.
**Date:** 2026-12-19
**Related:** ADR-0002 (products never blended), ADR-0015 (package format; schema 2.2.0 added here), ADR-0018 (workspace), `docs/research/2026-12-17-historial-1991-2025-diseno.md` §4.5, `docs/05_NON_GOALS.md` §2

## Context
The 1991–2026 history is in the package: 36 years of the regional mean SPI-3 per dekad, per product and region. Comparing 2026 with the other years meant opening them one by one. The owner asked for "un compendio de estadísticas para comparar" without going year by year. Every cross-year statistic had been left to an owner decision (design note §4.5).

## Decision
1. **Two statistics, and only two.** For each product, each region and each dekad of the year (1 Jan, 11 Jan, …, 21 Dec), computed from the regional mean as published in the stats files (6 decimals):
   - **Band of the reference years:** minimum, maximum, and the middle half (the 0.25 and 0.75 quantiles, linear method: numpy's default, Hyndman & Fan type 7), with the number of years `n` that have a value at that dekad.
   - **Position of the subject year:** how many reference years had a mean equal to or lower than the subject year's at the same dekad (`n_le`, ties included), and which (`years_le`, in year order, never by value).
2. **Years.** The subject year is the package's last year (2026, partial). The reference years are the complete years before it (1991–2025, 35 per product). A year with no value at a dekad is left out of that dekad only. No compendium below 30 reference years: a band and a count from a handful of years would say little, and 30 years is the length of a WMO climatological standard normal. The constant is `compendium.MIN_REFERENCE_YEARS`.
3. **Wording.** Counts only: "N de los 35 años completos (1991–2025) tuvieron una media igual o más baja", "Ninguno de…". Records, "driest since", "worst year", rankings and percentile wording stay banned. The web text guard (`web/src/i18n/textGuard.test.ts`) still fails on them. The band's inner area is called "la mitad central de los años".
4. **Never blended, never a forecast.** One product at a time, always named. The compendium is observed (CHIRPS) or reconstructed (ERA5) history, not a forecast or an outlook.
5. **Not computed:**
   - differences between years;
   - period averages or GCI baselines (`05` §2);
   - trends;
   - return periods;
   - drought-episode counts or durations;
   - per-cell frequencies;
   - a per-year summary table;
   - any statistic of `share_le_minus1` or other fields.
   Each needs a new owner decision.
6. **Package (schema 2.2.0, additive).**
   - `compendium/<product>.json` holds `{product, variable: "mean", subject_year, reference_years, quantiles, quantile_method, regions: {id: [36 rows {dekad "MM-DD", n, min, q25, q75, max, subject | null}]}}`.
   - The catalog gains a `compendium` section: status, subject year, reference years per product, files, and the method and note in Spanish.
   - When a compendium exists, the limitation `cross_year_scope` replaces `no_cross_year_statistics` and states exactly what is and is not computed.
   - `validate.verify_package` recomputes every compendium from the package's own stats files and fails on any mismatch, or on a compendium file the catalog does not name.
7. **Interface.**
   - Historial draws the band behind the year curves. It can be switched off, and the data table has its values.
   - A section "2026 frente a 1991–2025" gives the count for the selected region, product and dekad, with the years listed as buttons that add them to the curves.
   - The catalog note travels with it. It says that 1991–2020 is the provider's SPI reference period, so in those years each cell's SPI tends to 0 by construction.

## Consequences
- 2026 can be placed against 35 years at any dekad without opening years one by one. The two files weigh about 0.3 MB in all and load with Historial.
- The counts depend on the product. For example, at 21 October in Choluteca: ERA5, 0 of 35 years were as low; CHIRPS, 1 of 35 (2009). The interface shows one product at a time and never reconciles them.
- Because 1991–2020 is inside the provider's baseline, the band of those years is partly a property of the SPI fit. The note and the `baseline_in_sample` limitation say so.
- A package with fewer than 31 years (for example 2025–2026) has no compendium. The interface then shows neither the band nor the count.

## Open
- The ENSO analog-years proposal (research note `docs/research/2026-12-19-analogos-enso.md`) is not decided. It would build on this compendium and needs its own ADR.
- DEC-39 (weighted percentiles across cells within a region) is a different question and remains as it was: no percentile is published.
