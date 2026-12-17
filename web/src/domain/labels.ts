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

function inside(x: number, y: number, rings: Ring[]): boolean {
  let hit = false;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i] as Position;
      const [xj, yj] = ring[j] as Position;
      if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
    }
  }
  return hit;
}

function segDist2(px: number, py: number, a: Position, b: Position): number {
  let [x, y] = a;
  let dx = b[0] - x;
  let dy = b[1] - y;
  if (dx !== 0 || dy !== 0) {
    const t = ((px - x) * dx + (py - y) * dy) / (dx * dx + dy * dy);
    if (t > 1) {
      x = b[0];
      y = b[1];
    } else if (t > 0) {
      x += dx * t;
      y += dy * t;
    }
  }
  dx = px - x;
  dy = py - y;
  return dx * dx + dy * dy;
}

/** Signed distance to the polygon edge: positive inside, negative outside. */
function signedDistance(x: number, y: number, rings: Ring[]): number {
  let min = Infinity;
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      min = Math.min(min, segDist2(x, y, ring[i] as Position, ring[j] as Position));
    }
  }
  const d = Math.sqrt(min);
  return inside(x, y, rings) ? d : -d;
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
  const rings: Ring[] = best.map((r) => r.map(([lon, lat]) => [lon * k, lat] as Position));
  let cx = ((w + e) / 2) * k;
  let cy = (s + n) / 2;
  let halfW = ((e - w) / 2) * k;
  let halfH = (n - s) / 2;
  let bx = cx;
  let by = cy;
  let bd = signedDistance(bx, by, rings);
  for (let r = 0; r <= refinements; r++) {
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const x = cx - halfW + (2 * halfW * i) / steps;
        const y = cy - halfH + (2 * halfH * j) / steps;
        const d = signedDistance(x, y, rings);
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
