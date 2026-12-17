# ADR-0002 — Initial products, comparison policy, and exclusions for the first MVP

**Status:** Accepted (owner decision, 2026-12-17). **§3 superseded in part by ADR-0011** (AI assistant and climate outlooks return to the first MVP); §1–§2 remain in force.  
**Date:** 2026-12-17  
**Modifies for the first MVP:** the approved experience **E** and decisions **A2** and **A3** (`03` §2), which included forecasts and AI explanations  
**Related:** ADR-0001, ADR-0008; `09_DATA_ACCESS_VALIDATION.md`; `06_DATA_SOURCES.md` §5

## Context
The validation (`09`) demonstrated programmatic access to two Copernicus GDO indicators for Honduras: **SPI-3 based on CHIRPS v3** and **SPI-3 based on ERA5**. For 2026-10-21 they disagreed materially (country mean −1.085 vs −0.651; 51.1 % vs 23.9 % of area ≤ −1) (`09` §12, audit §5). CHIRPS v3 uses ERA5 in parts of its processing (`06` §3), so the two are not independent.

## Decision
1. The initial products are **SPI-3 CHIRPS** and **SPI-3 ERA5** (GDO).
2. They are presented **side by side**. They are **never combined, blended, averaged, resampled into each other, or shown as one series or one value.**
3. The following are **outside the first MVP:** AI explanations, forecasts and seasonal outlooks, NDVI, any additional indicator, any other country, and the soil-moisture anomaly (see ADR-0008).

## Alternatives considered
- A combined or ensemble indicator: rejected by the owner.
- Showing only one of the two products: not adopted.
- Including forecasts and AI as previously approved (A2, A3): deferred by the owner for the first MVP.

## Consequences
- `03` sections on forecasts (§8) and AI (§11), and `07_AI_STRATEGY.md`, are **deferred**, not deleted. Their content remains as preliminary material.
- Any comparison statistic (for example correlation, mean absolute difference, same-class share) is **not approved** and remains an open decision (DEC-31). Side-by-side display is approved.
- The two products end on different dates (2026-10-21 and 2026-12-01 in the data checked on 2026-12-17); comparisons must use the common period only.
- Differences between the products must be presented neutrally, without declaring one correct.

## Open items (not decided here)
- Comparison statistics and their wording (DEC-31).
- The exact wording of the limitations (scientific review).
