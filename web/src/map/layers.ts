import type * as maplibregl from 'maplibre-gl';
import type { BoundaryProps, FeatureCollection, LoadedPackage } from '../types';
import { MAP_MAX_BOUNDS } from '../domain/scope';
import type { MapPalette } from './palette';
import { exteriorRings, graticule } from './geometry';

/**
 * The map style is built from local GeoJSON only: no tiles, glyphs, sprites or symbol layers (ADR-0005).
 * Expressions are plain arrays; MapLibre does not export their type, so they are cast at the call boundary.
 */
export type Expr = unknown[];
const x = (e: Expr): never => e as never;
/** GeoJSON data handed to a source (already verified and typed by the loader). */
const geo = (data: unknown): never => data as never;

/** The bottom layer: the sea, under everything the map draws. */
export const GROUND_LAYER = 'bg';
/** Honduras' ground, under the data. */
const LAND_LAYER = 'hn-land';
export const CLIMATE_LAYER = 'climate';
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
 * Add the geography around the climate layer, bottom to top: neighbours, Honduras' ground, graticule, the data, and
 * the lines. The data layer clips itself to the country, so nothing has to cover what a cell shows beyond it.
 */
export function addGeography(map: maplibregl.Map, pkg: LoadedPackage, pal: MapPalette, climate: maplibregl.CustomLayerInterface): void {
  const country = pkg.boundaries.features.filter((f) => f.properties.level === 'country').flatMap((f) => exteriorRings(f.geometry));
  map.addSource('boundaries', { type: 'geojson', data: geo(pkg.boundaries), promoteId: 'id' });
  if (pkg.context) {
    map.addSource('context', { type: 'geojson', data: geo(pkg.context) });
    map.addLayer({ id: 'context-fill', type: 'fill', source: 'context', paint: { 'fill-color': pal.context } });
    map.addLayer({
      id: 'context-line',
      type: 'line',
      source: 'context',
      layout: ROUND,
      paint: { 'line-color': pal.contextLine, 'line-width': width(0.6, 1) },
    });
  }
  map.addSource('graticule', { type: 'geojson', data: geo(graticule(MAP_MAX_BOUNDS, 1, country)) });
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
}

/** The data goes right over Honduras' ground, under its shading and the lines. */
export function addClimate(map: maplibregl.Map, climate: maplibregl.CustomLayerInterface): void {
  const order = map.getLayersOrder();
  map.addLayer(climate, order[order.indexOf(LAND_LAYER) + 1]);
}

function addLines(map: maplibregl.Map, pal: MapPalette): void {
  map.addLayer({
    id: 'dept-line',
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
  map.addLayer({
    id: 'hover-line',
    type: 'line',
    source: 'boundaries',
    filter: x(DEPARTMENT),
    layout: ROUND,
    paint: {
      'line-color': pal.hover,
      'line-width': width(1.1, 1.5),
      'line-opacity': x(['case', ['boolean', ['feature-state', 'hover'], false], 1, 0]),
    },
  });
  // line-progress needs line metrics, which exist for lines only: the selected outlines have their own source
  map.addSource('selection', { type: 'geojson', data: geo(EMPTY), lineMetrics: true });
  map.addLayer({
    id: 'selected-halo',
    type: 'line',
    source: 'selection',
    layout: ROUND,
    paint: { 'line-color': pal.selectedHalo, 'line-width': width(4, 5), 'line-blur': 1 },
  });
  map.addLayer({ id: 'selected-line', type: 'line', source: 'selection', layout: ROUND, paint: { 'line-width': width(1.5, 2) } });
  map.addSource('cell-sel', { type: 'geojson', data: geo(EMPTY) });
  map.addLayer({ id: 'cell-sel-halo', type: 'line', source: 'cell-sel', paint: { 'line-color': pal.cellSelHalo, 'line-width': 4 } });
  map.addLayer({ id: 'cell-sel-line', type: 'line', source: 'cell-sel', paint: { 'line-color': pal.cellSel, 'line-width': 1.8 } });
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
  set('dept-line', 'line-color', pal.deptLine);
  set('hn-halo', 'line-color', pal.outlineHalo);
  set('hn-shadow', 'line-color', pal.landShadow);
  set('hn-line', 'line-color', pal.outline);
  set('hover-line', 'line-color', pal.hover);
  set('selected-halo', 'line-color', pal.selectedHalo);
  set('cell-sel-halo', 'line-color', pal.cellSelHalo);
  set('cell-sel-line', 'line-color', pal.cellSel);
}

interface OutlineFeature {
  type: 'Feature';
  properties: { id: string };
  geometry: { type: 'LineString'; coordinates: unknown };
}

/** Outlines of the given departments as lines, one per ring. */
export function outlines(boundaries: FeatureCollection<BoundaryProps>, ids: readonly string[]): { type: 'FeatureCollection'; features: OutlineFeature[] } {
  const features = boundaries.features
    .filter((f) => f.properties.level === 'department' && ids.includes(f.properties.id))
    .flatMap((f) =>
      exteriorRings(f.geometry).map((ring): OutlineFeature => ({
        type: 'Feature',
        properties: { id: f.properties.id },
        geometry: { type: 'LineString', coordinates: ring },
      })),
    );
  return { type: 'FeatureCollection', features };
}

/** Line colour that has been drawn up to `progress` (0–1) of its length and is still invisible after it. */
export function traceGradient(color: string, progress: number): Expr {
  const clear = 'rgba(0, 0, 0, 0)';
  if (progress <= 0) return ['step', ['line-progress'], clear, 1, clear];
  if (progress >= 1) return ['step', ['line-progress'], color, 1, color];
  return ['step', ['line-progress'], color, progress, clear];
}
