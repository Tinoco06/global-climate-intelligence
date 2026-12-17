import type { Catalog, CatalogRegion, FeatureCollection, BoundaryProps } from '../types';
import type { ViewId } from '../state';

/** How wide the analysis is: the whole country, one department, or the Dry Corridor demonstration case. */
export type Scope = 'national' | 'department' | 'corridor';

export function scopeOf(view: ViewId, region: string): Scope {
  if (view === 'territory') return 'corridor';
  return region === 'HN' ? 'national' : 'department';
}

/**
 * Departments of the Dry Corridor mode: the demonstration case flagged by the engine (Choluteca and Valle). GCI has
 * no official Dry Corridor boundary, so the mode never draws or computes one.
 */
export function corridorRegions(catalog: Catalog): CatalogRegion[] {
  return catalog.regions.filter((r) => r.level === 'department' && r.demo);
}

export type Bbox = [number, number, number, number];

/** Honduras as shown on first load: the whole country with a little sea around it. */
export const HONDURAS_BOUNDS: Bbox = [-89.4, 12.9, -83.1, 16.6];

/** Map extent: the same as the engine's context window (CONTEXT_BBOX). */
export const MAP_MAX_BOUNDS: Bbox = [-93, 10.5, -79.5, 19.5];

type Pos = [number, number];
function* coords(g: unknown): Generator<Pos> {
  if (Array.isArray(g)) {
    if (typeof g[0] === 'number') yield g as unknown as Pos;
    else for (const x of g) yield* coords(x);
  }
}

/** Bounding box of a region's geometry; Honduras' framing for the country or an unknown id. */
export function regionBounds(boundaries: FeatureCollection<BoundaryProps>, regionId: string): Bbox {
  if (regionId === 'HN') return HONDURAS_BOUNDS;
  const f = boundaries.features.find((x) => x.properties.id === regionId);
  if (!f) return HONDURAS_BOUNDS;
  let w = 180, s = 90, e = -180, n = -90;
  for (const [lon, lat] of coords((f.geometry as { coordinates?: unknown } | null)?.coordinates)) {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  return w > e ? HONDURAS_BOUNDS : [w, s, e, n];
}

export function unionBounds(boxes: readonly Bbox[]): Bbox {
  if (!boxes.length) return HONDURAS_BOUNDS;
  return boxes.reduce<Bbox>(
    (a, b) => [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])],
    [180, 90, -180, -90],
  );
}
