# ADR-0023: Cinematic redesign: 3D terrain view by default, glass always, four sections

**Status:** Accepted. Owner decisions of 2026-12-17, answering the redesign brief "GCI — Cinematic Glassmorphism & 3D Geospatial Intelligence Redesign": animations always on, glass always ("Vidrio siempre"), four sections ("4 secciones"). The 3D view as the default follows the brief, which makes the 3D terrain map the highest priority; it is one constant (`DEFAULT_MAP_OPTIONS.view3d`) and is reversible. The beta badge was removed at the owner's request ("quitar esto"). The items under "Open" are not decided. ADR-0027 (proposed, not yet approved) would amend decision 6 (the flight waits for the map, and the data spreads from the centre at every level with the 3D view) and decision 13 (ground mesh and walls).
**Date:** 2026-12-17
**Related:** ADR-0014 (no new dependencies), ADR-0018 (workspace), ADR-0019 (map rendering), ADR-0020 (terrain; amended here), ADR-0021 (glass and motion; amended here), ADR-0022 (logo, separate work)

## Context
The owner asked for a cinematic, glass interface in the style of two reference images: dark glass cards with round glowing buttons, and an oblique 3D terrain block under cinematic light. The brief keeps every scientific rule: the same data in every view, no invented effects, interpolation never presented as finer resolution, exaggeration disclosed.

Three things in the existing code stood in the way:
- MapLibre's `fitBounds` frames a place as if the camera looked straight down. Leaning at 55°, Honduras came out small in the middle of the screen.
- MapLibre keeps the whole screen inside `maxBounds`, also assuming a straight-down camera. On a tall phone, the leaning camera, which stands south of Honduras, was pushed north and the country slid off the screen.
- The 3D view was not remembered and the map always opened flat.

## Decision
1. **Two views of the same data.** "3D Terreno" (default, remembered with the other map options) and "2D Científico" (flat, north up).
   - The colours, cells, classes and values are identical in both.
   - 3D is unavailable without the terrain package, in the side-by-side comparison (both sides must be read at the same scale), and at the lowest adaptive quality level. The switch then stays on 2D and says why.
   - Switching re-frames the place at the new angles with one eased camera move.
2. **Camera.**
   - Whole country: pitch 55°, bearing −17°.
   - One department or the Dry Corridor: pitch 60°, keeping the reader's own turn of the map.
   - `web/src/map/tiltedFit.ts` frames a place as the leaning camera sees it, with MapLibre's camera model (distance `0.5 · height / tan(fov / 2)`). It finds the closest zoom that keeps the place's outline inside the area the interface leaves free, centred in it.
   - The camera bounds are the drawn region plus 4° on each side and 6° to the south. The drawn region itself (`MAP_MAX_BOUNDS`) is unchanged.
