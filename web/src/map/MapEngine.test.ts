import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FakeMap } from '../__fixtures__/map';
import { tinyPackage } from '../__fixtures__/tiny';
import { MOTION } from '../motion';
import type { LoadedPackage } from '../types';
import { HoverStore } from './hover';
import { BLOCK_WALLS_LAYER, CLIMATE_LAYER, OUTLINES_LAYER } from './layers';
import { MapEngine, type EngineOptions } from './MapEngine';
import { DEFAULT_MAP_OPTIONS } from './options';
import { initialQuality, PREVIEW_FRAME } from './quality';
import type { TerrainIndex } from './terrain';
import type { MapView } from './types';

vi.mock('maplibre-gl', async () => {
  const { FakeMap: Map } = await import('../__fixtures__/map');
  class LngLat {
    constructor(
      readonly lng: number,
      readonly lat: number,
    ) {}
  }
  return { Map, LngLat, setWorkerUrl: vi.fn() };
});
vi.mock('maplibre-gl/dist/maplibre-gl.css', () => ({}));
vi.mock('maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url', () => ({ default: 'worker.js' }));
const dem = vi.hoisted(() => ({ close: vi.fn() }));
vi.mock('./demTiles', () => ({ serveDem: () => dem }));
vi.mock('./blockDem', async (original) => ({ ...(await original<object>()), groundSampler: async () => () => 0 }));

const SURFACE = 'climate-surface';
const index = { minZoom: 5, maxZoom: 10, tileSize: 256, bounds: [-92, 10, -80, 19] } as unknown as TerrainIndex;
const view: MapView = { mode: 'spi', product: 'spc03', date: '2026-01-01', outlook: { source: 'ecmwf', variable: 'precip', target: '2026-02' } as unknown as MapView['outlook'] };
/** Two departments side by side: the west and the east half of the country. */
const department = (id: string, west: number) => ({
  type: 'Feature' as const,
  id,
  properties: { id, name: id, level: 'department' as const, area_km2: 1, demo: false },
  geometry: { type: 'Polygon', coordinates: [[[west, 13], [west + 1, 13], [west + 1, 15], [west, 15], [west, 13]]] },
});

let pkg: LoadedPackage;
/** Time that goes by while the page draws, on top of the timers'. */
let drawing = 0;
/** What the browser takes between two frames, ms. */
let pace = 16;

/** An engine whose map has just loaded, and all it has told the interface. */
function start(over: Partial<EngineOptions> = {}) {
  const told = { onPick: vi.fn(), onLoaded: vi.fn(), onReady: vi.fn(), onQuality: vi.fn(), onFail: vi.fn() };
  const engine = new MapEngine({
    container: {} as HTMLElement,
    pkg,
    theme: 'dark',
    view,
    options: DEFAULT_MAP_OPTIONS,
    divider: 0.5,
    quality: initialQuality({}),
    reduced: false,
    label: 'Map',
    padding: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
    hover: new HoverStore(),
    ...told,
    ...over,
  });
  const map = FakeMap.last;
  map.fire('load');
  return { engine, map, told, moves: map.moves };
}

const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms);

/** The map has its elevation and has drawn everything: the flight starts. */
async function open(over: Partial<EngineOptions> = {}) {
  const all = start(over);
  all.engine.setTerrain(index);
  await pass(0);
  all.map.fire('idle');
  await pass(0);
  return all;
}

/** The same, with the opening over and the map at rest. */
async function rested(over: Partial<EngineOptions> = {}) {
  const all = await open(over);
  await pass(MOTION.intro + 100);
  return all;
}

