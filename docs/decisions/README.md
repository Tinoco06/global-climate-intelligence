# Architecture Decision Records

Decisions approved by the project owner are recorded here, as required by `AGENTS.md` §5. Each ADR states the context, the decision, the alternatives that were evaluated, the consequences, and what remains open. **An ADR records only what the owner decided; open items are listed and are not decided.**

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0001](ADR-0001-honduras-only-mvp-scope.md) | The first MVP covers Honduras only (supersedes A1 for the first MVP) | Accepted | 2026-12-17 |
| [0002](ADR-0002-initial-products-and-comparison-policy.md) | Initial products, side-by-side comparison without combining, exclusions | Accepted; §3 superseded in part by 0011 | 2026-12-17 |
| [0003](ADR-0003-offline-batch-engine-and-static-web-app.md) | Offline batch Python engine and static web app; no API server or database | Accepted | 2026-12-17 |
| [0004](ADR-0004-frontend-technology.md) | Frontend: React, TypeScript, MapLibre GL JS | Accepted | 2026-12-17 |
| [0005](ADR-0005-no-external-basemap.md) | No external basemap; local geometry and layers | Accepted; amended by 0020 (local terrain) | 2026-12-17 |
| [0006](ADR-0006-verbatim-extractions-and-data-separation.md) | Verbatim partial extractions; no complete NetCDF files; original/processed separation | Accepted | 2026-12-17 |
| [0007](ADR-0007-natural-earth-boundary-for-honduras.md) | Natural Earth as the Honduras boundary (not an official national boundary) | Accepted | 2026-12-17 |
| [0008](ADR-0008-soil-moisture-exclusion.md) | Exclusion of the soil-moisture anomaly product from the public product | Accepted | 2026-12-17 |
| [0009](ADR-0009-python-312-baseline.md) | Python 3.12, conditional on dependency validation | Accepted; condition met (0013) | 2026-12-17 |
| [0010](ADR-0010-spanish-interface-with-i18n.md) | Spanish interface prepared for internationalization | Accepted | 2026-12-17 |
| [0011](ADR-0011-product-reorientation-drought-risk-intelligence.md) | Product reorientation: drought-risk intelligence; AI assistant and outlooks return to the first MVP | Accepted | 2026-12-17 |
| [0012](ADR-0012-department-level-territorial-analysis.md) | Territorial analysis at department level; no municipal statistics | Accepted (to confirm) | 2026-12-17 |
| [0013](ADR-0013-python-environment-uv.md) | Python 3.12 managed with uv; ADR-0009 condition met | Accepted | 2026-12-17 |
| [0014](ADR-0014-frontend-toolchain.md) | Vite and Vitest; no chart, UI-kit, or i18n libraries | Accepted | 2026-12-17 |
| [0015](ADR-0015-data-package-format.md) | Data layout and static package format (schema 2.0.0: multi-year, 2026-12-19; 2.1.0: outlook seasons; 2.2.0: cross-year compendium); provisional aggregation method | Accepted (method to confirm) | 2026-12-17 |
| [0016](ADR-0016-grounded-assistant-architecture.md) | Assistant: evidence tools over the static package; decoupled AI provider | Accepted (provider open) | 2026-12-17 |

Changing or reversing a decision requires a new ADR that supersedes the old one; ADRs are not rewritten after acceptance except to mark them superseded.

- [ADR-0017](ADR-0017-seasonal-outlook-sources.md): Seasonal outlook sources (IRI calibrated, NMME raw), shown separately; amended 2026-12-19 to show every stored season (schema 2.1.0).
- [ADR-0018](ADR-0018-observatory-workspace-redesign.md): Observatory workspace redesign (map first, two themes, English beta) and neighbouring-country map context (schema 1.2).
- [ADR-0019](ADR-0019-map-rendering-gpu-layer-and-palette.md): Map rendering: GPU climate layer, smooth and native views, palette G, motion; amends the map extent of ADR-0018 §11.
- [ADR-0020](ADR-0020-terrain-from-public-domain-elevation.md): Terrain relief from public-domain elevation (SRTM, GMTED2010, ETOPO1), downloaded once and served locally; amends ADR-0005.
- [ADR-0021](ADR-0021-glass-material-and-motion-choice.md): Glass material for the floating instruments, animations always on (owner decision, no switch), the map opening and a quieter map; amends the visual system of ADR-0018.
- [ADR-0022](ADR-0022-gci-isohyet-mark-and-motion.md): The GCI isohyet mark: drawn on the loading screen, flight to the top bar, brief motion in the bar, pointer and loading states, SVG tab icon; amends ADR-0021 for the mark.
- [ADR-0023](ADR-0023-cinematic-redesign-3d-default-glass-sections.md): Cinematic redesign: 3D terrain view by default with its own tilted framing, multidirectional relief around Honduras, contour lines in the terrain package, glass always, owner palette, four sections; amends ADR-0020 and ADR-0021.
- [ADR-0024](ADR-0024-cross-year-compendium.md): Cross-year compendium: band of 1991–2025 and position of the last year as counts, never records; schema 2.2.0; amends the "side by side only" decision for these two statistics.
- [ADR-0025](ADR-0025-enso-analog-years.md): ENSO analog years from the official RONI (NOAA CPC): every past El Niño with a peak of at least 1.5, each as its own line over the 1991–2025 band, history and not a forecast; schema 2.3.0. Accepted 2026-12-19.
- [ADR-0027](ADR-0027-fluid-map-live-layers-and-quality-levels.md): A map that stays fluid: live layers on the 3D ground, elevation tiles made in a worker, an opening that waits for the map, four quality levels and nothing moving out of view; would amend ADR-0019, ADR-0021 and ADR-0023. Proposed 2026-12-23, not yet approved.
