import type * as maplibregl from 'maplibre-gl';
import type { Legend, LoadedPackage, OutlookVar, ProductId } from '../types';
import { OUTLOOK_SOURCES } from '../types';
import { classColors, NO_FORECAST } from '../domain/outlook';
import { MAP_MAX_BOUNDS } from '../domain/scope';
import type { MapPalette } from './palette';
import { exteriorRings, graticule, outsideVeil } from './geometry';

/**
 * The map style is built from local GeoJSON only: no tiles, glyphs, sprites or symbol layers (ADR-0005).
 * Expressions are plain arrays; MapLibre does not export their type, so they are cast at the call boundary.
 */
type Expr = unknown[];
const x = (e: Expr): never => e as never;
/** GeoJSON data handed to a source (already verified and typed by the loader). */
const geo = (data: unknown): never => data as never;

/** Two buffers per product: the date on screen and the next one, cross-faded by opacity (feature-state 'a'/'b'). */
export type Buffer = 'a' | 'b';
export const BUFFERS: readonly Buffer[] = ['a', 'b'];

export const cellLayer = (p: ProductId, b: Buffer) => `cells-${p}-${b}`;
export const cellSource = (p: ProductId) => `cells-${p}`;
export const outlookLayer = (s: string) => `ol-${s}`;

export const DEPT_FILTER: Expr = ['==', ['get', 'level'], 'department'];
export const NONE_FILTER: Expr = ['==', ['get', 'id'], '__none__'];

/** Colour of a cell from the engine class index stored in feature-state `key`; no-data colour otherwise. */
export function cellColorExpr(legend: Legend, key: Buffer): Expr {
  const e: Expr = ['match', ['coalesce', ['feature-state', key], -1]];
  legend.classes.forEach((c, i) => e.push(i, c.color));
  e.push(legend.no_data_color);
  return e;
}

/** Colour of an outlook cell from its class (feature-state 'k'). */
export function outlookColorExpr(variable: OutlookVar): Expr {
  const e: Expr = ['match', ['coalesce', ['feature-state', 'k'], -1]];
  classColors(variable).forEach((c, i) => e.push(i, c));
  e.push(NO_FORECAST);
  return e;
}

export function idFilter(ids: readonly string[]): Expr {
  return ids.length ? ['in', ['get', 'id'], ['literal', [...ids]]] : NONE_FILTER;
}

export function maskFilter(keep: readonly string[]): Expr {
  return ['all', DEPT_FILTER, ['!', ['in', ['get', 'id'], ['literal', [...keep]]]]];
}

interface BuildOptions {
  pkg: LoadedPackage;
  palette: MapPalette;
  /** products with cell layers in this map */
  products: readonly ProductId[];
  /** add the seasonal-outlook layers (main map only) */
  outlook: boolean;
  /** add picking, hover and selection layers (main map only) */
  interactive: boolean;
  fadeMs: number;
}

