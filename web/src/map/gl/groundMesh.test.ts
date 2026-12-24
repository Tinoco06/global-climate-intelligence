import { describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { claimGround, COARSE_LINES, EXTENT, gridMesh, layGround, releaseGround, SAMPLE_LINES, TABLE_LINES, type GroundMesh } from './groundMesh';

type Terrain = NonNullable<maplibregl.Map['terrain']>;

/** The triangles of a mesh, as positions. */
function triangles({ vertices, indices }: ReturnType<typeof gridMesh>) {
  const at = (i: number) => [vertices[i * 4]!, vertices[i * 4 + 1]!, vertices[i * 4 + 2]!] as const;
  return Array.from({ length: indices.length / 3 }, (_, t) => [at(indices[t * 3]!), at(indices[t * 3 + 1]!), at(indices[t * 3 + 2]!)] as const);
}
const doubleArea = ([a, b, c]: ReturnType<typeof triangles>[number]) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const isSkirt = (t: ReturnType<typeof triangles>[number]) => t.some(([, , z]) => z === 1);

describe('gridMesh', () => {
  for (const [name, lines] of [['the ground', SAMPLE_LINES], ['the coarse ground', COARSE_LINES], ['the table', TABLE_LINES]] as const) {
    it(`covers the whole tile once, facing up, for ${name}`, () => {
      const top = triangles(gridMesh(lines)).filter((t) => !isSkirt(t));
      expect(top.length).toBe(2 * (lines.length - 1) ** 2);
      expect(top.every((t) => doubleArea(t) < 0)).toBe(true); // y points down: seen from above, counter-clockwise
      expect(top.reduce((sum, t) => sum - doubleArea(t), 0)).toBe(2 * EXTENT ** 2);
    });

    it(`hangs a skirt from every edge, for ${name}`, () => {
      const skirt = triangles(gridMesh(lines)).filter(isSkirt);
      expect(skirt.length).toBe(4 * 2 * (lines.length - 1));
      // each triangle stands on one edge of the tile
      const edges = skirt.map((t) => ['x0', 'x1', 'y0', 'y1'].filter((_, i) => t.every((p) => p[i >> 1] === (i % 2) * EXTENT)));
      expect(edges.every((e) => e.length === 1)).toBe(true);
      expect(new Set(edges.flat()).size).toBe(4);
    });
  }

  it('faces every skirt outwards', () => {
    // seen from outside the tile, with the skirt hanging down, its corners run counter-clockwise
    for (const t of triangles(gridMesh(TABLE_LINES)).filter(isSkirt)) {
      const [a, b, c] = t.map(([x, y, z]) => [x, -y, z === 1 ? -EXTENT : 0] as const) as [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]];
      const [u, v] = [b.map((n, i) => n - a[i]!), c.map((n, i) => n - a[i]!)] as [number[], number[]];
      const normal = [u[1]! * v[2]! - u[2]! * v[1]!, u[2]! * v[0]! - u[0]! * v[2]!];
      const out = [(a[0] + b[0] + c[0]) / 3 - EXTENT / 2, (a[1] + b[1] + c[1]) / 3 + EXTENT / 2];
      expect(normal[0]! * out[0]! + normal[1]! * out[1]!).toBeGreaterThan(0);
    }
  });

  it('starts in the south, which is nearest to the camera while the north is up', () => {
    const top = triangles(gridMesh(SAMPLE_LINES)).filter((t) => !isSkirt(t));
    const south = top.map((t) => Math.max(...t.map(([, y]) => y)));
    expect(south[0]).toBe(EXTENT);
    expect(south.every((y, i) => i === 0 || y <= south[i - 1]!)).toBe(true);
  });

  it('has a line through every elevation sample of a tile, and fits 16-bit indices', () => {
    const inner = SAMPLE_LINES.slice(1, -1);
    expect(inner.length).toBe(128);
    // MapLibre reads the elevation at `position · samples + 1.5` texels: whole numbers are the samples themselves
    expect(inner.every((line) => Number.isInteger((line / EXTENT) * 128 + 1.5))).toBe(true);
    expect(gridMesh(SAMPLE_LINES).vertices.length / 4).toBeLessThan(65536);
  });

  it('keeps every other sample on the coarse ground: they are whole samples too, never further than two apart', () => {
    expect(COARSE_LINES.every((line) => SAMPLE_LINES.includes(line))).toBe(true);
    expect(COARSE_LINES.length).toBe(SAMPLE_LINES.length / 2 + 2);
    const gaps = COARSE_LINES.slice(1).map((line, i) => ((line - COARSE_LINES[i]!) / EXTENT) * 128);
    expect(Math.max(...gaps)).toBe(2);
  });
});

