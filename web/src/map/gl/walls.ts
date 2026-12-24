import type { Ring } from '../geometry';

/**
 * Floats per vertex of the walls: mercator x and y, the outward normal, 0 at the table or 1 at the top edge, and the
 * ground's true elevation there in metres.
 */
export const WALL_STRIDE = 6;

/** A ring in mercator coordinates, without repeated points or the closing copy of its first point. */
export type MercatorRing = readonly (readonly [number, number])[];

/** Elevation of the ground in metres at a mercator position. */
export type GroundSampler = (x: number, y: number) => number;

export interface WallGeometry {
  vertices: Float32Array;
  indices: Uint32Array;
  /** mercator bounds of the outline, [minX, minY, maxX, maxY] */
  bounds: [number, number, number, number];
}

/** Web mercator position of [lon, lat]: x east and y south, from 0 to 1 over the world. */
export function toMercator(p: readonly [number, number]): [number, number] {
  const s = Math.sin((p[1] * Math.PI) / 180);
  return [(p[0] + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
}

/** Every ring of an outline in mercator, cleaned, leaving out those too small to hold a wall. */
export function wallRings(rings: readonly Ring[]): MercatorRing[] {
  return rings.map(cleanRing).filter((r) => r.length >= 3);
}

function cleanRing(ring: Ring): [number, number][] {
  const out: [number, number][] = [];
  for (const p of ring) {
    const m = toMercator(p);
    const last = out[out.length - 1];
    if (!last || Math.hypot(m[0] - last[0], m[1] - last[1]) > 1e-12) out.push(m);
  }
  const [first, last] = [out[0], out[out.length - 1]];
  if (out.length > 1 && first && last && Math.hypot(first[0] - last[0], first[1] - last[1]) <= 1e-12) out.pop();
  return out;
}

/** Twice the signed area: positive when the ring turns clockwise on a north-up map (mercator y grows south). */
function signedArea(ring: MercatorRing): number {
  let sum = 0;
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length]!;
    sum += a[0] * b[1] - b[0] * a[1];
  });
  return sum;
}

/** Outward unit normal of each point of a ring: the mean of its two edges' normals, so that the light runs smoothly. */
function outwardNormals(ring: MercatorRing): [number, number][] {
  const sign = signedArea(ring) > 0 ? 1 : -1;
  const edge = (i: number): [number, number] => {
    const a = ring[i]!;
    const b = ring[(i + 1) % ring.length]!;
    const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
    const len = Math.hypot(dx, dy) || 1;
    return [(sign * dy) / len, (-sign * dx) / len];
  };
  return ring.map((_, i) => {
    const [a, b] = [edge((i + ring.length - 1) % ring.length), edge(i)];
    const [x, y] = [a[0] + b[0], a[1] + b[1]];
    const len = Math.hypot(x, y);
    return len > 1e-6 ? [x / len, y / len] : b; // a hairpin: its own edge
  });
}

/**
 * The points a wall stands on, each with its normal: those of the ring, and more between two that are further apart
 * than `stretch`. The normals run evenly from one point of the ring to the next, however many lie in between.
 */
function wallPoints(ring: MercatorRing, stretch: number): (readonly [x: number, y: number, nx: number, ny: number])[] {
  const normals = outwardNormals(ring);
  return ring.flatMap((a, i) => {
    const j = (i + 1) % ring.length;
    const [b, from, to] = [ring[j]!, normals[i]!, normals[j]!];
    const pieces = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / stretch));
    return Array.from({ length: pieces }, (_, k) => {
      const along = (p: number, q: number) => p + ((q - p) * k) / pieces;
      return [along(a[0], b[0]), along(a[1], b[1]), along(from[0], to[0]), along(from[1], to[1])] as const;
    });
  });
}

/**
 * The sides of the 3D model: one vertical wall along every ring, from the table up to the ground, whose true elevation
 * at each point `ground` gives (the shader adds the model's base and the exaggeration). Two vertices per point, two
 * triangles per edge; an edge longer than `stretch` (mercator units) is divided, so that its top follows the ground.
 */
export function wallGeometry(cleaned: readonly MercatorRing[], ground: GroundSampler, stretch = Infinity): WallGeometry {
  const walls = cleaned.map((ring) => wallPoints(ring, stretch));
  const points = walls.reduce((n, w) => n + w.length, 0);
  const vertices = new Float32Array(points * 2 * WALL_STRIDE);
  const indices = new Uint32Array(points * 6);
  const bounds: [number, number, number, number] = [Infinity, Infinity, -Infinity, -Infinity];
  let [v, k, base] = [0, 0, 0];
  for (const wall of walls) {
    wall.forEach(([x, y, nx, ny], i) => {
      const metres = Math.max(0, ground(x, y));
      for (const top of [0, 1]) vertices.set([x, y, nx, ny, top, metres], (v++) * WALL_STRIDE);
      bounds[0] = Math.min(bounds[0], x);
      bounds[1] = Math.min(bounds[1], y);
      bounds[2] = Math.max(bounds[2], x);
      bounds[3] = Math.max(bounds[3], y);
      const [bi, ti] = [base + 2 * i, base + 2 * i + 1];
      const j = (i + 1) % wall.length;
      const [bj, tj] = [base + 2 * j, base + 2 * j + 1];
      indices.set([bi, bj, tj, bi, tj, ti], k);
      k += 6;
    });
    base += wall.length * 2;
  }
  return { vertices, indices, bounds };
}

/**
 * The camera position of a view-projection matrix (column-major, as WebGL takes it): the point the matrix sends to
 * infinity straight ahead, found by solving M·X = (0, 0, 1, 0). Null when the matrix has no such point.
 */
export function eyeOf(m: ArrayLike<number>): [number, number, number] | null {
  const rows = [0, 1, 2, 3].map((r) => [m[r]!, m[4 + r]!, m[8 + r]!, m[12 + r]!, r === 2 ? 1 : 0]);
  for (let c = 0; c < 4; c++) {
    let pivot = c;
    for (let r = c + 1; r < 4; r++) if (Math.abs(rows[r]![c]!) > Math.abs(rows[pivot]![c]!)) pivot = r;
    if (Math.abs(rows[pivot]![c]!) < 1e-300) return null;
    [rows[c], rows[pivot]] = [rows[pivot]!, rows[c]!];
    const row = rows[c]!;
    for (let r = 0; r < 4; r++) {
      if (r === c) continue;
      const f = rows[r]![c]! / row[c]!;
      rows[r] = rows[r]!.map((value, i) => value - f * row[i]!);
    }
  }
  const x = rows.map((row, i) => row[4]! / row[i]!);
  const w = x[3]!;
  if (!Number.isFinite(w) || Math.abs(w) < 1e-300) return null;
  return [x[0]! / w, x[1]! / w, x[2]! / w];
}
