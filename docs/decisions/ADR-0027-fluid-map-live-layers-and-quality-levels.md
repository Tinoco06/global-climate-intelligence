# ADR-0027: A map that stays fluid: live layers on the 3D ground, four quality levels, no motion out of view

**Status:** Proposed. On 2026-12-23 the owner asked that the project and all its textures always perform well and stay fluid ("que el proyecto y todo las texturas siempre sea en un buen rendimiento y que sea fluido"). The request does not say how. The decisions below are built on the branch `perf/fluid-map` and are reversible, but the owner has not approved them. Until then the amendments noted here are proposals, and the headers of ADR-0019, ADR-0021 and ADR-0023 say so.
**Date:** 2026-12-23
**Related:** ADR-0005 (names as interface elements), ADR-0014 (no new dependencies), ADR-0019 (map rendering; decisions 4 and 7 amended here, open item on Web Workers closed), ADR-0020 (terrain tiles), ADR-0021 (motion; decisions 2 and 3 amended here), ADR-0022 (the mark turns while the map is prepared), ADR-0023 (3D view; decisions 6 and 13 amended here)

## Context
The 3D view is the default (ADR-0023) and the heaviest thing the app draws. Profiles of the previous version showed where the time went:
- **Repainting.** MapLibre prints everything flat into one texture per piece of ground. Any change there (a date, a veil, the outline under the pointer) printed all 17 or 18 textures again in every frame.
- **Triangles.** Dragging the map drew 2.8 million triangles per frame, most of them on the flat table around the country.
- **The main thread.** Elevation tiles were checked and raised on the thread that also draws the map, while the camera flew.
- **The opening.** The first flight started before the map had its tiles. On a first visit its longest frame took 479 ms.
- **Adaptive quality.** The level was judged after 45 frames of one movement. A slow device seldom draws that many, so its level did not fall.

The limits of the work: the same data, classes, colours and look, and no new dependency.

## Decision
1. **What changes is drawn live, in one pass.**
   - In the 3D view a layer of its own draws the country's ground once per frame: the land, the data, the veil and, on top, what MapLibre has printed (shading, contour lines, borders). A new date, source, opacity or veil changes a few numbers for the shader, and no texture is printed again.
   - The outlines of the department under the pointer and of the selected ones are another live layer, in both views.
   - Where a card cannot draw this, the data goes back into the textures, as before. Outlines or walls that cannot be drawn are left out. The console says why, and the map goes on.
2. **A ground mesh made for the model** (amends ADR-0023, decision 13).
   - Its grid lines run through every elevation sample that the map loads, instead of the 240 even cells per tile of a capable device: all of that elevation, with under a third of the triangles.
   - A tile without any part of the country is the bare table: two triangles and a skirt.
   - MapLibre's separate pass for the depth of the whole ground is left out. Only symbols and circles read it, and this map has neither.
   - The walls take the ground's elevation at least every 600 m. Straight walls between border points up to 25 km apart, as before, would leave this ground sticking out.
3. **Elevation tiles are made in a worker** (closes the open item on Web Workers of ADR-0019). For the tiles the map asks for, reading, the checksum test of ADR-0020 and raising the model leave the main thread. The few tiles under the walls are still read there, once, while the map is prepared. A tile that the map gives up is cancelled down to the worker, and its download stops. An early version without this left up to 166 requests open on a network of 200 KB/s, in the way of the tiles the map was waiting for.
4. **The opening waits until it can run without a hitch** (amends ADR-0019, decision 4; ADR-0021, decision 3; and ADR-0023, decision 6).
   - The map loads everything its first view needs before it is shown, and waits 4 s at most for it (`MOTION.prepare`). After the timed draws of decision 5, the flight starts with what there is. A place picked meanwhile is where it lands.
   - Until it is shown, the map and its names are inert: nothing unseen can take the keyboard focus. The mark turns (ADR-0022).
   - The data spreads from the centre at every level that has the 3D view, not only at the highest: this no longer prints the ground again.
5. **Four quality levels instead of three** (amends ADR-0019, decision 7).

   | Level | Canvas pixels | Ground mesh | 3D view, relief shading, glass |
   |---|---|---|---|
   | `high` | as the screen, up to 2 per CSS pixel | every elevation sample | yes |
   | `medium` | as the screen, up to 1.5 | every other sample | yes |
   | `modest` (new) | three quarters of the screen's, up to 1 | every other sample | yes |
   | `low` | as the screen, up to 1 | none: flat map | no, as before |

   - **Start,** as before: a software renderer at `low`, up to 4 logical processors or 4 GB of memory at `medium`, anything else at `high`.
   - **Before the opening,** the unseen map is drawn against the clock, and the level falls until one frame takes 20 ms or less.
   - **In motion,** the level falls when at least four in ten frames, over at least 1.2 s and 8 frames of movement, take longer than 26 ms. Short movements add up. Frames more than twice too slow cost two levels.
   - **The browser's own pace:** some draw only 30 times a second to save energy. A slow frame must therefore also take more than 1.5 times that pace, which is learnt while the map rests and taken to be 30 a second until then.
   - Sharpness and mesh change at once. The step to `low`, which changes the view, waits for the end of the movement. The level never rises again during a visit.
