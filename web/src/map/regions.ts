import { polygonsOf, type PolygonRings } from '../domain/labels';
import type { BoundaryProps, FeatureCollection } from '../types';

/**
 * Which department holds a position, answered from the boundary itself instead of asking the renderer. Fast enough
 * to run on every pointer move and exact at every zoom.
 */

interface Region {
  id: string;
  polygons: PolygonRings[];
  box: [number, number, number, number];
}

export type RegionFinder = (lon: number, lat: number) => string | null;

function boxOf(polygons: readonly PolygonRings[]): Region['box'] {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const polygon of polygons) {
    for (const [lon, lat] of polygon[0] ?? []) {
      w = Math.min(w, lon);
      e = Math.max(e, lon);
      s = Math.min(s, lat);
      n = Math.max(n, lat);
    }
  }
  return [w, s, e, n];
}

/** Even-odd rule over every ring, so holes are outside. */
function contains(polygon: PolygonRings, lon: number, lat: number): boolean {
  let hit = false;
  for (const ring of polygon) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[i]!;
      const b = ring[j]!;
      if (a[1] > lat !== b[1] > lat && lon < ((b[0] - a[0]) * (lat - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
    }
  }
  return hit;
}

export function regionFinder(boundaries: FeatureCollection<BoundaryProps>): RegionFinder {
  const regions: Region[] = boundaries.features
    .filter((f) => f.properties.level === 'department')
    .map((f) => {
      const polygons = polygonsOf(f.geometry);
      return { id: f.properties.id, polygons, box: boxOf(polygons) };
    });
  return (lon, lat) => {
    for (const r of regions) {
      const [w, s, e, n] = r.box;
      if (lon < w || lon > e || lat < s || lat > n) continue;
      if (r.polygons.some((p) => contains(p, lon, lat))) return r.id;
    }
    return null;
  };
}