/** Add every source and layer, bottom to top. */
export function buildStyle(map: maplibregl.Map, o: BuildOptions): void {
  const { pkg, palette: pal } = o;
  const country = pkg.boundaries.features.filter((f) => f.properties.level === 'country').flatMap((f) => exteriorRings(f.geometry));

  map.addSource('boundaries', { type: 'geojson', data: geo(pkg.boundaries) });
  map.addLayer({
    id: 'hn-land',
    type: 'fill',
    source: 'boundaries',
    filter: x(['==', ['get', 'level'], 'country']),
    paint: { 'fill-color': pal.land },
  });

  for (const p of o.products) {
    map.addSource(cellSource(p), { type: 'geojson', data: geo(pkg.cells[p]) });
    for (const b of BUFFERS) {
      map.addLayer({
        id: cellLayer(p, b),
        type: 'fill',
        source: cellSource(p),
        layout: { visibility: 'none' },
        paint: {
          'fill-color': x(cellColorExpr(pkg.catalog.legend, b)),
          'fill-opacity': 0,
          'fill-opacity-transition': { duration: o.fadeMs, delay: 0 },
          'fill-antialias': false,
        },
      });
    }
  }

  if (o.outlook) {
    for (const s of OUTLOOK_SOURCES) {
      const fc = pkg.outlook?.cells[s];
      if (!fc) continue;
      map.addSource(outlookLayer(s), { type: 'geojson', data: geo(fc) });
      map.addLayer({
        id: outlookLayer(s),
        type: 'fill',
        source: outlookLayer(s),
        layout: { visibility: 'none' },
        paint: { 'fill-color': NO_FORECAST, 'fill-opacity': 0.94, 'fill-outline-color': pal.outlookGrid },
      });
    }
  }

  // The analysis is for Honduras only: whatever a border cell or a 1° outlook cell shows beyond the country is
  // covered by the ocean colour. The graticule (stopped at the border) and the neighbouring countries are drawn
  // above that veil, so the geography outside stays legible and nothing outside carries data colour.
  map.addSource('outside', { type: 'geojson', data: geo(outsideVeil(MAP_MAX_BOUNDS, country)) });
  map.addLayer({ id: 'outside-veil', type: 'fill', source: 'outside', paint: { 'fill-color': pal.ocean, 'fill-antialias': false } });
  map.addSource('graticule', { type: 'geojson', data: geo(graticule(MAP_MAX_BOUNDS, 1, country)) });
  map.addLayer({ id: 'graticule', type: 'line', source: 'graticule', paint: { 'line-color': pal.graticule, 'line-width': 1 } });
  if (pkg.context) {
    map.addSource('context', { type: 'geojson', data: geo(pkg.context) });
    map.addLayer({ id: 'context-fill', type: 'fill', source: 'context', paint: { 'fill-color': pal.context, 'fill-antialias': true } });
    map.addLayer({
      id: 'context-line',
      type: 'line',
      source: 'context',
      layout: { 'line-join': 'round' },
      paint: { 'line-color': pal.contextLine, 'line-width': 0.8 },
    });
  }

  if (o.interactive) {
    map.addLayer({
      id: 'dept-fill',
      type: 'fill',
      source: 'boundaries',
      filter: x(DEPT_FILTER),
      paint: { 'fill-color': '#000000', 'fill-opacity': 0.003 },
    });
    map.addLayer({
      id: 'focus-mask',
      type: 'fill',
      source: 'boundaries',
      filter: x(NONE_FILTER),
      paint: { 'fill-color': pal.mask, 'fill-opacity': 1 },
    });
  }

  map.addLayer({
    id: 'dept-line',
    type: 'line',
    source: 'boundaries',
    filter: x(DEPT_FILTER),
    layout: { 'line-join': 'round' },
    paint: { 'line-color': pal.deptLine, 'line-width': x(['interpolate', ['linear'], ['zoom'], 5, 0.7, 9, 1.6]) },
  });
  map.addLayer({
    id: 'hn-glow',
    type: 'line',
    source: 'boundaries',
    filter: x(['==', ['get', 'level'], 'country']),
    layout: { 'line-join': 'round' },
    paint: { 'line-color': pal.outlineGlow, 'line-width': 7, 'line-blur': 5 },
  });
  map.addLayer({
    id: 'hn-line',
    type: 'line',
    source: 'boundaries',
    filter: x(['==', ['get', 'level'], 'country']),
    layout: { 'line-join': 'round' },
    paint: { 'line-color': pal.outline, 'line-width': 1.4 },
  });

  if (o.interactive) {
    map.addLayer({
      id: 'hover-line',
      type: 'line',
      source: 'boundaries',
      filter: x(NONE_FILTER),
      layout: { 'line-join': 'round' },
      paint: { 'line-color': pal.hover, 'line-width': 1.6, 'line-opacity': 0.85 },
    });
    map.addLayer({
      id: 'selected-halo',
      type: 'line',
      source: 'boundaries',
      filter: x(NONE_FILTER),
      layout: { 'line-join': 'round' },
      paint: { 'line-color': pal.selectedHalo, 'line-width': 5.5 },
    });
    map.addLayer({
      id: 'selected-line',
      type: 'line',
      source: 'boundaries',
      filter: x(NONE_FILTER),
      layout: { 'line-join': 'round' },
      paint: { 'line-color': pal.selected, 'line-width': 2.4 },
    });
    map.addSource('cell-sel', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: 'cell-sel-halo', type: 'line', source: 'cell-sel', paint: { 'line-color': pal.cellSelHalo, 'line-width': 4 } });
    map.addLayer({ id: 'cell-sel-line', type: 'line', source: 'cell-sel', paint: { 'line-color': pal.cellSel, 'line-width': 1.8 } });
  }
}

