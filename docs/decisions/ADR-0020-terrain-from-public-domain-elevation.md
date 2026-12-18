# ADR-0020: Terrain relief from public-domain elevation, served locally

**Status:** Accepted (owner decision of 2026-12-17: "SRTM/GMTED, dominio público"). The items under "Open" are not decided. Amended by ADR-0023: the terrain package may also carry contour lines, the 3D view is the default, and it shows Honduras as a scale model exaggerated ×5.
**Date:** 2026-12-17
**Related:** ADR-0003 (offline engine, static web), ADR-0005 (no external basemap; amended here), ADR-0006 (originals kept apart), ADR-0018 (open item on terrain, closed here), ADR-0019 (map rendering)

## Context
ADR-0005 allows only local geometry and layers, with no terrain context. ADR-0018 left 3D terrain open: it needed a local digital elevation model and an owner decision that amends ADR-0005. The rendering brief of 2026-12-17 asked for terrain shading "from verified elevation" and an optional 3D view. The owner approved a one-time download of public-domain elevation (SRTM and GMTED), served from GCI's own files.

## Decision
1. **Source.** "Terrain Tiles" (Tilezen Joerd) on AWS Open Data: terrarium PNG, 256 × 256 pixels, Web Mercator XYZ.
   - Every tile names the images it was made from (`x-amz-meta-x-imagery-sources`). Only SRTM and GMTED2010 (USGS) and ETOPO1 (NOAA) are accepted, all public domain. Any other source stops the work.
   - The credits follow the service's attribution page and are shown in the layer options.
2. **One offline download.** The engine fetches the tiles once: `python -m gci_engine.terrain plan | fetch | build | publish | verify`.
   - The browser never contacts the service. The no-runtime-third-party-request rule of ADR-0005 still holds.
   - The download is capped at 32,000,000 bytes, with at most 4 connections and retries on temporary errors.
   - Coverage: the map extent at zooms 5–6, narrower boxes at 7–8, Honduras with a margin of 0.6° at zoom 9 and 0.12° at zoom 10.
3. **Kept apart (ADR-0006).**
   - Originals: unchanged files in `data/original/terrain/terrarium/`, with provenance in `fetch_log.jsonl`.
   - Processed: everything below 0 m becomes 0 m (flat sea), light Gaussian smoothing (σ 0.7 px), whole metres, in `data/processed/terrain/<terrain_id>/`.
   - Published: `web/public/terrain/`, with an `index.json` that lists every tile with its SHA-256 and size. Like the data package, it is git-ignored.
4. **Verified in the browser.** Each tile is checked against its size and SHA-256 before the map uses it. A tile that does not match is refused. A tile that was not published (open sea, or detail beyond the coverage) answers 404, and the map uses the tile of a lower zoom.
5. **Shown as context, never as data.**
   - Relief shading under the climate layer: on by default, paused at the lowest adaptive quality level (ADR-0019).
   - An optional tilted 3D view with a vertical exaggeration of 1.5, stated in the interface. ADR-0023 raises it to ×5, for the scale model.
   - The index and the interface say: geographic context only; not climate data; smoothed and rounded to 1 m; not for navigation or measurement.
   - The terrain package is optional. Without it the map has no relief and no 3D view, and says so.
6. **First build.** `terrain_id` `hnd-dem-7854f43f1f`: 295 tiles, 12.10 MB, zooms 5–10, extent (−97, 6.5, −75.5, 23). The downloaded originals took 28.86 MB.

## Alternatives considered
- **A runtime terrain service** (MapTiler, Mapbox or the AWS tiles directly): rejected by ADR-0005. Third-party requests, terms and availability.
- **Copernicus DEM:** offered to the owner as better in the mountains, but it needs specific attribution and a review of its terms before use. Not chosen.
- **No relief for now:** offered to the owner. Not chosen.
- **Bathymetry at sea:** not drawn. The sea stays flat, because the map does not show the ocean floor.

## Consequences
- ADR-0005 is amended: local, verified elevation is allowed as context. External tile, glyph and sprite services stay excluded at run time.
- ADR-0018's open item on 3D terrain is closed.
- The engine gains `terrain.py`, `terrain_png.py` and `terrain_source.py`, with their tests. The web gains `terrain.ts` and `TerrainView.ts`.
- The terrain is a second published artefact beside the data package. A deployment must copy `web/public/terrain/` as well.

## Open (not decided)
- **Download size:** 28.86 MB of originals, against "about 25 MB" stated when the owner approved. The cap in the code is 32 MB.
- **False land at sea:** 0.14–0.37 % of sea pixels decode above 0 m (up to 186 m) in the source. A land mask would remove them. That is an owner decision.
- **Non-atomic publish:** on Windows, `publish` swaps files one by one, with a rollback, because the folder rename is refused.
- **`terrain_id`** covers the tile content only, not the processing parameters.
- **Relief on by default:** a delegated choice; the owner may prefer it off.
- Mutation checks on the hardened download code are incomplete. `plan` and `fetch` were not run again after the hardening. Python linters are not installed.
