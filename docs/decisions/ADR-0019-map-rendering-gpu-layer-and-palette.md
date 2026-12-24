# ADR-0019: Map rendering: GPU climate layer, smooth and native views, palette G, motion

**Status:** Accepted (implementation decisions delegated by the owner's rendering brief "GCI — Advanced Geospatial Rendering and Motion System" of 2026-12-17; reversible). The items under "Open" are not decided. ADR-0027 (proposed, not yet approved) would amend decision 4 (the load sequence starts once the map is ready) and decision 7 (four quality levels), and close the open item on Web Workers.
**Date:** 2026-12-17
**Related:** ADR-0002 (sources never combined), ADR-0004 (MapLibre), ADR-0005 (no external basemap), ADR-0014 (no new dependencies without approval), ADR-0015 (package format), ADR-0018 (workspace; §11 amended here), ADR-0020 (terrain)

## Context
The owner asked to remove the pixelated look of the Honduras map and to make it modern and fluid. The brief set these limits:
- GPU rendering with bilinear smoothing (bicubic optional), sharp on high-density screens, clipped to the vector boundary.
- A Smooth mode and a Native Grid mode. Categorical classes are never interpolated as continuous values. Original values, dates and resolution are preserved.
- MapLibre, deck.gl and custom WebGL to be evaluated.
- Motion: a load sequence, department selection, CHIRPS↔ERA5 transitions that "never imply a scientifically valid blended dataset", timeline playback. A 60 FPS target, `prefers-reduced-motion`, and a fallback without WebGL.
- A restrained diverging palette: blue, neutral, ochre and rust.
- No decorative weather effects. Nothing may imply real-time monitoring or finer accuracy than the sources provide.

Before this change, MapLibre drew every cell as a GeoJSON polygon filled with its class colour. At national zoom the 0.05° CHIRPS cells and the 0.25° ERA5 cells read as hard pixels.

## Decision
1. **Rendering engine.** MapLibre GL stays (ADR-0004). A custom WebGL 2 layer inside MapLibre draws the climate fields (`web/src/map/gl/`), so it shares the map's camera and frame.
   - Its geometry is the Honduras polygon from the package. The fragment shader finds its grid cell from its own position. Clipping to the boundary is therefore exact, and cells line up at every zoom.
   - The polygon is triangulated with earcut (see Open).
2. **Two views of the same published values.**
   - **Native grid:** every cell in the class the engine published, edge to edge, with no smoothing. Hairlines between cells appear only when a cell is wide enough on screen to need them.
   - **Smooth (default):** the shader interpolates the published SPI values between neighbouring cell centres: bilinear by default, bicubic on request, limited to the four nearest values. It colours them with a continuous ramp through the class colours (OKLab, SPI −3 to 3).
   - A cell without data is never filled. Missing neighbours are left out and the weights renormalised.
   - Fields that carry only classes, without values, are never interpolated. They always render as the native grid.
   - Tooltips, the readout, statistics and the assistant read the published value and class of the cell in both views. The layer options state that smooth changes colours only.
3. **Palette G.** New colours for the seven SPI-3 classes. They are set in the engine (`config.LEGEND_CLASSES`) and travel in the package. Class edges, ids, labels and the interval convention do not change.

   | dry_3 | dry_2 | dry_1 | normal | wet_1 | wet_2 | wet_3 |
   |---|---|---|---|---|---|---|
   | #6a2810 | #ad5530 | #d6a058 | #e0dbcf | #84b3db | #447db6 | #1c4a85 |

   Adjacent classes were checked with the dataviz palette validator: normal vision ΔE ≥ 16.6; protan ≥ 14.4, deutan ≥ 16.8, tritan ≥ 15.9. A package rebuild is needed to carry the new colours.
4. **Motion.** All of it is removed under `prefers-reduced-motion`.
   - One load sequence per visit: the map, then the boundary, the data, the labels and the instruments.
   - Department selection: a camera flight into the clear part of the map, a thin outline, subdued neighbours, the panel.
   - Dates of one dataset cross-fade in colour. Each intermediate frame mixes two published observations. No intermediate value is computed, labelled or readable.
   - Two datasets are never on screen together. CHIRPS leaves completely before ERA5 appears, and the reverse.
   - Timeline play, pause, speed and scrub step through published dekads only.
   - The hover state clears when the camera starts to move and is read again when it stops. A tooltip never describes a place the pointer has left.
5. **Labels.** The 18 department names are HTML labels placed with collision handling. Hidden labels leave the keyboard order. The ink of each label is chosen against the colour under it; there are no background pills. Choluteca and Valle are reachable from the map search and the Dry Corridor scope (ADR-0018).
6. **Map extent (amends ADR-0018 §11).** The context window grows from (−93.0, 10.5, −79.5, 19.5) to (−97.0, 6.5, −75.5, 23.0), in the engine (`CONTEXT_BBOX`) and in the web (`MAP_MAX_BOUNDS`). Narrow phones can then show all of Honduras. The rest of §11 is unchanged. The context layer must be rebuilt.
7. **Performance.**
   - Adaptive quality with three levels: pixel ratio 2, 1.5 and 1. The level falls when most of 45 frames take longer than 26 ms.
   - At the lowest level the relief (ADR-0020) pauses and the layer options say why.
   - Labels and the tooltip move in the same frame as the map. They read the page layout at most every 250 ms.
   - Without WebGL 2 the map is replaced by a static drawing of the departments, each in the class of its published mean. The drawing says that it is a summary, not the cells.
8. **Scientific limits kept.** No particles, animated rain or wind. No interpolated dates and no blend of sources. Cell resolution, dates and values stay as published.

## Alternatives considered
- **deck.gl:** not adopted. It is a second rendering library with its own camera to keep in step with MapLibre, and a new dependency (ADR-0014), for one layer that a shader covers.
- **MapLibre fill or raster layers:** not adopted. Fill polygons cannot interpolate. Raster layers would need an image per date and per view, generated in advance, and the shader could not read the values.
- **Smooth images made by the engine:** rejected. They would multiply the package size and could not follow the date, the view and the opacity without new files.
- **Interpolating colours between cells:** rejected. Mixed class colours show colours that no class has. Values are interpolated, then coloured.
- **Smooth as the only view:** rejected. The native grid is the honest view of the source resolution.

## Consequences
- New map code: `web/src/map/gl/`, `MapEngine.ts`, `TerrainView.ts`, `LabelPlacer.ts`, `labelLayout.ts`, `MapLabels.tsx`, `MapFallback.tsx`, `MapSearch.tsx` and `LayerOptions.tsx`. `DeptLabels.tsx` is removed.
- The production bundle grew from 1,499 kB to 1,556 kB (447 kB gzip), past Vite's 1,500 kB warning.
- Frame rates were measured on the production build with the CPU throttled 6×; the figures are in `docs/13_RESUMPTION_STATUS.md`.

## Open (not decided)
- **earcut as a direct dependency** (version 3.2.5, ISC licence): ADR-0014 requires the owner's approval. It adds no package to the install, because maplibre-gl 6.22.0 already depends on the same version.
- **Smooth as the default view:** a delegated choice. The owner may prefer the native grid as the default.
- **Class edges:** the interval convention in `config.py` (for example, −1 belongs to "drier" and +1 to "wetter") is documented but not yet confirmed by the owner.
- **Web Workers:** not used, although the brief listed them. To be reconsidered if profiles on target hardware show decoding or layout work on the main thread.
- **60 FPS:** not confirmed. Measurements on this machine vary widely between runs. Zooming with relief on is the weakest case. It must be checked on target hardware.
- **WebGL context loss:** handled in code, but not yet covered by a browser test.