3. **Light.**
   - Over Honduras the relief shading stays single and neutral (black and white at low opacity), so that it never shifts a data colour.
   - Around Honduras, where there is no data, the ground is lit by three lights from the north-west quarter (MapLibre's multidirectional hillshade), which brings out the ridges.
   - The 3D view has a sky, a horizon colour and distance haze per theme.
4. **Contour lines** (amends ADR-0020).
   - The engine draws them from the same smoothed elevation as the relief, read from the published tiles at zoom 8, each tile checked against its checksum first: every 250 m from 250 to 2,750 m, with 1,000 and 2,000 m highlighted.
   - Simplified to 1.5 px at zoom 8 (about 890 m); lines shorter than 4 px are dropped. The file is about 0.97 MB.
   - Published as `web/public/terrain/contours.json`, listed with its size and SHA-256 in `index.json` (`contours` entry, optional). The browser refuses a file that does not match.
   - Shown in the 3D view only, faint, under the department lines. The fainter lines fade in as the camera comes closer, and all of them fade out between zoom 9.6 and 10.4: past that their zoom 8 source cuts straight across the finer relief.
   - The index note says: approximate, geographic context only, not for navigation or measurement.
5. **Exaggeration** (amends ADR-0020). ×5 in the 3D view: at ×1.5 the mountains stood 4 to 5 px tall over the whole country. It is always shown beside the switch as a plain label ("Relieve ×5 (exagerado)"). The elevation credit is in the layers menu ("Elevación: …"), as ADR-0020 requires.
   - On 2026-12-18 the owner asked to remove the longer note ("El relieve es solo contexto geográfico… descansa sobre una base decorativa, sin significado") from the label's pop-up and from the layers menu. The label no longer opens; the layers menu keeps only the credit line.
6. **Opening in 3D.** The opening flight lands at the 3D angles. The data spreads from the centre ("bloom") in 3D only at the high quality level, because each frame redraws every terrain tile. Otherwise it fades in.
7. **Glass always** (amends ADR-0021, decision 1). `prefers-reduced-transparency` no longer turns the glass solid. Glass still becomes solid with forced colours, with `prefers-contrast: more`, at the lowest quality level, without `backdrop-filter`, and for the phone sheet at full height.
8. **Colour tokens.** The brief's palette, with two changes for contrast:
   - Dark: background `#070D12`, surfaces `#0C151E` and `#12212B`, glass `rgba(17, 32, 42, .66)`, accent `#35D6C8`, second accent `#159BB5`, warm `#FFAA45`, text `#F0F5F7`.
   - The brief's secondary text `#8D9DA8` measures 3.6:1 on the worst-case glass; WCAG AA needs 4.5:1. Secondary text is `#ADBCC6` and tertiary `#9EAEB8`.
   - The light theme keeps its own tuned accents for AA.
   - The interface accents stay apart from the SPI scale: data colours did not change.
9. **Controls.**
   - Round glass buttons with a turquoise glow at the lower edge, a ring that lights on hover, and a spring press.
   - A segmented control whose selected pill slides.
   - Amber for the selected section of the rail.
   - A lean of at most 3 px towards a mouse pointer, never with touch.
10. **Navigation.** Four sections:
    - Panorama (formerly Explorar).
    - Monitoreo, with tabs: Riesgos climáticos, Corredor Seco, Comparar fuentes.
    - Perspectivas.
    - Inteligencia.

    Fuentes y método stays as a secondary link at the foot of the rail.
11. **Panel and charts.**
    - Headline numbers count to their value. A screen reader only ever gets the exact final value.
    - Lines draw in along time, under a fill that is clear at zero. The selected-date marker glides.
    - Bars grow in their final proportions.
    - Values, scales, axes, baselines, legend classes and colours did not change.
12. **No beta badge in the top bar.** The language menu still lists "English (beta)", which keeps the notice that the English text is not reviewed (ADR-0010).
13. **The 3D view is a scale model of Honduras** (the reference image's terrain block, cut to the country's outline).
    - The 3D ground comes from tiles made in the browser (`gci-block://z/x/y`, `web/src/map/blockDem.ts`). Each one starts from the published elevation tile, checked against its checksum. Inside the country's outline it holds the elevation plus a base of 2,000 m; outside it, a flat table at 0 m. These tiles are never read for a value.
    - 2,000 m (10 km at ×5) reads as a block over the whole country, about ten pixels in the opening view. 4,000 m was tried first: one department's view then showed the Bay Islands on towers.
    - MapLibre's mesh can only step down at the outline in a jagged staircase. Smooth walls hide it (`web/src/map/gl/BlockWalls.ts`, a custom WebGL layer). They run along the exact outline, from the table up to the ground plus the base. The ground along the outline is read on the CPU from the zoom 8 tiles. Each wall is drawn 1.5 mesh cells closer to the camera, so that it stands in front of the step, and its foot spreads a little over the bottom of the step.
    - The walls take the relief's sun (north-west, 40° high). The base is drawn in layers 500 m thick, and the ground above the base a shade lighter, so its profile along the border shows. The layers appear only where each is several pixels tall, from a department's view inwards.
    - On a capable device the ground's mesh has 240 cells per tile instead of MapLibre's 128. The mesh is indexed with 16 bits, which caps a tile near 250 cells.
    - The neighbouring countries stay on the flat table, with their printed relief. The 2D view is unchanged.

## Alternatives considered
- **Keep the flat view as the default:** not chosen. The brief makes the 3D terrain the main view.
- **MapLibre `fitBounds` with a pitch:** rejected. It ignores the pitch, and Honduras comes out small.
- **The `maplibre-contour` plugin, or contours computed in the browser:** rejected. The first is a new dependency (ADR-0014). The second costs every visit what the engine does once.
- **Raising the terrain by animating its exaggeration:** rejected. Each `setTerrain` call rebuilds the terrain and its render targets.
- **A rectangular terrain slab, as in the reference image:** not built. It does not fit a map that shows the neighbouring countries. The block is cut to Honduras' outline instead (decision 13).
- **Walls from MapLibre's mesh alone:** rejected. The mesh steps down at the outline in a jagged staircase; the owner found it ugly.
- **A base that thins as the camera comes closer:** not possible. The base is part of the elevation tiles, and MapLibre's exaggeration is one number for the whole terrain: changing it rebuilds the terrain.
- **Coloured light over Honduras:** rejected. It would shift the data colours.

## Consequences
- The web gains `tiltedFit.ts`, `contours.ts`, `mapChrome.ts`, `controls.css` and `useMagnetic.ts`, each with tests. The scale model adds `blockDem.ts` and `gl/walls.ts`, each with tests, and `gl/BlockWalls.ts`.
- The engine gains `contours.py` and `terrain_contours.py`, with tests. `python -m gci_engine.terrain contours` must run again after each terrain publish: publishing removes the contour file and its entry.
- A deployment copies `web/public/terrain/` with the contour file.
- On a device that cannot keep up, the adaptive quality level falls and the map goes flat by itself. The reader's choice of 3D is kept for the next visit.

## Open
- The elevation credit is only in the layers menu. Whether the owner wants it elsewhere, or not at all, is open: ADR-0020 places it in the layers menu.
- The contour lines are drawn at pixel centres. MapLibre's terrain samples pixel corners, so a line may sit up to about 300 m off the 3D surface.
- Narrow channels and inlets of the scale model. MapLibre loads the elevation one zoom level coarser than it draws (about 1.2 km per pixel in a department's view). A channel narrower than that, such as the one between Isla Zacate Grande and the mainland, is filled in the ground, while the walls follow the true coast. The end of the filled channel then shows the mesh's step, with the data and the department line stretched down it. Proposed fix: the engine publishes the model's outline with channels and inlets narrower than 1.2 km closed (shapely, a buffer out and back in of 600 m), and the browser builds the walls and the block tiles from it.
