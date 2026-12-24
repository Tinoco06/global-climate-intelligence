import { describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { fakeGl } from '../../__fixtures__/gl';
import { createProgram } from './gpu';
import { GroundPainter, groundFrame, type GroundFrame } from './ground';
import type { MercatorBox } from './surface';

const WORLD: MercatorBox = [0, 0, 1, 1];

/** The four tiles of zoom 1, seen from the south-east; those in `tables` hold nothing of the country. */
function setup(tables: readonly string[]) {
  const buffers = (name: string) => ({ vertexBuffer: { buffer: `${name} vertices`, itemSize: 8 }, indexBuffer: { buffer: `${name} indices` } });
  const mesh = (name: string, triangles: number, isTable: boolean) => ({ ...buffers(name), isTable, segments: { get: () => [{ primitiveLength: triangles }] } });
  const [ground, table] = [mesh('ground', 100, false), mesh('table', 10, true)];
  const tiles = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => ({ tileID: { canonical: { z: 1, x: x!, y: y! }, wrap: 0 } }));
  const getTerrainData = vi.fn(() => ({ texture: {}, u_terrain_matrix: [], u_terrain_unpack: [], u_terrain_dim: 256, u_terrain_exaggeration: 5 }));
  const map = {
    getZoom: () => 1,
    painter: { renderToTexture: { getTexture: ({ tileID: { canonical: { x, y } } }: (typeof tiles)[number]) => ({ texture: `print of ${x},${y}` }) } },
    terrain: {
      tileManager: { getRenderableTiles: () => tiles },
      getTerrainMesh: ({ canonical: { x, y } }: (typeof tiles)[number]['tileID']) => (tables.includes(`${x},${y}`) ? table : ground),
      getTerrainData,
      getSkirtLength: () => 7,
    },
  };
  const depth = ({ x, y }: { x: number; y: number }) => 10 - 4 * y - x;
  const input = { getProjectionData: ({ tileID }: (typeof tiles)[number]) => ({ mainMatrix: [...Array<number>(15).fill(0), depth(tileID.canonical)] }) };
  const frame = (box: MercatorBox | null) => groundFrame(map as unknown as maplibregl.Map, input as unknown as maplibregl.CustomRenderMethodInput, box);
  return { frame, getTerrainData };
}

describe('groundFrame', () => {
  it('draws only the tiles in the box that hold some of the country, and asks for the elevation of no other', () => {
    const { frame, getTerrainData } = setup(['0,0', '1,0']);
    const drawn = frame(WORLD);
    expect(drawn?.tiles.map(({ place }) => place)).toEqual([[0.5, 0.5, 0.5], [0, 0.5, 0.5]]);
    expect(drawn?.mesh).toEqual({ vertices: 'ground vertices', stride: 8, indices: 'ground indices', count: 300 });
    expect(getTerrainData).toHaveBeenCalledTimes(2);
    expect(frame([0, 0.6, 0.4, 1])?.tiles.length).toBe(1);
  });

  it('takes every tile that holds some of the country when it is not asked about a box', () => {
    expect(setup(['0,0']).frame(null)?.tiles.length).toBe(3);
  });

  it('brings what the map has printed on each tile', () => {
    expect(setup(['0,0', '1,0']).frame(WORLD)?.tiles.map(({ print }) => print)).toEqual(['print of 1,1', 'print of 0,1']);
  });

  it('starts with the tile nearest to the camera: what stands behind it is then never coloured', () => {
    expect(setup([]).frame(WORLD)?.tiles.map(({ print }) => print)).toEqual(['print of 1,1', 'print of 0,1', 'print of 1,0', 'print of 0,0']);
  });

  it('has nothing to draw when only the bare table is in view', () => {
    expect(setup(['0,0', '1,0', '0,1', '1,1']).frame(WORLD)).toBeNull();
  });
});

describe('GroundPainter', () => {
  const mesh = (): GroundFrame['mesh'] => ({ vertices: {}, stride: 8, indices: {}, count: 600 });
  const frame = (of: GroundFrame['mesh'], tiles = 2): GroundFrame => ({
    tiles: Array.from({ length: tiles }, (_, i) => ({
      matrix: new Float32Array(16),
      place: [0.25 + i / 8, 0.375, 1 / 8] as const,
      print: { print: i },
      elevation: { texture: { elevation: i }, matrix: new Float32Array(16), unpack: [1, 1, 1, 0], dim: 256, exaggeration: 5 },
    })),
    mesh: of,
    skirt: 7,
  });

  /** A painter on a card where the program has these uniforms only; without a list, all it is asked for. */
  function setup(uniforms?: readonly string[]) {
    const card = fakeGl(uniforms && { getUniformLocation: (_: unknown, name: string) => (uniforms.includes(name) ? name : null) });
    return { card, painter: new GroundPainter(card.gl), program: createProgram(card.gl, 'vertex', 'fragment') };
  }

  it('draws every tile with its own elevation and print, from the origin it is given', () => {
    const { card, painter, program } = setup();
    painter.draw(frame(mesh()), program, [0.25, 0.25]);
    const bound = card.calls.filter(([name]) => name === 'bindTexture').map(([, , texture]) => texture);
    expect(bound).toEqual([{ print: 0 }, { elevation: 0 }, { print: 1 }, { elevation: 1 }]);
    expect(card.calls.filter(([name, at]) => name === 'uniform4f' && at === 'u_place').map(([, , ...place]) => place)).toEqual([
      [0, 0.125, 0.125, 0],
      [0.125, 0.125, 0.125, 0],
    ]);
    expect(card.count('drawElements')).toBe(2);
  });

  it('does not touch the print for a program that does not read it', () => {
    const { card, painter, program } = setup(['u_terrain', 'u_place']);
    painter.draw(frame(mesh()), program);
    expect(card.calls.filter(([name]) => name === 'bindTexture').map(([, , texture]) => texture)).toEqual([{ elevation: 0 }, { elevation: 1 }]);
  });

  it('draws the side of the ground that faces the camera, and leaves neither that rule nor the mesh behind', () => {
    const { card, painter, program } = setup();
    painter.draw(frame(mesh()), program);
    const calls = card.calls.map(([name, ...args]) => [name, ...args].join(' '));
    const drawn = calls.findIndex((c) => c.startsWith('drawElements'));
    expect(calls.slice(0, drawn)).toEqual(expect.arrayContaining(['enable CULL_FACE', 'cullFace BACK', 'frontFace CCW']));
    expect(calls.indexOf('disable CULL_FACE')).toBeGreaterThan(drawn);
    expect(card.calls.at(-1)).toEqual(['bindVertexArray', null]);
  });

  it('keeps the vertex array of a mesh, and makes another only for another mesh', () => {
    const { card, painter, program } = setup();
    const [fine, coarse] = [mesh(), mesh()];
    painter.draw(frame(fine), program);
    painter.draw(frame(fine), program);
    expect(card.count('createVertexArray')).toBe(1);
    painter.draw(frame(coarse), program);
    expect(card.count('createVertexArray')).toBe(2);
    expect(card.count('deleteVertexArray')).toBe(1);
    painter.dispose();
    program.dispose();
    expect(card.alive()).toBe(0);
  });
});