6. **Less work in every frame.**
   - All the land is one source, because MapLibre works out the tiles of each source in every frame. Its formula for the zoom of a tile gives the same results, with the costly part worked out once per view.
   - The names stay interface elements (ADR-0005). Each sits in a bare box, which the browser moves for much less work.
   - While a colour or an opacity changes, the print on the ground is renewed until the end: all of it for a theme, three pieces per frame for the department lines of the opening. MapLibre renews it only at the start, so a theme change in 3D stopped halfway. The land under the data now fades with the rest.
7. **Nothing moves out of view** (amends ADR-0021, decision 2). A chart or a headline number that is scrolled away, or in a closed panel, takes its new value at once and does not replay when it comes into view. Nobody sees such an animation, and it takes time from the thread that draws the map. What is in view moves as before, and there is still no motion switch.
8. **The map survives the loss of its graphics context.** The data, the outlines, the walls and the mesh are put back once MapLibre has rebuilt its style. Before, the 3D map stayed broken. MapLibre reports the same event when only its workers have restarted: the graphics objects still exist then, and are freed so that they do not pile up.
9. **Scientific limits kept.**
   - Every level shows the same values, classes, colours, cells and dates. Only sharpness, mesh detail and effects change.
   - No interpolated dates and no blend of sources. A crossfade mixes published dates of one dataset, two or, when dates change faster than it lasts, three. No intermediate value is computed, labelled or readable.
   - The relief, the mesh and the walls are context at ×5 and are never read for a value. Every tile is still checked against its checksum.

## Alternatives considered
- **Keep printing the data into the terrain's textures:** kept only as the fallback. Each step of a fade prints all of them again.
- **Keep MapLibre's even mesh:** rejected. Its corners fall between the elevation samples, so it needs many more triangles for the same ground.
- **Start the flight at once, as before:** rejected. The flight then competes with the loading, and that is when it stuttered.
- **Keep three levels:** rejected. A weak device would lose the main view while it can still draw it less sharply.
- **Raise the level again when frames are quick:** rejected. The picture would go to and fro.

## Consequences
- **Measured on 2026-12-23** with production builds of `main` and of this branch, both on the same machine, in headless Chrome without a 60 FPS cap, in a window of about 1440 × 900. Each figure comes from one run or a few, so small differences mean little.
- **No real weak device has been measured.** Chrome's processor throttling (4×) and WARP, Microsoft's software renderer, stand in for one. WARP's name was hidden from the app, which would otherwise start it at `low`.

  | | Before | After |
  |---|---|---|
  | Triangles per frame while dragging | 2.79 million | 0.22 million |
  | Dragging the country / flight to a department | 211 / 170 FPS | 236 / 222 FPS |
  | Typical frame: pointer over departments / timeline playing | 10 / 9.5 ms | 4.8 / 6.1 ms |
  | Opening flight, longest frame, first visit | 479 ms | 12–25 ms, once 115 ms |
  | Opening flight starts, first visit / later visits | 3.3 / 2.1 s | 4.1–4.7 / 2.4–2.5 s |
  | Processor slowed 4×: opening flight / dragging the timeline | 11.6 / 17 FPS | 50–58 / 32 FPS |
  | WARP: opening / dragging / flight to a department | 2.5 / 11.7 / 2.3 FPS, in 3D | 65–77 / 48–53 / 45–47 FPS, flat map |

- In a window of 640 × 420, WARP keeps the 3D view at `modest`, at 31 to 59 FPS.
- The first flight starts about 1 s later on a first visit and 0.3 s later on the next ones: the price of decision 4.
- The look is the same. In 17 views compared with the previous version, the mean difference was at most 1.28 out of 255. In some views a few names stood elsewhere: their places depend on when the elevation arrives, before and after this change.
- **The code depends on MapLibre's internals.** `gl/ground.ts`, `gl/groundMesh.ts`, `gl/ClimateLayer.ts`, `GroundPrint.ts`, `tileZoom.ts` and `TerrainView.ts` are written against version 6.22.0. `gl/maplibre.test.ts` fails with any other and lists what to compare, so each upgrade costs that review.
- A device that was only busy for a moment may stay at a lower level until the next visit.

## Open (not decided)
- **Approval:** the four levels, and above all decision 7. It narrows an explicit owner decision ("esas animaciones siempre tienen que estar", ADR-0021).
- **Final figures:** the table was measured on a quiet machine while the work was under way. A repeat near the end ran on a very busy one, so its absolute figures do not compare with the table. Longest frame of the opening flight, first visit: 521 → 72 ms. Flights to a department: 43–61 → 68–120 FPS. Both are to be measured again, on a quiet machine, with the build that is merged.
- **Real weak devices and 60 FPS** (ADR-0019): not tested on any phone or on a laptop without a graphics card. With the processor slowed 4×, flights to a department ran at 27–30 FPS on a quiet machine and at 10–19 on a busy one (before: 19 and 3–6).
- **The wait before the first flight** is one constant. The owner may prefer an earlier start with some stutter.
- **Context loss** (ADR-0019): unit tests cover the logic and a script checked it in Chrome, but the repository still has no browser test.