beforeEach(async () => {
  pkg = await tinyPackage();
  pkg = { ...pkg, boundaries: { ...pkg.boundaries, features: [...pkg.boundaries.features, department('HN-AT', -88), department('HN-CH', -87)] as never } };
  [drawing, pace] = [0, 16];
  dem.close.mockClear();
  vi.useFakeTimers();
  const clock = performance.now.bind(performance);
  vi.spyOn(performance, 'now').mockImplementation(() => clock() + drawing);
  vi.stubGlobal('requestAnimationFrame', vi.fn((run: FrameRequestCallback) => setTimeout(() => run(performance.now()), pace)));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id));
  vi.stubGlobal('window', { devicePixelRatio: 1, setTimeout, clearTimeout });
  vi.stubGlobal('document', { hidden: false });
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('MapEngine, the opening', () => {
  it('gets everything ready unseen, then flies over the raised ground', async () => {
    const { engine, map, told, moves } = start();
    expect(told.onLoaded).toHaveBeenCalledTimes(1);
    engine.setTerrain(index);
    await pass(500);
    expect(map.terrain).not.toBeNull();
    expect(told.onReady).not.toHaveBeenCalled();
    expect(moves).toEqual([]);
    map.fire('idle');
    await pass(0);
    expect(told.onReady).toHaveBeenCalledTimes(1);
    expect(moves).toEqual([expect.objectContaining({ pitch: 55, bearing: -17, duration: MOTION.intro })]);
  });

  it('does not keep the reader waiting for elevation that never comes', async () => {
    const { told, map } = start();
    map.fire('idle');
    await pass(MOTION.prepare - 10);
    expect(told.onReady).not.toHaveBeenCalled();
    await pass(20);
    expect(told.onReady).toHaveBeenCalledTimes(1);
    expect(map.fitBounds).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ pitch: 0, duration: MOTION.intro }));
  });

  it('flies to the place picked while it was getting ready', async () => {
    const { engine, map, moves } = start();
    engine.setTerrain(index);
    engine.fly('HN-AT');
    expect(moves).toEqual([]);
    await pass(0);
    map.fire('idle');
    await pass(0);
    expect(moves).toEqual([expect.objectContaining({ pitch: 60, duration: MOTION.intro })]);
    const [lon] = moves[0]!.center as [number, number];
    expect(Math.abs(lon + 87.5)).toBeLessThan(0.2); // the middle of the west half; the country's is at -87
  });

  it('gives up the 3D ground, before anyone sees it, on a card that is far too slow for it', async () => {
    const { engine, map, told, moves } = start();
    map.redraw.mockImplementation(() => {
      drawing += 10 * PREVIEW_FRAME;
    });
    engine.setTerrain(index);
    await pass(0);
    expect(map.terrain).not.toBeNull();
    map.fire('idle');
    await pass(0);
    expect(told.onQuality).toHaveBeenLastCalledWith('low');
    expect(map.terrain).toBeNull();
    expect(moves).toEqual([expect.objectContaining({ pitch: 0, bearing: 0, duration: MOTION.intro })]);
  });

  it('ends at once when stillness is asked for, before the flight and during it', async () => {
    for (const playing of [false, true]) {
      const { engine, map, told, moves } = start();
      engine.setTerrain(index);
      await pass(0);
      if (playing) map.fire('idle');
      await pass(playing ? 500 : 0);
      engine.setReduced(true);
      expect(told.onReady).toHaveBeenCalledTimes(1);
      expect(moves.at(-1)).toEqual(expect.objectContaining({ pitch: 55, duration: 0 }));
      const sofar = moves.length;
      map.fire('idle');
      await pass(MOTION.prepare + MOTION.intro);
      expect(told.onReady).toHaveBeenCalledTimes(1);
      expect(moves.length).toBe(sofar);
    }
  });

  it('opens at rest where motion is reduced', () => {
    const { map, told } = start({ reduced: true });
    expect(told.onReady).toHaveBeenCalledTimes(1);
    expect(map.options.pitch).toBeUndefined();
    expect(map.options.reduceMotion).toBe(true);
  });
});

describe('MapEngine on a device that cannot keep up', () => {
  it('is less sharp at once, and flat only when the camera stands still', async () => {
    vi.stubGlobal('window', { ...window, devicePixelRatio: 2 });
    const { map, told } = await rested();
    expect(map.ratio).toBe(2);
    pace = 120;
    map.moving = true;
    map.fire('movestart');
    await pass(1500);
    expect(told.onQuality.mock.calls).toEqual([['modest']]);
    expect(map.ratio).toBe(1);
    await pass(3000);
    expect(told.onQuality).toHaveBeenCalledTimes(1);
    expect(map.terrain).not.toBeNull();
    map.moving = false;
    await pass(pace);
    expect(told.onQuality).toHaveBeenLastCalledWith('low');
  });

  it('gives the flat map its full sharpness only when the ground is down', async () => {
    const { map } = await rested();
    pace = 120;
    map.moving = true;
    map.fire('movestart');
    await pass(1500);
    expect(map.ratio).toBe(0.75);
    await pass(3000);
    map.moving = false;
    map.stand({ pitch: 20 }); // still on its way down when the quality changes
    map.easeTo.mockImplementation(() => undefined);
    await pass(pace);
    expect(map.terrain).not.toBeNull();
    expect(map.ratio).toBe(0.75);
    map.stand({ pitch: 0, bearing: 0 });
    map.fire('moveend');
    await pass(0);
    expect(map.terrain).toBeNull();
    expect(map.ratio).toBe(1);
  });

  it('leaves a device that keeps up alone', async () => {
    const { map, told } = await rested();
    map.moving = true;
    map.fire('movestart');
    await pass(4000);
    expect(told.onQuality).not.toHaveBeenCalled();
    expect(map.setPixelRatio).not.toHaveBeenCalled();
  });
});

