# ADR-0011 — Product reorientation: drought-risk intelligence for production zones; AI and outlooks return to the first MVP

**Status:** Accepted (owner decision, 2026-12-17, "Reorientación del producto e inicio de implementación")  
**Date:** 2026-12-17  
**Supersedes in part:** ADR-0002 §3 (AI explanations and forecasts/outlooks outside the first MVP). ADR-0002 §1–§2 (two SPI-3 products, side by side, never combined) **remain in force**.  
**Related:** ADR-0001, ADR-0008, ADR-0012, ADR-0016, ADR-0017

## Context
On 2026-12-17 the owner first placed AI and forecasts out of the first MVP (ADR-0002). The owner then clarified the product's purpose: GCI identifies, monitors, and anticipates climate risks — especially drought — that affect food- and livestock-producing zones, starting with southern Honduras (Choluteca and Valle, in the Dry Corridor). A producer needs to understand current conditions, anomalies, the comparison with the historical record, possible conditions in coming weeks or months, risks to crops, livestock, and water, and preventive measures. AI is part of the product's differentiator and must not leave the scope.

## Decision
1. **Purpose:** GCI is a climate-intelligence platform for drought and adverse-climate risk in production zones. It is **not** a conventional weather application.
2. **First MVP scope (Honduras only, ADR-0001)** now includes: interactive map of Honduras; exploration of relevant zones; precipitation and drought indicators; comparison with the historical record; anomalies and potentially affected zones; temporal evolution; **climate outlooks when valid, available datasets exist**; possible impacts on agriculture, livestock, and water; **an AI assistant that explains the data**; and **preventive recommendations grounded in available evidence**.
3. **Demonstration case:** southern Honduras, especially **Choluteca and Valle**.
4. **Unchanged:** SPI-3 CHIRPS and SPI-3 ERA5 are shown side by side and never combined (ADR-0002); the soil-moisture anomaly stays excluded (ADR-0008); no other country; no own meteorological model.
5. **Scientific rules for the new capabilities:** distinguish observations and historical estimates, reanalysis, drought indicators, short-range weather forecasts, probabilistic seasonal forecasts, and long-term climate scenarios; communicate uncertainty; never present history as prediction; never produce fictitious predictions; the assistant admits insufficient information; no recommendation is presented as guaranteeing that losses are avoided.
6. **Identity:** **GCI (Global Climate Intelligence)** stays the main identity. "Honduras Climate Explorer" is a working name for the vertical, not a brand.

## Alternatives considered
Keeping ADR-0002 §3 (AI and outlooks out): reversed by the owner.

## Consequences
- `03` §8 (forecast presentation) and §11 (AI) are reactivated for the first MVP, adapted to a static application (`03` §2.2).
- Outlooks are integrated **only** from a source verified for coverage, licence, method, and access without accounts (ADR-0017). The historical diagnosis is not delayed by this.
- Recommendations require a citable evidence base; without it the assistant declines to recommend (ADR-0016).
- `00`, `01`, `02`, `04`, `05`, `07`, and `08` are updated.
