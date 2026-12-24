import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { ClimateLayer, type Look } from './ClimateLayer';
import type { GroundFrame } from './ground';
import { layGround } from './groundMesh';

/** No graphics card here: what would reach it is only written down. */
const gpu = vi.hoisted(() => ({ prepareSurface: vi.fn(), drawSurface: vi.fn(), dispose: vi.fn() }));
vi.mock('./ClimateGpu', () => ({
  ClimateGpu: class {
    constructor() {
      return gpu;
    }
  },
}));

const triangle = { positions: Float32Array.of(0.26, 0.45, 0.28, 0.45, 0.27, 0.47), indices: Uint32Array.of(0, 1, 2) };
const grey = '#808080';
const colors = { land: grey, noData: grey, noDataLine: grey, cellLine: grey, hoverCell: grey, hoverCellRing: grey, mask: grey };
const FADE = { fade: 240, out: 160, in: 320 };

/** The layer in a map that only counts what it asks for, with the browser's clock in our hands. */
function setup() {
  const listeners = new Map<string, () => void>();
  const map = {
    on: (event: string, run: () => void) => listeners.set(event, run),
    off: (event: string) => listeners.delete(event),
    triggerRepaint: vi.fn(),
    getTerrain: () => ({ source: 'dem' }),
  };
  const layer = new ClimateLayer({
    id: 'climate',
    country: triangle,
    departments: new Map([['A', triangle], ['B', triangle]]),
    field: () => null,
    ramp: { lut: new Uint8Array(8), domain: [-3, 3] },
    colors,
    onError: vi.fn(),
  });
  layer.onAdd(map as unknown as maplibregl.Map);
  return { map: map as unknown as maplibregl.Map, layer, repaints: map.triggerRepaint, fire: (event: string) => listeners.get(event)?.() };
}

let clock = 0;
let queue: FrameRequestCallback[] = [];
/** Let `ms` go by, one frame every 16 ms. */
const run = (ms: number) => {
  for (const end = clock + ms; clock < end; ) {
    clock += 16;
    for (const frame of queue.splice(0)) frame(clock);
  }
};

