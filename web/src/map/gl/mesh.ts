import earcut from 'earcut';

/**
 * The country polygon as triangles in Web Mercator (0–1). Drawing the data through this mesh clips it to the exact
 * vector boundary: the grid's own edges never shape the border.
 */

export interface Mesh {
  /** x, y pairs in normalised Web Mercator */
  positions: Float32Array;
  indices: Uint32Array;
}

type Ring = readonly (readonly [number, number])[];
type Polygon = readonly Ring[];

export const mercatorX = (lon: number): number => (180 + lon) / 360;
export const mercatorY = (lat: number): number => (1 - Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)) / Math.PI) / 2;
/** Inverse of mercatorY, the same formula the shader uses. */
export const latitudeOf = (y: number): number => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** Every polygon of a GeoJSON Polygon or MultiPolygon, with its holes; none for anything else. */
function polygonsIn(geometry: unknown): Polygon[] {
  if (!geometry || typeof geometry !== 'object') return [];
  const g = geometry as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(g.coordinates)) return [];
  if (g.type === 'Polygon') return [g.coordinates as Polygon];
  if (g.type === 'MultiPolygon') return g.coordinates as Polygon[];
  return [];
}

export function triangulate(geometries: readonly unknown[]): Mesh {
  const positions: number[] = [];
  const indices: number[] = [];
  for (const polygon of geometries.flatMap(polygonsIn)) {
    const base = positions.length / 2;
    const flat: number[] = [];
    const holes: number[] = [];
    polygon.forEach((ring, r) => {
      if (r > 0) holes.push(flat.length / 2);
      // GeoJSON repeats the first position at the end; the triangulation does not need it.
      const last = ring.length - 1;
      const closed = last > 0 && ring[0]![0] === ring[last]![0] && ring[0]![1] === ring[last]![1];
      for (let i = 0; i < (closed ? last : ring.length); i++) flat.push(mercatorX(ring[i]![0]), mercatorY(ring[i]![1]));
    });
    const tri = earcut(flat, holes.length ? holes : undefined);
    for (const v of flat) positions.push(v);
    for (const i of tri) indices.push(base + i);
  }
  if (!indices.length) throw new Error('The boundary has no polygon to draw');
  return { positions: Float32Array.from(positions), indices: Uint32Array.from(indices) };
}

/** Area of the mesh in mercator units², for checks. */
export function meshArea({ positions: p, indices: t }: Mesh): number {
  let area = 0;
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i]! * 2, t[i + 1]! * 2, t[i + 2]! * 2];
    area += Math.abs((p[b]! - p[a]!) * (p[c + 1]! - p[a + 1]!) - (p[c]! - p[a]!) * (p[b + 1]! - p[a + 1]!)) / 2;
  }
  return area;
}
