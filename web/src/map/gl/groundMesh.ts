import type * as maplibregl from 'maplibre-gl';
import { shapeTouches, tilePlace, type CanonicalTile } from './surface';
import type { MercatorRing } from './walls';

/**
 * The meshes the 3D ground is drawn with. MapLibre draws every tile as the same regular grid, whose corners fall
 * between the elevation samples: fine enough for the steep sides of the model, it costs millions of triangles in every
 * frame, most of them on the flat table around it. Here the corners lie on the samples themselves, which gives all the
 * elevation there is with under a third of the triangles, and the bare table is two triangles.
 *
 * Written against the pinned version of MapLibre, like ground.ts (maplibre.test.ts fails when that changes).
 */

type Terrain = NonNullable<maplibregl.Map['terrain']>;
type Mesh = ReturnType<Terrain['getTerrainMesh']>;

export interface GroundMesh extends Mesh {
  /** no part of the country is in these tiles */
  isTable: boolean;
}

/** Side of a tile in the units of MapLibre's meshes. */
export const EXTENT = 8192;
/** Elevation samples along the side of a tile: it reads an elevation tile of the zoom below, 256 samples for two tiles. */
const SAMPLES = 128;
/** How far beyond the border the model's sides may reach, in elevation samples. */
const REACH = 2;

/** Grid lines of the ground: one through every elevation sample, and the tile's edges. */
export const SAMPLE_LINES: readonly number[] = [0, ...Array.from({ length: SAMPLES }, (_, i) => ((i + 0.5) * EXTENT) / SAMPLES), EXTENT];
/** Grid lines of the ground for a device that cannot do more: one through every other sample, and the last. */
export const COARSE_LINES: readonly number[] = SAMPLE_LINES.filter((_, i, all) => i % 2 === 1 || i === 0 || i >= all.length - 2);
/** Grid lines of the bare table: the tile's edges. */
export const TABLE_LINES: readonly number[] = [0, EXTENT];

/** Numbers per vertex: its place in the tile, whether it is the foot of a skirt (0 or 1), and one unused. */
const STRIDE = 4;

/**
 * A tile over the given grid lines, in MapLibre's terms: triangles counter-clockwise as seen from above, and around
 * the tile a skirt that hangs from its edge and closes the gaps to tiles of another zoom. The rows start in the south:
 * with the north up those are the nearest, and what they hide is then not coloured first.
 */
export function gridMesh(lines: readonly number[]): { vertices: Int16Array<ArrayBuffer>; indices: Uint16Array<ArrayBuffer> } {
  const n = lines.length;
  const vertices = lines.flatMap((y) => lines.flatMap((x) => [x, y, 0, 0]));
  const indices: number[] = [];
  for (let y = n - 2; y >= 0; y--) {
    for (let x = 0; x < n - 1; x++) {
      const [above, below] = [y * n + x, (y + 1) * n + x];
      indices.push(above, below, below + 1, above, below + 1, above + 1);
    }
  }
  const skirt = (edge: (i: number) => number, turned: boolean): void => {
    const foot = vertices.length / STRIDE;
    for (let i = 0; i < n; i++) vertices.push(vertices[edge(i) * STRIDE]!, vertices[edge(i) * STRIDE + 1]!, 1, 0);
    for (let i = 0; i < n - 1; i++) {
      const [a, b, c, d] = [edge(i), edge(i + 1), foot + i, foot + i + 1];
      indices.push(...(turned ? [a, d, c, a, b, d] : [a, c, d, a, d, b]));
    }
  };
  skirt((i) => i, true); // north
  skirt((i) => (n - 1) * n + i, false); // south
  skirt((i) => i * n, false); // west
  skirt((i) => i * n + n - 1, true); // east
  return { vertices: Int16Array.from(vertices), indices: Uint16Array.from(indices) };
}

/** Terrains whose country someone else draws in the frame under way. */
const claimed = new WeakSet<Terrain>();
const NOTHING = { get: () => [] };

/**
 * Keep MapLibre from drawing the tiles that hold some of the country: the caller draws them all, before the frame is
 * over, and gives them back.
 */
export function claimGround(terrain: Terrain): void {
  claimed.add(terrain);
}

export function releaseGround(terrain: Terrain): void {
  claimed.delete(terrain);
}

/** The scale model as its meshes need it. */
export interface GroundModel {
  /** the outline of the country, whose ground alone is raised */
  country: readonly MercatorRing[];
  /** samples along one of its elevation tiles */
  side: number;
  /** follow every elevation sample, or every other one */
  fine: boolean;
}

/** Have a terrain draw its tiles with these meshes, from the next frame on. */
export function layGround(terrain: Terrain, { country, side, fine }: GroundModel): void {
  const mesh = (name: string, lines: readonly number[], isTable: boolean): Mesh =>
    // in the terrain's own store: it frees them with everything else it has made
    (terrain._meshCache[name] ??= upload(terrain, gridMesh(lines), isTable));
  const known = new Map<string, boolean>();
  const isTable = ({ z, x, y }: CanonicalTile, zoom: number): boolean => {
    const key = `${z}/${x}/${y}/${zoom}`;
    let table = known.get(key);
    if (table === undefined) {
      const [left, top, size] = tilePlace({ z, x, y });
      const room = REACH / (side * 2 ** zoom);
      table = !shapeTouches(country, [left - room, top - room, left + size + room, top + size + room]);
      known.set(key, table);
    }
    return table;
  };
  terrain.getTerrainMesh = (tileID) => {
    // while a tile loads, a coarser one stands in for it, and its wider samples spread the model's sides further
    const zoom = terrain.tileManager.getSourceTile(tileID, true)?.tileID.canonical.z ?? tileID.canonical.z - 1;
    if (isTable(tileID.canonical, zoom)) return mesh('table', TABLE_LINES, true);
    const ground = fine ? mesh('ground', SAMPLE_LINES, false) : mesh('ground-coarse', COARSE_LINES, false);
    return claimed.has(terrain) ? ({ ...ground, segments: NOTHING } as unknown as Mesh) : ground;
  };
}

/** The mesh in the graphics card, made through MapLibre, which keeps count of what is bound. */
function upload(terrain: Terrain, { vertices, indices }: ReturnType<typeof gridMesh>, isTable: boolean): GroundMesh {
  const { context } = terrain.painter;
  const array = ({ buffer, byteLength }: Int16Array | Uint16Array, bytesPerElement: number) =>
    ({ arrayBuffer: buffer, bytesPerElement, length: byteLength / bytesPerElement, freeBufferAfterUpload: () => undefined }) as never;
  const vertexBuffer = context.createVertexBuffer(array(vertices, STRIDE * 2), [{ name: 'a_pos3d', type: 'Int16', components: 3, offset: 0 }]);
  const indexBuffer = context.createIndexBuffer(array(indices, 6));
  const segment = { vertexOffset: 0, primitiveOffset: 0, vertexLength: vertices.length / STRIDE, primitiveLength: indices.length / 3, vaos: {}, sortKey: 0 };
  const segments = {
    get: () => [segment],
    destroy: () => Object.values<{ destroy: () => void }>(segment.vaos).forEach((vao) => vao.destroy()),
  };
  const destroy = (): void => [vertexBuffer, indexBuffer, segments].forEach((part) => part.destroy());
  return { vertexBuffer, indexBuffer, segments, isTable, destroy } as unknown as GroundMesh;
}
