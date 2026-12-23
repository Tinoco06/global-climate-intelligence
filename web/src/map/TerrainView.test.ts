import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { BLOCK_WALLS_LAYER, FIRST_LINE_LAYER, GROUND_LAYER } from './layers';
import { MAP_PALETTES } from './palette';
import type { TerrainIndex } from './terrain';
import { TerrainView } from './TerrainView';

vi.mock('./blockDem', async (original) => ({ ...(await original<object>()), groundSampler: async () => () => 0 }));

const SURFACE = 'climate-surface';
const index = { minZoom: 5, maxZoom: 10, tileSize: 256, bounds: [-92, 10, -80, 19] } as unknown as TerrainIndex;
const border = [[[-88, 13], [-84, 13], [-84, 16], [-88, 16], [-88, 13]]] as never;

/** As much of a map as the view asks for: a list of layers, a terrain and a camera that stands still. */
function setup() {
  let layers: string[] = [GROUND_LAYER, FIRST_LINE_LAYER];
  let pitch = 0;
  const listeners = new Map<string, () => void>();
  const handler = { enable: vi.fn(), disable: vi.fn(), enableRotation: vi.fn(), disableRotation: vi.fn() };
  const map = {
    terrain: null as { meshSize: number } | null,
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
      map.terrain = spec && { meshSize: 128 };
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
    fineMesh: true,
    block: border,
    surface: { id: SURFACE, type: 'custom', render: vi.fn() },
  });
  return {
    view,
    map,
    layers: () => layers,
    lean: (to: number) => {
      pitch = to;
    },
    land: () => listeners.get('moveend')?.(),
    /** What a map keeps after it has rebuilt its style: everything but the custom layers, on a terrain of its own. */
    rebuild: () => {
      layers = layers.filter((l) => l !== SURFACE && l !== BLOCK_WALLS_LAYER);
      if (map.terrain) map.terrain = { meshSize: 128 };
    },
  };
}

beforeEach(() => {
  vi.stubGlobal('requestAnimationFrame', () => 0);
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe('TerrainView', () => {
  it('has the live data right over the sea, under everything else, only while the ground is raised', () => {
    const { view, map, layers, lean, land } = setup();
    expect(layers()).not.toContain(SURFACE);
    view.set3d(true);
    expect(layers()[0]).toBe(SURFACE);
    expect(map.terrain?.meshSize).toBe(240);
    lean(55);
    view.set3d(false);
    land();
    expect(layers()).toContain(SURFACE); // the camera is still on its way down
    lean(0);
    land();
    expect(layers()).not.toContain(SURFACE);
    expect(map.terrain).toBeNull();
  });

  it('puts back what a rebuilt style loses: the live data, the walls and the fine mesh', () => {
    const { view, map, layers, rebuild } = setup();
    view.set3d(true);
    const before = layers();
    rebuild();
    view.restore();
    expect(layers()).toEqual(before);
    expect(map.terrain?.meshSize).toBe(240);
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
