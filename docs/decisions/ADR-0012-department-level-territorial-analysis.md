# ADR-0012 — Territorial analysis at department level; no municipal statistics

**Status:** Accepted (implementation decision under ADR-0011, 2026-12-17; reversible). Reported to the owner for confirmation.  
**Date:** 2026-12-17  
**Related:** ADR-0001, ADR-0007, ADR-0011

## Context
The owner asked to explore "zones and relevant municipalities", with Choluteca and Valle as the demonstration case, and **not to invent municipal statistics**; the real spatial level must be shown. Evidence measured on 2026-12-17 (re-executed on the stored grids, Natural Earth admin-1 v5.1.1):

| Department | Area | SPI-3 CHIRPS (0.05°) cells, full-cell equivalent | SPI-3 ERA5 (0.25°) cells, full-cell equivalent |
|---|---|---|---|
| Choluteca | ≈ 4,498 km² | ≈ 150 | ≈ 6.0 |
| Valle | ≈ 1,602 km² | ≈ 53 | ≈ 2.1 (one cell centre inside) |
| Islas de la Bahía | ≈ 258 km² | ≈ 8.7 | ≈ 0.3 |

Honduras has about 298 municipalities (average ≈ 380 km²) **[U: count from general knowledge]**, so most municipalities are smaller than one ERA5 cell. CHIRPS's 0.05° grid spacing is not its information scale (`06` §3). Natural Earth admin-1 provides the 18 departments with ISO 3166-2 codes; their union equals the Natural Earth country polygon exactly (symmetric difference 0.0 km², re-executed). Natural Earth is public domain.

## Decision
1. Territorial statistics are computed at **department level** (Natural Earth admin-1 10 m, v5.1.1, `adm0_a3 = HND`) and for the country.
2. **No municipal statistics** are produced. The map shows the **grid cells themselves**, which are the real resolution of each product.
3. Each department statistic reports the **number of full-cell equivalents** behind it. When that number is small, the interface warns that the value rests on very few cells (provisional threshold: fewer than 3 full-cell equivalents; the threshold remains part of DEC-06).
4. The demonstration case highlights **Choluteca and Valle**; every department is selectable.
5. The "Dry Corridor" is **not drawn** as a polygon: no authoritative boundary has been integrated.

## Alternatives considered
- Municipal statistics from the 0.05° CHIRPS grid: rejected (false precision; ERA5 cannot support them).
- geoBoundaries ADM1/ADM2: not evaluated for licence; Natural Earth keeps one consistent, public-domain family (ADR-0007).

## Consequences
- Natural Earth departments are not official boundaries; the same limitations as ADR-0007 apply.
- SPI-3 ERA5 values for Valle and Islas de la Bahía are flagged as resting on very few cells.
- A municipal layer could be added later only as reference geometry without statistics, after a licence review.