describe('layGround', () => {
  /** A square country over the middle of the world: from 0.4 to 0.6 in both directions. */
  const country = [[[0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6]]] as never;

  function setup(demZoom: number | null = null, fine = true) {
    const buffer = (array: { length: number }) => ({ buffer: {}, itemSize: 8, length: array.length, destroy: vi.fn() });
    const context = { createVertexBuffer: vi.fn(buffer), createIndexBuffer: vi.fn(buffer) };
    const terrain = {
      _meshCache: {} as Record<string, { destroy: () => void }>,
      painter: { context },
      tileManager: { getSourceTile: () => (demZoom === null ? undefined : { tileID: { canonical: { z: demZoom } } }) },
      getTerrainMesh: vi.fn(),
    };
    layGround(terrain as unknown as Terrain, { country, side: 256, fine });
    const mesh = (z: number, x: number, y: number) =>
      terrain.getTerrainMesh({ canonical: { z, x, y }, overscaledZ: z, wrap: 0 }, false) as unknown as GroundMesh;
    return { terrain, context, mesh };
  }

  it('draws a tile without the country as a bare table, and the others with all their elevation', () => {
    const { mesh } = setup();
    expect(mesh(3, 0, 0).isTable).toBe(true);
    expect(mesh(3, 3, 3).isTable).toBe(false); // across the border
    expect(mesh(5, 16, 16).isTable).toBe(false); // well inside it
    const cells = (m: GroundMesh) => m.segments.get()[0]!.primitiveLength;
    expect(cells(mesh(3, 0, 0))).toBe(10);
    expect(cells(mesh(3, 3, 3))).toBe(2 * 129 ** 2 + 8 * 129);
  });

  it('draws the country with a quarter of the triangles where the device cannot do more', () => {
    const [fine, coarse] = [setup().mesh(3, 3, 3), setup(null, false).mesh(3, 3, 3)].map((m) => m.segments.get()[0]!.primitiveLength);
    expect(coarse).toBeLessThan(fine! * 0.27);
  });

  it('changes over to the other ground when it is laid again', () => {
    const { terrain, mesh } = setup();
    const fine = mesh(3, 3, 3);
    layGround(terrain as unknown as Terrain, { country, side: 256, fine: false });
    expect(mesh(3, 3, 3).segments.get()[0]!.primitiveLength).toBeLessThan(fine.segments.get()[0]!.primitiveLength);
  });

  it('makes each mesh once and leaves both to the terrain, which frees them', () => {
    const { terrain, context, mesh } = setup();
    expect(mesh(3, 3, 3)).toBe(mesh(3, 4, 4));
    expect(mesh(3, 0, 0)).toBe(mesh(3, 7, 7));
    expect(context.createVertexBuffer).toHaveBeenCalledTimes(2);
    const made = Object.values(terrain._meshCache);
    expect(made.length).toBe(2);
    made.forEach((m) => m.destroy());
    const buffers = [context.createVertexBuffer, context.createIndexBuffer].flatMap(({ mock }) => mock.results);
    expect(buffers.length).toBe(4);
    for (const { value } of buffers) expect((value as { destroy: () => void }).destroy).toHaveBeenCalledTimes(1);
  });

  it('gives nothing to draw where the country is while someone else draws it, and everything again afterwards', () => {
    const { terrain, mesh } = setup();
    const [ground, table] = [mesh(3, 3, 3), mesh(3, 0, 0)];
    claimGround(terrain as unknown as Terrain);
    expect(mesh(3, 3, 3).segments.get()).toEqual([]);
    expect(mesh(3, 3, 3).isTable).toBe(false);
    expect(mesh(3, 0, 0)).toBe(table);
    expect(setup().mesh(3, 3, 3).segments.get().length).toBe(1); // another terrain has nothing to do with it
    releaseGround(terrain as unknown as Terrain);
    expect(mesh(3, 3, 3)).toBe(ground);
    expect(ground.segments.get().length).toBe(1);
  });

  it('keeps away from the border by the width of the samples in use: a coarse tile spreads the sides further', () => {
    // its right edge is at 0.375, 0.025 from the country: six samples of an elevation tile of zoom 0
    expect(setup(5).mesh(3, 2, 3).isTable).toBe(true);
    expect(setup(0).mesh(3, 2, 3).isTable).toBe(true);
    // its right edge is at 0.3984, 0.0016 from it: less than one sample of zoom 1, many of zoom 6
    expect(setup(6).mesh(7, 50, 60).isTable).toBe(true);
    expect(setup(1).mesh(7, 50, 60).isTable).toBe(false);
  });
});
