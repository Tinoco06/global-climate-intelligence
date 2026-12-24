import type * as maplibregl from 'maplibre-gl';
import type { GeoFeature, LoadedPackage } from '../types';
import { MAP_MAX_BOUNDS } from '../domain/scope';
import type { MapPalette } from './palette';
import { countryRings, graticule } from './geometry';

/**
 * The map style is built from local GeoJSON only: no tiles, glyphs, sprites or symbol layers (ADR-0005).
 * Expressions are plain arrays; MapLibre does not export their type, so they are cast at the call boundary.
 */
type Expr = unknown[];
const x = (e: Expr): never => e as never;
/** GeoJSON data handed to a source (already verified and typed by the loader). */
const geo = (data: unknown): never => data as never;

/** The bottom layer: the sea, under everything the map draws. */
export const GROUND_LAYER = 'bg';
/** Honduras' ground, under the data. */
const LAND_LAYER = 'hn-land';
export const CLIMATE_LAYER = 'climate';
/** Outlines of the department under the pointer and the chosen ones, over everything printed on the ground. */
export const OUTLINES_LAYER = 'outlines';
/** First layer drawn over the data: terrain shading goes right under it. */
export const FIRST_LINE_LAYER = 'dept-line';
export const RELIEF_LAYER = 'relief';
/** Shading of the ground around Honduras: under Honduras' land, so it is only seen beyond the country. */
export const RELIEF_CONTEXT_LAYER = 'relief-context';
/** The 3D view's scale model: its own shading under a low sun, and its sides. */
export const BLOCK_RELIEF_LAYER = 'relief-block';
export const BLOCK_WALLS_LAYER = 'block-walls';
/** Elevation contour lines of the 3D view, over the data and under the department lines. */
export const CONTOUR_LAYERS = ['contour-minor', 'contour-major'] as const;

/** Layer the surrounding ground's shading goes under: the neighbours' borders, or the graticule without them. */
export function contextReliefAnchor(map: maplibregl.Map): string {
  return map.getLayer('context-line') ? 'context-line' : 'graticule';
}

const COUNTRY: Expr = ['==', ['get', 'level'], 'country'];
const DEPARTMENT: Expr = ['==', ['get', 'level'], 'department'];
const NEIGHBOURS: Expr = ['==', ['get', 'level'], 'context'];
/** The pinned cell's mark. Hidden while there is none, or MapLibre would work out the tiles of nothing in every frame. */
const CELL_SOURCE = 'cell-sel';
const CELL_LAYERS = ['cell-sel-halo', 'cell-sel-line'] as const;
const ROUND = { 'line-join': 'round', 'line-cap': 'round' } as const;
/** Line width growing with zoom, from the whole country to a department. */
const width = (country: number, department: number) => x(['interpolate', ['linear'], ['zoom'], 5.5, country, 9, department]);
const EMPTY = { type: 'FeatureCollection', features: [] } as const;

/** The base style: one background layer, nothing external. `fade` is the default length of every colour change, ms. */
export function baseStyle(pal: MapPalette, fade: number): maplibregl.StyleSpecification {
  return {
    version: 8,
    transition: { duration: fade, delay: 0 },
    sources: {},
    layers: [{ id: GROUND_LAYER, type: 'background', paint: { 'background-color': pal.ocean } }],
  };
}

/**
 * Add the geography around the climate layer, bottom to top: neighbours, graticule, Honduras' ground, the data, and
 * the lines. The data layer clips itself to the country, so nothing has to cover what a cell shows beyond it.
 */