beforeEach(() => {
  clock = 0;
  queue = [];
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => queue.push(f));
  vi.stubGlobal('cancelAnimationFrame', () => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

/** Every motion of the data: another date, the veil, the opacity, the view and the opening. */
const everyMotion = (layer: ClimateLayer) => {
  layer.show('left', { field: 'spc03', layer: 0 }, FADE);
  run(400);
  layer.show('left', { field: 'spc03', layer: 1 }, FADE);
  run(300);
  layer.setFocus(['A'], 0.42, 420);
  run(500);
  layer.setOpacity(0.5, 140);
  layer.setSmooth(false, 360);
  layer.bloom([-86, 15], 4, 1800);
  run(2000);
};

describe('ClimateLayer on the 3D ground', () => {
  it('moves the data without asking for one terrain texture to be drawn again', () => {
    const { map, layer, repaints } = setup();
    layer.surface.onAdd?.(map, {} as WebGL2RenderingContext);
    run(50);
    const before = layer.terrainTileRevision;
    repaints.mockClear();
    everyMotion(layer);
    expect(repaints.mock.calls.length).toBeGreaterThan(100);
    expect(layer.terrainTileRevision).toBe(before);
  });

  it('asks for the textures once when the live surface comes and once when it goes', () => {
    const { map, layer } = setup();
    run(50);
    const before = layer.terrainTileRevision;
    layer.surface.onAdd?.(map, {} as WebGL2RenderingContext);
    run(50);
    expect(layer.terrainTileRevision).toBe(before + 1);
    layer.surface.onRemove?.(map, {} as WebGL2RenderingContext);
    run(50);
    expect(layer.terrainTileRevision).toBe(before + 2);
  });

  it('takes the data back when the map drops its layers without a word, as it does when its workers restart', () => {
    const { map, layer, fire } = setup();
    layer.surface.onAdd?.(map, {} as WebGL2RenderingContext);
    run(50);
    fire('webglcontextlost');
    layer.onAdd(map);
    const before = layer.terrainTileRevision;
    everyMotion(layer);
    expect(layer.terrainTileRevision).toBeGreaterThan(before + 100);
  });

  it('draws into the terrain textures, frame by frame, where there is no live surface', () => {
    const { layer } = setup();
    run(50);
    const before = layer.terrainTileRevision;
    everyMotion(layer);
    expect(layer.terrainTileRevision).toBeGreaterThan(before + 100);
  });
});

describe('ClimateLayer and the ground of the country', () => {
  type Terrain = NonNullable<maplibregl.Map['terrain']>;
  const gl = { isContextLost: () => false } as unknown as WebGL2RenderingContext;
  const input = { getProjectionData: () => ({ mainMatrix: [] }) } as unknown as maplibregl.CustomRenderMethodInput;
  const tile = (z: number, x: number, y: number) => ({ tileID: { canonical: { z, x, y }, wrap: 0 } as unknown as maplibregl.OverscaledTileID });
  /** Across the triangle that stands for the country; right beside it, where only its raised edge could reach; and far out. */
  const [across, beside, sea] = [tile(3, 2, 3), tile(9, 132, 230), tile(3, 0, 0)];

  /** The live surface on a terrain with our own meshes, seen through three tiles. */
  function raised() {
    const { map, layer, fire } = setup();
    const tiles = [across, beside, sea];
    const buffer = () => ({ buffer: {}, itemSize: 8, destroy: vi.fn() });
    const terrain = {
      _meshCache: {},
      painter: { context: { createVertexBuffer: buffer, createIndexBuffer: buffer } },
      tileManager: { getRenderableTiles: () => tiles, getSourceTile: () => tile(1, 0, 0) },
      getTerrainData: () => ({ texture: {}, u_terrain_matrix: [], u_terrain_unpack: [], u_terrain_dim: 256, u_terrain_exaggeration: 5 }),
      getSkirtLength: () => 7,
    } as unknown as Terrain;
    layGround(terrain, { country: [[[0.26, 0.45], [0.28, 0.45], [0.27, 0.47]]], side: 256, fine: true });
    Object.assign(map, { terrain, getZoom: () => 6, getPixelRatio: () => 1, painter: { renderToTexture: { getTexture: () => ({ texture: {} }) } } });
    layer.surface.onAdd?.(map, gl);
    return {
      layer,
      fire,
      /** The colour of the land in a frame drawn now: its red, from 0 to 255. */
      land: () => {
        layer.surface.prerender?.(gl, input);
        layer.surface.render(gl, input);
        const [, , look] = gpu.drawSurface.mock.lastCall as [GroundFrame, null, Look];
        return Math.round(look.colors.land[0] * 255);
      },
      /** The tiles MapLibre would draw at this moment. */
      drawnByMap: () => tiles.filter(({ tileID }) => terrain.getTerrainMesh(tileID, false).segments.get().length > 0),
    };
  }

  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    gpu.drawSurface.mockClear();
    gpu.dispose.mockClear();
  });

  it('draws exactly the tiles it keeps the map from drawing, and keeps them for one frame only', () => {
    const { layer, drawnByMap } = raised();
    expect(drawnByMap()).toEqual([across, beside, sea]);
    layer.surface.prerender?.(gl, input);
    expect(drawnByMap()).toEqual([sea]);
    layer.surface.render(gl, input);
    const [frame] = gpu.drawSurface.mock.calls[0] as [GroundFrame];
    expect(frame.tiles.map(({ place }) => place)).toEqual([[2 / 8, 3 / 8, 1 / 8], [132 / 512, 230 / 512, 1 / 512]]);
    expect(frame.mesh.count).toBeGreaterThan(0);
    expect(drawnByMap()).toEqual([across, beside, sea]);
  });

  it('takes the land to the colour of another theme along with the rest of the map', () => {
    const { layer, land } = raised();
    run(50);
    layer.setColors({ ...colors, land: '#000000', mask: '#ffffff' }, 260);
    expect(land()).toBe(0x80);
    run(130);
    expect(land()).toBeGreaterThan(0x30);
    expect(land()).toBeLessThan(0x50);
    run(200);
    expect(land()).toBe(0);
    layer.setColors(colors, 0);
    expect(land()).toBe(0x80);
  });

  it('frees what it has made when the map drops its layers without a word', () => {
    const { fire, land } = raised();
    land();
    fire('webglcontextlost');
    expect(gpu.dispose).toHaveBeenCalledTimes(1);
    fire('webglcontextlost');
    expect(gpu.dispose).toHaveBeenCalledTimes(1);
  });

  it('leaves the country to the map, with the data in its textures, where it cannot be drawn live', () => {
    const { layer, drawnByMap } = raised();
    gpu.prepareSurface.mockImplementationOnce(() => {
      throw new Error('Shader did not compile');
    });
    const before = layer.terrainTileRevision;
    for (let frame = 0; frame < 2; frame++) {
      layer.surface.prerender?.(gl, input);
      expect(drawnByMap()).toEqual([across, beside, sea]);
      layer.surface.render(gl, input);
    }
    expect(layer.terrainTileRevision).toBe(before + 1);
    expect(gpu.drawSurface).not.toHaveBeenCalled();
  });

  it('gives the country back when drawing it fails half way', () => {
    const { layer, drawnByMap } = raised();
    gpu.drawSurface.mockImplementationOnce(() => {
      throw new Error('Out of memory');
    });
    layer.surface.prerender?.(gl, input);
    layer.surface.render(gl, input);
    expect(drawnByMap()).toEqual([across, beside, sea]);
    layer.surface.prerender?.(gl, input);
    expect(drawnByMap()).toEqual([across, beside, sea]);
  });
});
