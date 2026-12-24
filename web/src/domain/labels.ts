/**
 * Department label placement for the map. Labels are interface elements laid over the map (ADR-0005: no map
 * glyph service), so their anchor points and collisions are computed here, in plain geometry.
 */

export type Position = [number, number];
export type Ring = Position[];
/** One polygon: outer ring first, then holes. */
export type PolygonRings = Ring[];

/** Polygons of a GeoJSON Polygon or MultiPolygon geometry; anything else gives an empty list. */
export function polygonsOf(geometry: unknown): PolygonRings[] {
  const g = geometry as { type?: string; coordinates?: unknown } | null;
  if (!g || !Array.isArray(g.coordinates)) return [];
  if (g.type === 'Polygon') return [g.coordinates as PolygonRings];
  if (g.type === 'MultiPolygon') return g.coordinates as PolygonRings[];
  return [];
}

function ringArea(ring: Ring): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const p = ring[i] as Position;
    const q = ring[j] as Position;
    a += (q[0] - p[0]) * (q[1] + p[1]);
  }
  return Math.abs(a) / 2;
}

/** The edges of a polygon as plain numbers, x and y of both ends of each: the search below reads them many times. */
function edgesOf(rings: Ring[]): Float64Array {
  return Float64Array.from(
    rings.flatMap((ring) => ring.flatMap(([x, y], i) => [x, y, ...(ring[(i + ring.length - 1) % ring.length] as Position)])),
  );
}

function inside(x: number, y: number, edges: Float64Array): boolean {
  let hit = false;
  for (let i = 0; i < edges.length; i += 4) {
    const [yi, yj] = [edges[i + 1]!, edges[i + 3]!];
    if (yi > y !== yj > y && x < ((edges[i + 2]! - edges[i]!) * (y - yi)) / (yj - yi) + edges[i]!) hit = !hit;
  }
  return hit;
}

/** Squared distance from a point to the edge that starts at index `i`. */
function edgeDist2(px: number, py: number, edges: Float64Array, i: number): number {
  let x = edges[i]!;
  let y = edges[i + 1]!;
  let dx = edges[i + 2]! - x;
  let dy = edges[i + 3]! - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = edges[i + 2]!;
      y = edges[i + 3]!;
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = px - x;
  dy = py - y;
  return dx * dx + dy * dy;
}

/**
 * Measures how deep points lie in a polygon: the distance to its edge, positive inside and negative outside. A point
 * that lies no deeper than `known` gives -Infinity as soon as one edge shows it; the edge that settled one point is
 * tried first on the next, which usually lies beside it.
 */
function depthMeter(rings: Ring[]): (x: number, y: number, known: number) => number {
  const edges = edgesOf(rings);
  let first = 0;
  return (x, y, known) => {
    // a hair under, so that rounding never turns away a point that is deeper
    const enough = known > 0 ? known * known * (1 - 1e-12) : -1;
    let min = edgeDist2(x, y, edges, first);
    for (let i = 0; i < edges.length && min > enough; i += 4) {
      const d2 = edgeDist2(x, y, edges, i);
      if (d2 < min) {
        min = d2;
        first = i;
      }
    }
    if (min <= enough) return -Infinity;
    const d = Math.sqrt(min);
    return inside(x, y, edges) ? d : -d;
  };
}

/**
 * A point well inside the largest polygon, far from its edges (an approximation of the pole of inaccessibility,
 * by a grid search refined around the best candidate). Longitudes are scaled by cos(latitude) so distances are
 * close to isotropic. Returns [lon, lat]; never a point outside the polygon when the polygon is valid.
 */
export function labelPoint(polygons: PolygonRings[], steps = 24, refinements = 3): Position {
  let best: PolygonRings | null = null;
  let bestArea = -1;
  for (const p of polygons) {
    const outer = p[0];
    if (!outer || outer.length < 4) continue;
    const a = ringArea(outer);
    if (a > bestArea) {
      bestArea = a;
      best = p;
    }
  }
  if (!best) return [0, 0];
  const outer = best[0] as Ring;
  let w = Infinity, s = Infinity, e = -Infinity, n = -Infinity;
  for (const [lon, lat] of outer) {
    w = Math.min(w, lon);
    e = Math.max(e, lon);
    s = Math.min(s, lat);
    n = Math.max(n, lat);
  }
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const depth = depthMeter(best.map((r) => r.map(([lon, lat]) => [lon * k, lat] as Position)));
  let cx = ((w + e) / 2) * k;
  let cy = (s + n) / 2;
  let halfW = ((e - w) / 2) * k;
  let halfH = (n - s) / 2;
  let bx = cx;
  let by = cy;
  let bd = depth(bx, by, -Infinity);
  for (let r = 0; r <= refinements; r++) {
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const x = cx - halfW + (2 * halfW * i) / steps;
        const y = cy - halfH + (2 * halfH * j) / steps;
        const d = depth(x, y, bd);
        if (d > bd) {
          bd = d;
          bx = x;
          by = y;
        }
      }
    }
    cx = bx;
    cy = by;
    halfW /= steps / 4;
    halfH /= steps / 4;
  }
  return [bx / k, by];
}

export interface LabelBox {
  id: string;
  /** centre, in screen pixels */
  x: number;
  y: number;
  w: number;
  h: number;
  /** higher is placed first */
  priority: number;
  /** always shown (e.g. the selected department or a focused label) */
  force?: boolean;
}

/**
 * Greedy collision placement: forced labels first, then by priority; a label is shown only when its box (plus
 * `pad` pixels) does not overlap a label already shown. Returns the ids to show.
 */
export function placeLabels(boxes: readonly LabelBox[], pad = 4): Set<string> {
  const order = [...boxes].sort((a, b) => Number(!!b.force) - Number(!!a.force) || b.priority - a.priority);
  const shown: LabelBox[] = [];
  for (const b of order) {
    const hit = shown.some(
      (o) => Math.abs(o.x - b.x) * 2 < o.w + b.w + pad * 2 && Math.abs(o.y - b.y) * 2 < o.h + b.h + pad * 2,
    );
    if (!hit || b.force) shown.push(b);
  }
  return new Set(shown.map((b) => b.id));
}
