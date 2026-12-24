# ADR-0021: Glass material for the floating instruments, and animations that are always on

**Status:** Accepted. The glass and the opening come from owner requests of 2026-12-17 ("un diseño como glassmorphism"; a modern, minimal map "con super animaciones que destaquen"); their implementation was delegated and is reversible. Animations always on, with no switch, is an explicit owner decision of the same day ("eliminame ese boton, esas animaciones siempre tienen que estar"). The items under "Open" are not decided. Amended by ADR-0023: the glass stays on when the system asks for reduced transparency (owner decision "Vidrio siempre"), which closes the open item on a transparency override. ADR-0027 (proposed, not yet approved) would amend decision 2 (a chart or number out of view takes its new value without animation) and decision 3 (the data appears from the centre with the 3D view on, too).
**Date:** 2026-12-17
**Related:** ADR-0018 (visual system, §8 and §10; amended here), ADR-0019 (map rendering and motion)

## Context
ADR-0018 gave the observatory two tuned themes and floating instruments over the map. The owner then asked for:
- a glassmorphism look;
- a map that looks modern and minimal, with animations that stand out.

On the owner's computer, Windows "Transparency effects" and "Animation effects" are off. Chrome then reports `prefers-reduced-transparency: reduce` and `prefers-reduced-motion: reduce`. The interface honoured both, so the owner saw neither the glass nor any motion.

A first version added a top-bar switch that followed the system by default. The owner asked for the switch to be removed and for the animations to be always on.

## Decision
1. **Glass material** (`web/src/styles/glass.css`, tokens in `tokens.css`).
   - Two densities:
     - thin glass for chrome with little text (rail, map tool groups, timeline, panel tab);
     - denser glass for text (panel, sheet, readout, legend, tooltips, popovers, compare tags).
   - Blur, saturation and a tint per theme. Hairline edges and a faint sheen.
   - Every text colour meets WCAG AA over the worst case: glass above the brightest map colour (dark theme) or the darkest (light theme). Some ink tokens changed lightness for this; none changed meaning.
   - Glass becomes a solid surface in these cases:
     - the lowest adaptive quality level (ADR-0019);
     - no `backdrop-filter` support;
     - `prefers-reduced-transparency: reduce`;
     - `prefers-contrast: more`;
     - forced colours;
     - the phone sheet at full height.
2. **Animations always on.**
   - There is no motion switch and no motion preference. `prefers-reduced-motion` is not followed.
   - A motion choice stored by the earlier version is ignored and dropped at the next save.
   - The document always carries `data-motion="full"`, from before the first paint. The style sheets read this attribute instead of the media query.
   - Camera moves are marked essential for MapLibre. MapLibre's own gesture motion (drag inertia, keyboard steps, double-click zoom) is also kept, through its `reduceMotion: false` map option.
   - The reduced-motion paths stay in the code, unused, behind `useReducedMotion()`, which always answers false. A switch can come back without rework.
3. **Opening and map style.**
   - The opening camera starts tilted over the region and settles flat on Honduras.
   - The data appears from the centre of the country outwards: a soft disc that shows more of the published field each frame. No value or colour changes; it plays once per visit.
   - With the 3D view on, the data fades in without the disc. Each frame of the disc would redraw every terrain tile.
   - A soft shadow under the border lifts Honduras off the map.
   - The graticule is off by default and remains an option.
   - On phones, the map tools step out while the sheet is raised, as the timeline already does.
4. **Drawing switch out of the legend** (owner request of 2026-12-17). The choice between "Suavizado" and "Celdas originales" (ADR-0019) moved from the legend to the layers menu. Both views remain: the original cells show the published resolution.

## Alternatives considered
- **A switch that follows the system by default:** built, then removed at the owner's request.
- **Glass transparent enough to show the map clearly:** rejected. Text would fail AA over the light and dark ends of the palette.
- **Radar-like or directional reveals (a rotating sweep, a west-to-east wipe):** rejected. They could read as real-time monitoring or as a moving weather front.

## Consequences
- The owner sees motion whatever Windows says. The glass still needs Windows transparency effects on.
- **Accessibility risk, accepted by the owner:** a reader sensitive to motion cannot turn the animations off.
  - The longest animation that starts by itself is the opening, about 2.6 s. This is under the 5 s of WCAG 2.2.2.
  - Timeline playback starts only on request and can be paused.
- `backdrop-filter` over a WebGL map is repainted with every map frame. On slow hardware, the adaptive quality level falls and the glass becomes solid.

## Open (not decided)
- **Frame cost of the glass:** not measured on the production build or on target hardware.
- **No in-app transparency override:** a reader whose system reduces transparency, the owner included, sees solid surfaces and has no way to change it.
