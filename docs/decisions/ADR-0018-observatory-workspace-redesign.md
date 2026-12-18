# ADR-0018: Observatory workspace redesign and neighbouring-country map context (schema 1.2)

**Status:** Accepted (implementation decisions delegated by the owner's redesign brief of 2026-12-17; reversible). The items under "Open" are not decided. **§11 map extent amended by ADR-0019; the open item on 3D terrain is closed by ADR-0020; §8 and §10 amended by ADR-0021 (glass material, animations always on).**
**Date:** 2026-12-17
**Related:** ADR-0002 (sources never combined), ADR-0004, ADR-0005 (no external basemap), ADR-0007 (Natural Earth boundaries), ADR-0010 (Spanish first), ADR-0011, ADR-0012 (departments), ADR-0014 (no chart, UI-kit or i18n libraries), ADR-0015 (package format), ADR-0016 (grounded assistant), ADR-0017 (outlook sources)

## Context
The owner asked for a frontend-only redesign of the Honduras observatory. The requirements:
- The map is the centrepiece (75–85 % of the screen).
- National, Department and Dry Corridor scopes.
- SPI-3 layers with dynamic legends and tooltips.
- A bottom timeline and collapsible panels.
- CHIRPS vs ERA5 comparison with a map slider.
- The IRI/NMME outlook with its limits.
- An intelligence workspace that shows itself as unavailable while no AI is connected.
- Dark and light themes, Spanish first with optional English, WCAG 2.2 AA, reduced motion.
- Layouts from desktop down to phones.

Calculations, data and the static architecture had to stay unchanged. The brief forbids:
- inventing the Dry Corridor boundary;
- unsupported statistics;
- interpolated history;
- simulated AI answers.

The brief delegated design and engineering decisions.

## Decision
1. **Workspace.** The map fills the window and the instruments float over it:
   - top bar (identity, scope, preferences) and navigation rail;
   - collapsible analysis panel on desktop, or a bottom sheet with peek, half and full states on compact screens;
   - legend, map tools and the timeline dock.

   Each floating element declares `data-obstruct` or `data-avoid`. With `data-obstruct`, the camera fits Honduras or the selected department into the clear part of the map. With `data-avoid`, department labels move away from the element.

   The views are Explore, Climate risks, Dry Corridor, Compare sources, Outlook, Intelligence and Sources.
2. **Scopes.** Three scopes:
   - **National.**
   - **One of the 18 departments.** The reader picks it from a keyboard-operable listbox; the camera flies to it and the neighbouring departments are subdued.
   - **Dry Corridor.** Shows Choluteca and Valle side by side; these are the demonstration departments of ADR-0011 and ADR-0012.

   Dry Corridor mode draws no corridor boundary and computes no corridor-wide statistic, because there is no approved delineation of the corridor.
3. **Timeline.** One step per published dekad, with scrub, play/pause and speed. Gaps stay hatched and labelled; nothing is interpolated. The outlook's validity window sits after the observed series. It is drawn and labelled as a forecast, never as data.
4. **Comparison.** CHIRPS and ERA5 appear side by side and on a swipe slider over the map. They stay separate products (ADR-0002); there is no merged or averaged field.
5. **Outlook.** IRI (calibrated) and NMME (raw) terciles, as ADR-0017 describes, with:
   - the validity period;
   - the 33 % baseline;
   - the coarse-resolution warning.

   The map and the timeline mark the forecast state apart from observations.
6. **Intelligence.** The evidence tools of ADR-0016 run deterministically over the package. The AI provider is shown as not connected. No generated or simulated answer is displayed.
7. **Charts.** Hand-built SVG components: series, distribution, ranking, heatmap and terciles. Each has a table view, units, scale and source. No chart library (ADR-0014).
8. **Visual system.** Design tokens with two separately tuned themes:
   - The observatory opens dark: obsidian with a cyan accent.
   - Light is the alternative theme.
   - The theme is saved in the browser together with the language and applied before the first paint.

   The typeface is Public Sans Variable, which was already a dependency. The SPI-3 classes and their thresholds are unchanged. Legends and tooltips name the class, value, period and source.
9. **Language.** Spanish remains the reference text (ADR-0010). English is offered as a beta and is marked "beta" in the interface. Its glossary's scientific wording is not yet reviewed.
10. **Motion and accessibility.**
    - Motion only answers an action (camera flights, panel and sheet transitions) and is removed under `prefers-reduced-motion`.
    - No decorative continuous animation.
    - Keyboard-operable controls, visible focus, ARIA names on icon buttons.
    - Targets of at least 24 px (WCAG 2.5.8) and reflow down to 320 CSS px.
11. **Map context (package schema 1.2).** The engine adds `context.geojson`:
    - **Source:** Natural Earth 5.1.1, 1:10m admin-0 countries around Honduras, not official boundaries (ADR-0007).
    - **Processing:** clipped to the map extent (−93.0, 10.5, −79.5, 19.5), simplified at 0.002° (≈ 200 m) and rounded to 4 decimals.
    - **Content:** each feature has only `id`, `name` and `level: "context"`. It is geometry only: no values, statistics or analysis exist outside Honduras.
    - **Verification:** the file is listed in the manifest and verified like every other file.
    - **Compatibility:** it is optional for the web loader, so schema 1.1 packages still load.

    The map draws these countries as subdued geography and masks everything outside Honduras, so data cells never appear beyond the border.
12. **No new dependencies**, and no external tiles, glyphs or terrain (ADR-0005, ADR-0014). Department labels are HTML overlays because the map has no glyph server.

## Alternatives considered
- **Keep the tabbed layout with a small map:** rejected; it does not meet the brief's map-first requirement.
- **External basemap or terrain tiles for relief:** rejected by ADR-0005. Terrain is not possible without a local digital elevation model.
- **A drawn Dry Corridor polygon or a combined Choluteca + Valle statistic:** rejected. There is no approved delineation, and a combined value would be a new, unsupported statistic.
- **A chart or UI-kit library:** rejected by ADR-0014.
- **Automatic dark/light inversion:** rejected; each theme is tuned and checked on its own.

## Consequences
- The old tab interface is removed: the map, legend, chart and statistics components in `web/src/components/`, the `web/src/tabs/` directory and `web/src/styles/app.css`. The new shell lives in `web/src/{shell,views,charts,map,hooks}` and `web/src/Workspace.tsx`.
- Schema 1.2 needs a package rebuild with `gci-engine build`. Packages built with schema 1.1 still load, without the context layer.
- Verified in the development environment:
  - `npm run build` (type check and production build);
  - 151 Vitest tests and 33 pytest tests;
  - browser screenshots of every view on desktop, and of the main states on tablet, on phone and in the light theme;
  - an automated accessibility pass:
    - contrast of all visible text, including chart and timeline text, in both themes on every view on desktop, and on every view on phone;
    - accessible names of all interactive elements;
    - a keyboard walk of 69 tab stops, each visible and with a focus indicator.

## Open (not decided)
- **3D terrain or atmospheric shading:** needs a local digital elevation model and an owner decision that amends ADR-0005.
- **Dry Corridor delineation:** an approved source is needed before a corridor boundary or a corridor statistic can exist.
- **English scientific wording:** needs review by the owner or a domain reviewer before English leaves beta.
- **Frame rate:** 60 FPS could not be measured here, because the test browser renders WebGL in software. It must be checked on target hardware.
- **Accessibility audit:** the automated checks above pass. A screen-reader test and a manual WCAG 2.2 AA review have not been done.
- **Phone camera bounds:** on narrow phones the map's `maxBounds` still crops part of Honduras. This is handled in the separate map-rendering work.
