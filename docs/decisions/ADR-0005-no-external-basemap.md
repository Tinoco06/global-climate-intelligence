# ADR-0005 — No external basemap; MapLibre uses local geometry and layers

**Status:** Accepted (owner decision, 2026-12-17). **Amended by ADR-0020** (local, verified public-domain elevation allowed as map context; no runtime third-party requests remain the rule).  
**Date:** 2026-12-17  
**Related:** ADR-0004, ADR-0007; `11_HONDURAS_EXPLORER_PLAN.md` §5.1

## Context
MapLibre can draw from external tile services, which bring third-party requests, usage terms, attribution duties, availability dependence, and privacy considerations. The earlier plan recommended no runtime third-party requests.

## Decision
**No external basemap initially.** MapLibre draws only **local geometry and local layers**: the Natural Earth boundary (ADR-0007) and the cell layers produced by the engine.

## Alternatives considered
An external tile provider (raster or vector): not adopted initially.

## Consequences
- The style must not reference external tile, sprite, or glyph services. Any map text needs a locally hosted glyph source, or the map carries no text labels (labels can be carried by the interface outside the map).
- The interface makes no network request outside its own origin; this becomes an acceptance criterion of the 2026 slice (`12_HONDURAS_2026_SLICE_PLAN.md`).
- There is no street, terrain, or satellite context; this is intended.

## Open items (not decided here)
- Whether the initial view shows only Honduras, or Honduras together with other countries as non-selectable context geometry. This affects how step 2 ("select Honduras") is realized and is **pending the owner's decision**.
- Whether any basemap is introduced later.