export function addGeography(
  map: maplibregl.Map,
  pkg: LoadedPackage,
  pal: MapPalette,
  climate: maplibregl.CustomLayerInterface,
  outlines: maplibregl.CustomLayerInterface,
): void {
  // one source for all of the land: MapLibre works out the tiles of each source anew in every frame
  const land = [...pkg.boundaries.features, ...(pkg.context?.features ?? [])];
  map.addSource('boundaries', { type: 'geojson', data: geo({ type: 'FeatureCollection', features: land }) });
  if (pkg.context) {
    map.addLayer({ id: 'context-fill', type: 'fill', source: 'boundaries', filter: x(NEIGHBOURS), paint: { 'fill-color': pal.context } });
    map.addLayer({
      id: 'context-line',
      type: 'line',
      source: 'boundaries',
      filter: x(NEIGHBOURS),
      layout: ROUND,
      paint: { 'line-color': pal.contextLine, 'line-width': width(0.6, 1) },
    });
  }
  map.addSource('graticule', { type: 'geojson', data: geo(graticule(MAP_MAX_BOUNDS, 1, countryRings(pkg.boundaries.features))) });
  map.addLayer({ id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': pal.graticule, 'line-width': 1 } });
  // a soft shadow along the border, cast a little downwards: the land above it covers its inner half
  map.addLayer({
    id: 'hn-shadow',
    type: 'line',
    source: 'boundaries',
    filter: x(COUNTRY),
    paint: { 'line-color': pal.landShadow, 'line-width': 18, 'line-blur': 16, 'line-translate': [0, 7] },
  });
  map.addLayer({ id: LAND_LAYER, type: 'fill', source: 'boundaries', filter: x(COUNTRY), paint: { 'fill-color': pal.land } });
  addClimate(map, climate);
  addLines(map, pal);
  map.addLayer(outlines);
}

/** The data goes right over Honduras' ground, under its shading and the lines. */
export function addClimate(map: maplibregl.Map, climate: maplibregl.CustomLayerInterface): void {
  const order = map.getLayersOrder();
  map.addLayer(climate, order[order.indexOf(LAND_LAYER) + 1]);
}

function addLines(map: maplibregl.Map, pal: MapPalette): void {
  map.addLayer({
    id: FIRST_LINE_LAYER,
    type: 'line',
    source: 'boundaries',
    filter: x(DEPARTMENT),
    layout: ROUND,
    paint: { 'line-color': pal.deptLine, 'line-width': width(0.6, 1.2) },
  });
  map.addLayer({
    id: 'hn-halo',
    type: 'line',
    source: 'boundaries',
    filter: x(COUNTRY),
    layout: ROUND,
    paint: { 'line-color': pal.outlineHalo, 'line-width': width(3, 4.5), 'line-blur': 2 },
  });
  map.addLayer({
    id: 'hn-line',
    type: 'line',
    source: 'boundaries',
    filter: x(COUNTRY),
    layout: ROUND,
    paint: { 'line-color': pal.outline, 'line-width': width(0.9, 1.3) },
  });
  map.addSource(CELL_SOURCE, { type: 'geojson', data: geo(EMPTY) });
  const [halo, line] = CELL_LAYERS;
  const hidden = { layout: { visibility: 'none' } } as const;
  map.addLayer({ id: halo, type: 'line', source: CELL_SOURCE, ...hidden, paint: { 'line-color': pal.cellSelHalo, 'line-width': 4 } });
  map.addLayer({ id: line, type: 'line', source: CELL_SOURCE, ...hidden, paint: { 'line-color': pal.cellSel, 'line-width': 1.8 } });
}

/** Mark one cell of the data with its exact footprint; null takes the mark away. */
export function markCell(map: maplibregl.Map, shape: GeoFeature<unknown> | null): void {
  const source = map.getSource<maplibregl.GeoJSONSource>(CELL_SOURCE);
  if (!source) return; // the map has yet to get its layers
  source.setData(geo({ type: 'FeatureCollection', features: shape ? [shape] : [] }));
  for (const id of CELL_LAYERS) map.setLayoutProperty(id, 'visibility', shape ? 'visible' : 'none');
}

/** Re-colour the geography for a theme. Data colours never change. */
export function applyPalette(map: maplibregl.Map, pal: MapPalette): void {
  const set = (layer: string, prop: 'background-color' | 'line-color' | 'fill-color', value: string) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, prop, value);
  };
  set(GROUND_LAYER, 'background-color', pal.ocean);
  set('graticule', 'line-color', pal.graticule);
  set('context-fill', 'fill-color', pal.context);
  set('context-line', 'line-color', pal.contextLine);
  set(LAND_LAYER, 'fill-color', pal.land);
  set(FIRST_LINE_LAYER, 'line-color', pal.deptLine);
  set('hn-halo', 'line-color', pal.outlineHalo);
  set('hn-shadow', 'line-color', pal.landShadow);
  set('hn-line', 'line-color', pal.outline);
  set('cell-sel-halo', 'line-color', pal.cellSelHalo);
  set('cell-sel-line', 'line-color', pal.cellSel);
}
