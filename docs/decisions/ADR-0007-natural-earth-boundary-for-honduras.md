# ADR-0007 — Natural Earth as the boundary dataset for Honduras

**Status:** Accepted (owner decision, 2026-12-17)  
**Date:** 2026-12-17  
**Resolves:** DEC-30 (instance of DEC-04) for the first MVP  
**Related:** ADR-0005; audit §6; `09_DATA_ACCESS_VALIDATION.md` §8

## Context
Three geometries were compared (audit §6, re-executed on 2026-12-17): geoBoundaries (full and simplified) and Natural Earth 10 m v5.1.1. Natural Earth and geoBoundaries differ by **2,472 km² (2.199 % of the area) in symmetric difference**, with a **maximum boundary offset of about 19.7 km**. Honduras statistics differed by at most **0.0064** index units. geoBoundaries (this country) is ODbL 1.0 and derives from OpenStreetMap; Natural Earth is public domain. **Neither is an official national boundary.**

## Decision
Use **Natural Earth (10 m admin-0, version 5.1.1) for Honduras**, for both the displayed polygon and the statistics. The documentation must state that **it is not an official national boundary** and must state the limitations of the statistics.

## Alternatives considered
geoBoundaries (ODbL share-alike conditions not fully resolved for derived statistics); World Bank Official Boundaries (CC BY 4.0, catalogued but never tested).

## Consequences
- One polygon is used for display and for computation, so the shown boundary matches the numbers.
- Limitations to document: the polygon differs from geoBoundaries by about 2.2 % of area and up to about 20 km along some edges; the cause was not investigated; cartographic scale and positional accuracy were not verified; the polygon includes small remote islets whose status was not verified; statistics depend on the polygon only marginally for Honduras and **this must not be generalized**.
- Natural Earth's terms require no attribution; a courtesy credit is suggested and optional.
- A different boundary can be adopted later by a new ADR; statistics would then be recomputed.

## Open items (not decided here)
- Whether an official national boundary source is required in the future.