describe('MapEngine when the browser takes the graphics context away', () => {
  it('puts back what the rebuilt map has lost, in its old order', async () => {
    const { map } = await rested();
    const before = map.getLayersOrder();
    expect(before).toEqual(expect.arrayContaining([CLIMATE_LAYER, SURFACE, OUTLINES_LAYER, BLOCK_WALLS_LAYER]));
    map.contextLost = true;
    map.fire('webglcontextlost');
    expect(map.terrain).toBeNull(); // or the map would hand its dead textures to the next one
    map.setTerrain({});
    map.contextLost = false;
    map.rebuildStyle();
    expect(map.getLayersOrder()).toEqual(before);
  });

  it('does the same when only the workers of the map were replaced, whose terrain is still good', async () => {
    const { map } = await rested();
    const before = map.getLayersOrder();
    map.fire('webglcontextlost');
    expect(map.terrain).not.toBeNull();
    map.rebuildStyle();
    expect(map.getLayersOrder()).toEqual(before);
  });
});

describe('MapEngine, for the reader', () => {
  /** A position on the screen of the fake map. */
  const at = (lng: number, lat: number) => ({ point: FakeMap.last.project([lng, lat]), lngLat: { lng, lat } });

  it('says which department and which cell was picked, and nothing outside Honduras', async () => {
    const { map, told } = await rested();
    map.fire('click', at(-87, 14));
    expect(told.onPick).toHaveBeenLastCalledWith({ dept: 'HN-CH', cell: 0, side: 'left' });
    map.fire('click', at(-80, 14));
    expect(told.onPick).toHaveBeenCalledTimes(1);
  });

  it('answers the pointer once per frame, and forgets it when the map moves', async () => {
    const hover = new HoverStore();
    const { map } = await rested({ hover });
    const seen = vi.fn();
    hover.subscribe(seen);
    for (const lng of [-87.9, -87.5, -86.5]) map.fire('mousemove', at(lng, 14.5));
    expect(seen).not.toHaveBeenCalled();
    await pass(pace);
    expect(seen).toHaveBeenCalledTimes(1);
    expect(hover.get()?.dept).toBe('HN-CH');
    map.fire('movestart', { originalEvent: {} });
    expect(hover.get()).toBeNull();
  });

  it('frames the same place again in a window of another size, unless the reader has moved the map', async () => {
    const { map, moves } = await rested();
    const framed = moves.length;
    map.fire('resize');
    expect(moves.length).toBe(framed + 1);
    expect(moves.at(-1)).toEqual(expect.objectContaining({ duration: 0 }));
    map.fire('movestart', { originalEvent: {} });
    map.fire('resize');
    expect(moves.length).toBe(framed + 1);
  });

  it('changes theme once, and does nothing for the one it has', async () => {
    const { engine, map } = await rested();
    map.setPaintProperty.mockClear();
    engine.setTheme('dark');
    expect(map.setPaintProperty).not.toHaveBeenCalled();
    engine.setTheme('light');
    expect(map.setPaintProperty).toHaveBeenCalled();
  });

  it('lies flat, seen from above, while two sources are compared', async () => {
    const { engine, map, moves } = await rested();
    engine.setView({ ...view, mode: 'compare' });
    expect(moves.at(-1)).toEqual(expect.objectContaining({ pitch: 0, bearing: 0, duration: MOTION.tilt }));
    map.fire('moveend');
    expect(map.terrain).toBeNull();
    engine.setView(view);
    expect(map.terrain).not.toBeNull();
    expect(moves.at(-1)).toEqual(expect.objectContaining({ pitch: 55 }));
  });
});

describe('MapEngine when it is disposed of', () => {
  it('leaves nothing running, whatever it was doing', async () => {
    for (const after of [0, 200, MOTION.intro + 100]) {
      const { engine, map, told, moves } = after ? await open() : start();
      await pass(after);
      if (after > 200) engine.setView({ ...view, mode: 'compare' }); // the ground is on its way down
      engine.dispose();
      expect(map.remove).toHaveBeenCalledTimes(1);
      await pass(2 * pace); // a frame asked for before that still comes
      const frames = vi.mocked(requestAnimationFrame);
      const asked = () => [moves.length, map.getLayersOrder(), map.setPaintProperty.mock.calls.length, told.onReady.mock.calls.length, frames.mock.calls.length];
      const sofar = asked();
      map.fire('idle');
      await pass(MOTION.prepare + MOTION.intro);
      expect(asked()).toEqual(sofar);
    }
  });

  it('closes the maker of the elevation tiles after the map that asks for them', async () => {
    const { engine, map } = await rested();
    engine.dispose();
    expect(dem.close).toHaveBeenCalledTimes(1);
    expect(dem.close.mock.invocationCallOrder[0]).toBeGreaterThan(map.remove.mock.invocationCallOrder[0]!);
  });
});