/** Re-colour the geography for a theme. Data colours never change. */
export function applyPalette(map: maplibregl.Map, pal: MapPalette): void {
  const set = (layer: string, prop: 'background-color' | 'line-color' | 'fill-color' | 'fill-outline-color', value: string) => {
    if (map.getLayer(layer)) map.setPaintProperty(layer, prop, value);
  };
  set('bg', 'background-color', pal.ocean);
  set('outside-veil', 'fill-color', pal.ocean);
  set('graticule', 'line-color', pal.graticule);
  set('context-fill', 'fill-color', pal.context);
  set('context-line', 'line-color', pal.contextLine);
  set('hn-land', 'fill-color', pal.land);
  set('focus-mask', 'fill-color', pal.mask);
  set('dept-line', 'line-color', pal.deptLine);
  set('hn-glow', 'line-color', pal.outlineGlow);
  set('hn-line', 'line-color', pal.outline);
  set('hover-line', 'line-color', pal.hover);
  set('selected-halo', 'line-color', pal.selectedHalo);
  set('selected-line', 'line-color', pal.selected);
  set('cell-sel-halo', 'line-color', pal.cellSelHalo);
  set('cell-sel-line', 'line-color', pal.cellSel);
  for (const s of OUTLOOK_SOURCES) set(outlookLayer(s), 'fill-outline-color', pal.outlookGrid);
}

/** The base style: one background layer, nothing external. */
export function baseStyle(pal: MapPalette): maplibregl.StyleSpecification {
  return {
    version: 8,
    sources: {},
    layers: [{ id: 'bg', type: 'background', paint: { 'background-color': pal.ocean } }],
  };
}

/**
 * Write the engine classes of one date into a product's buffer and cross-fade to it. The buffer that was on
 * screen fades out. Classes come from the engine (unrounded values); -1 is no data and is never drawn as 0.
 */
export class CellBuffers {
  private active: Partial<Record<ProductId, Buffer>> = {};
  private shown: Partial<Record<ProductId, string>> = {};

  constructor(
    private readonly map: maplibregl.Map,
    private fadeMs: number,
  ) {}

  /** Show `classes` for `key` (product and date). Returns false when that key is already on screen. */
  show(p: ProductId, key: string, classes: Int8Array, opacity: number, fade: boolean): boolean {
    const cur = this.active[p];
    if (cur && this.shown[p] === key) return false;
    const next: Buffer = cur === 'a' ? 'b' : 'a';
    const src = cellSource(p);
    for (let i = 0; i < classes.length; i++) this.map.setFeatureState({ source: src, id: i }, { [next]: classes[i] });
    const ms = fade ? this.fadeMs : 0;
    for (const b of BUFFERS) this.map.setPaintProperty(cellLayer(p, b), 'fill-opacity-transition', { duration: ms, delay: 0 });
    this.map.setPaintProperty(cellLayer(p, next), 'fill-opacity', opacity);
    if (cur) this.map.setPaintProperty(cellLayer(p, cur), 'fill-opacity', 0);
    this.active[p] = next;
    this.shown[p] = key;
    return true;
  }

  /** Make a product's layers visible (or not). Hidden products keep their state for a quick return. */
  setVisible(p: ProductId, visible: boolean): void {
    for (const b of BUFFERS) this.map.setLayoutProperty(cellLayer(p, b), 'visibility', visible ? 'visible' : 'none');
  }

  /** Data opacity chosen by the reader; applied at once, without a fade. */
  setOpacity(p: ProductId, opacity: number): void {
    const cur = this.active[p];
    if (!cur) return;
    this.map.setPaintProperty(cellLayer(p, cur), 'fill-opacity-transition', { duration: 0, delay: 0 });
    this.map.setPaintProperty(cellLayer(p, cur), 'fill-opacity', opacity);
  }

  setFadeMs(ms: number): void {
    this.fadeMs = ms;
  }
}
