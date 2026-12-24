import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { BLOCK_WALLS_LAYER, FIRST_LINE_LAYER, GROUND_LAYER, OUTLINES_LAYER } from './layers';
import { MAP_PALETTES } from './palette';
import type { TerrainIndex } from './terrain';
import { TerrainView } from './TerrainView';

vi.mock('./blockDem', async (original) => ({ ...(await original<object>()), groundSampler: async () => () => 0 }));

const SURFACE = 'climate-surface';
const index = { minZoom: 5, maxZoom: 10, tileSize: 256, bounds: [-92, 10, -80, 19] } as unknown as TerrainIndex;
const border = [[[-88, 13], [-84, 13], [-84, 16], [-88, 16], [-88, 13]]] as never;

/** A terrain as MapLibre makes it, with its own mesh for every tile. */
const ownMesh = vi.fn();
const buffer = () => ({ destroy: vi.fn() });
const newTerrain = () => ({
  getTerrainMesh: ownMesh,
  _meshCache: {},
  tileManager: { getSourceTile: () => undefined },
  painter: { context: { createVertexBuffer: buffer, createIndexBuffer: buffer } },
});
/** A tile across the border of the block. */
const tile = { canonical: { z: 3, x: 2, y: 3 }, overscaledZ: 3, wrap: 0 };

/** As much of a map as the view asks for: a list of layers, a terrain and a camera that stands still. */
function setup() {
  let layers: string[] = [GROUND_LAYER, 'graticule', FIRST_LINE_LAYER, OUTLINES_LAYER];
  let pitch = 0;
  const listeners = new Map<string, () => void>();
  const handler = { enable: vi.fn(), disable: vi.fn(), enableRotation: vi.fn(), disableRotation: vi.fn() };
  const drawDepth = vi.fn();
  const map = {
    painter: { maybeDrawDepth: drawDepth },
    terrain: null as ReturnType<typeof newTerrain> | null,
    addSource: vi.fn(),
    addLayer: ({ id }: { id: string }, before?: string) => {
      const at = before ? layers.indexOf(before) : layers.length;
      layers = [...layers.slice(0, at), id, ...layers.slice(at)];
    },
    removeLayer: (id: string) => {
      layers = layers.filter((l) => l !== id);
    },
    getLayer: (id: string) => (layers.includes(id) ? { id } : undefined),
    setLayoutProperty: vi.fn(),
    setPaintProperty: vi.fn(),
    setSky: vi.fn(),
    setTerrain: (spec: object | null) => {
      map.terrain = spec && newTerrain();
    },
    getTerrain: () => map.terrain,
    triggerRepaint: vi.fn(),
    getPitch: () => pitch,
    getBearing: () => 0,
    isMoving: () => false,
    easeTo: vi.fn(),
    on: (event: string, run: () => void) => listeners.set(event, run),
    off: (event: string) => listeners.delete(event),
    dragRotate: handler,
    touchPitch: handler,
    touchZoomRotate: handler,
    keyboard: handler,
  };
  const view = new TerrainView(map as unknown as maplibregl.Map, index, MAP_PALETTES.dark, {
    block: border,
    surface: { id: SURFACE, type: 'custom', render: vi.fn() },
  });
  return {
    view,
    map,
    drawDepth,
    layers: () => layers,
    lean: (to: number) => {
      pitch = to;
    },
    land: () => listeners.get('moveend')?.(),
    /** What a map keeps after it has rebuilt its style: all but this view's own layers, on another terrain. */
    rebuild: () => {
      layers = layers.filter((l) => l !== SURFACE && l !== BLOCK_WALLS_LAYER);
      if (map.terrain) map.terrain = newTerrain();
      map.painter = { maybeDrawDepth: drawDepth };
    },
  };
}

let frames = new Map<number, () => void>();
beforeEach(() => {
  frames = new Map();
  vi.stubGlobal('requestAnimationFrame', (run: () => void) => {
    frames.set(frames.size + 1, run);
    return frames.size;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TerrainView', () => {
  it('has the live data over all that is printed on the ground and right under the outlines, only while it is raised', () => {
    const { view, map, layers, lean, land } = setup();
    expect(layers()).not.toContain(SURFACE);
    view.set3d(true);
    expect(layers().slice(-3)).toEqual([SURFACE, OUTLINES_LAYER, BLOCK_WALLS_LAYER]);
    lean(55);
    view.set3d(false);
    land();
    expect(layers()).toContain(SURFACE); // the camera is still on its way down
    lean(0);
    land();
    expect(layers()).not.toContain(SURFACE);
    expect(map.terrain).toBeNull();
  });

  it('lets the ground down at once while nobody sees the map, whatever the camera looks at', () => {
    const { view, map, layers, lean } = setup();
    view.set3d(true);
    lean(58);
    view.set3d(false, true);
    expect(map.terrain).toBeNull();
    expect(layers()).not.toContain(SURFACE);
    expect(map.easeTo).not.toHaveBeenCalled();
  });

  it('lets the ground down for a camera that has nowhere to go: no move will ever end', () => {
    const { view, map } = setup();
    view.set3d(true);
    view.set3d(false);
    expect(map.terrain).not.toBeNull();
    frames.forEach((run) => run());
    expect(map.terrain).toBeNull();
  });

  it('asks nothing more of a map that is gone', () => {
    const { view, map, land } = setup();
    view.set3d(true);
    view.set3d(false);
    view.dispose();
    frames.forEach((run) => run());
    land();
    expect(map.terrain).not.toBeNull();
  });

  it('draws the raised ground with our own meshes', () => {
    const { view, map } = setup();
    view.set3d(true);
    expect(map.terrain?.getTerrainMesh).not.toBe(ownMesh);
  });

  it('changes the detail of the ground while it is raised, and keeps it for the next time', () => {
    const { view, map } = setup();
    const triangles = (): number => map.terrain?.getTerrainMesh(tile, false).segments.get()[0].primitiveLength;
    view.set3d(true);
    const [mesh, fine] = [map.terrain?.getTerrainMesh, triangles()];
    view.setDetail(true); // as it is
    expect(map.terrain?.getTerrainMesh).toBe(mesh);
    view.setDetail(false);
    const coarse = triangles();
    expect(coarse).toBeLessThan(fine);
    view.set3d(false, true);
    view.set3d(true);
    expect(triangles()).toBe(coarse);
  });

  it('puts back what a rebuilt style loses: the live data, the walls and our meshes', () => {
    const { view, map, layers, rebuild } = setup();
    view.set3d(true);
    const before = layers();
    rebuild();
    view.restore();
    expect(layers()).toEqual(before);
    expect(map.terrain?.getTerrainMesh).not.toBe(ownMesh);
  });

  it('leaves out the pass that draws the depth of the ground, also after the map was rebuilt', () => {
    const { view, map, drawDepth, rebuild } = setup();
    view.set3d(true);
    map.painter.maybeDrawDepth();
    rebuild();
    view.restore();
    map.painter.maybeDrawDepth();
    expect(drawDepth).not.toHaveBeenCalled();
  });

  it('lets go of a terrain that was lost with the graphics context', () => {
    const { view, map } = setup();
    view.set3d(true);
    view.release();
    expect(map.terrain).toBeNull();
  });

  it('puts back only the walls when the ground is flat', () => {
    const { view, map, layers, rebuild } = setup();
    const before = layers();
    rebuild();
    view.restore();
    expect(layers()).toEqual(before);
    expect(map.terrain).toBeNull();
  });
});
