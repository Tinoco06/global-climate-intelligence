# ADR-0022: The GCI isohyet mark, its opening on the loading screen, and brief motion in the top bar

**Status:** Accepted. On 2026-12-17 the owner asked for a better GCI logo "con una superanimación que destaque realmente, que se vea moderno, avanzado y minimalista". The owner wanted it animated in three places: when the app opens, alive in the top bar, and on hover or while loading. From three animated sketches the owner chose "Isohietas" ("este es") and approved the design below ("si"). Items marked *builder's call* were left to the implementation.
**Date:** 2026-12-17
**Related:** ADR-0018 (visual system), ADR-0021 (animations always on; amended here for the mark)

## Context
- The previous mark was a ring with two dashed latitude lines crossed by one isoline (`web/src/shell/TopBar.tsx`). The page had no tab icon (`<link rel="icon" href="data:," />`).
- The owner saw three animated sketches:
  - "Isohietas": open isohyets that form a G;
  - "Órbita": a globe with a satellite;
  - "Pulso": bars above and below a zero line.
- The owner chose "Isohietas".
- ADR-0021 keeps animations always on and bounds automatic motion. The longest animation that starts by itself is the map opening, about 2.6 s. That is under the 5 s of WCAG 2.2.2.
- Before the workspace, a loading screen fetches the data package and checks every file against its SHA-256 (`web/src/App.tsx`).

## Decision
1. **The mark.**
   - Three open isohyets (lines of equal rainfall) form a "G". They are concentric arcs that open to the right.
   - A short crossbar and a point complete the G. The point stands for today's value.
   - Geometry on a 64-unit grid:
     - arcs of radius 26, 19 and 12 around (32, 32), open ±40° from the horizontal;
     - a crossbar from x 34 to x 48 at y 32;
     - a point at (53, 32).
   - The arcs grow stronger towards the centre.
   - Colours come from the theme tokens (accent and strong accent), so both themes work.
   - The SVG is inline and drawn for this interface. No library is used.
2. **Opening (A), on the loading screen.**
   - The large mark draws itself in four steps:
     - the arcs draw while they turn;
     - the crossbar enters;
     - the point lights up;
     - a ring wave leaves the mark.
   - The GCI wordmark enters beside the mark, as in the sketches (*builder's call*).
   - While the files are still being checked, the arcs turn at different speeds. This loading indicator stops when the package is ready.
   - When the package is ready, the mark flies to its place in the top bar as the map opening starts. The flight uses the View Transitions API. A browser without View Transitions shows the workspace without the flight.
   - The flight lasts at most 600 ms, because the map opening runs under it. Only the mark takes part in the flight; the map, the panels and the rest of the top bar keep their own entrance.
   - If the package is ready before the drawing ends, the workspace waits for the drawing. It waits at most 1.5 s after the loading screen first appears.
3. **Top bar (B): alive, then at rest.**
   - After the flight, a data pulse runs along the outer arc and the point beats.
   - The mark's automatic motion in the workspace, flight included, lasts at most 5 s. Then the mark rests still. The exact split within the approved "about 5 s" is a *builder's call*.
   - Reason: WCAG 2.2.2 (Level A) requires a way to pause automatic motion that lasts more than 5 s, and ADR-0021 has no motion switch.
4. **Pointer and loading (C).**
   - With the pointer over the identity, the arcs fall out of alignment. They spring back when the pointer leaves.
   - While the map is being prepared, the arcs turn, as on the loading screen.
   - When the source or the date changes, the mark gives one short pulse of at most 1.2 s.
5. **Tab icon.**
   - The tab icon is an SVG favicon with the 16 px drawing: thicker strokes and no pulse.
   - It follows the system's light or dark scheme (`prefers-color-scheme`).
6. **Motion choice.** As in ADR-0021, motion is always on. The mark adds no reduced-motion branch.

## Alternatives considered
- **"Órbita"** (a globe, meridians and a satellite): not chosen. At 16 px it is a plain circle, and a globe is the most common climate mark.
- **"Pulso"** (bars around a zero line, after the SPI): not chosen. It can read as an audio waveform or a voice assistant.
- **Opening only in the top bar** (no drawing on the loading screen, no flight): not chosen. It adds no wait, but it is hardly visible at 30 px.
- **Continuous motion in the top bar:** not chosen. It would break WCAG 2.2.2 and the 5 s bound of ADR-0021.

## Consequences
- On a fast load, the workspace can appear up to 1.5 s later than before.
- The old mark and its styles are removed.
- `TopBar` takes one optional input: a pulse key, made of the source and the date.
- The mark reads whether the map is being prepared from the map's own `data-map` attribute.

## Open (not decided)
- Where the mark is used outside the app: the README, a social preview image, printed reports.
