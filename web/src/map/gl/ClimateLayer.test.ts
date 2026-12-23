import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { ClimateLayer } from './ClimateLayer';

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
