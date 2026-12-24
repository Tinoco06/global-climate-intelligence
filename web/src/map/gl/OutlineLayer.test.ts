import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { fakeGl } from '../../__fixtures__/gl';
import type { Ring } from '../geometry';
import { OutlineLayer } from './OutlineLayer';
import { toMercator } from './walls';

const ring = (lon: number): Ring => [[lon, 14], [lon + 1, 14], [lon + 1, 15], [lon, 15], [lon, 14]];
const colors = { hover: '#ffffff', selected: '#ffffff', selectedHalo: 'rgba(0, 0, 0, 0.5)' };
const TRACE = 760;

let clock = 0;

function setup(terrain: object | null = null) {
  const listeners = new Map<string, () => void>();
  const triggerRepaint = vi.fn();
  const camera = { zoom: 7 };
  // only what a live layer may use: touching the style or a feature's state would draw every terrain texture again
  const map = {
    terrain,
    painter: { renderToTexture: { getTexture: () => ({ texture: {} }) } },
    getZoom: () => camera.zoom,
    triggerRepaint,
    on: (event: string, run: () => void) => listeners.set(event, run),
    off: (event: string) => listeners.delete(event),
  } as unknown as maplibregl.Map;
  const layer = new OutlineLayer({ id: 'outlines', rings: new Map([['A', [ring(-88)]], ['B', [ring(-86)]]]), colors });
  layer.onAdd(map);
  triggerRepaint.mockClear();
  const card = fakeGl();
  const mainMatrix = new Float32Array(16);
  const input = { defaultProjectionData: { mainMatrix }, getProjectionData: () => ({ mainMatrix }) } as unknown as maplibregl.CustomRenderMethodInput;
  /** Draw one frame; says how many outlines were drawn and whether another frame was asked for. */
  const frame = () => {
    triggerRepaint.mockClear();
    const before = card.count('drawArrays');
    layer.render(card.gl, input);
    return { drawn: card.count('drawArrays') - before, again: triggerRepaint.mock.calls.length > 0 };
  };
  return { layer, frame, camera, triggerRepaint, card, textures: () => card.count('createTexture'), fire: (event: string) => listeners.get(event)?.() };
}

beforeEach(() => {
  clock = 1000;
  vi.spyOn(performance, 'now').mockImplementation(() => clock);
});
afterEach(() => vi.restoreAllMocks());

describe('OutlineLayer', () => {
  it('draws nothing until a department is pointed at or chosen', () => {
    expect(setup().frame()).toEqual({ drawn: 0, again: false });
  });

  it('lights up the department under the pointer with one new frame', () => {
    const { layer, frame, triggerRepaint } = setup();
    layer.setHover('A');
    expect(triggerRepaint).toHaveBeenCalledTimes(1);
    expect(frame()).toEqual({ drawn: 1, again: false });
    triggerRepaint.mockClear();
    layer.setHover('A');
    expect(triggerRepaint).not.toHaveBeenCalled();
    layer.setHover(null);
    expect(frame().drawn).toBe(0);
  });

  it('draws the outline of a chosen department along its border, then stands still', () => {
    const { layer, frame, card } = setup();
    layer.select(['A'], TRACE);
    const seen: number[] = [];
    for (let i = 0; i <= 8; i++, clock += TRACE / 8) {
      expect(frame()).toEqual({ drawn: 1, again: i < 8 });
      seen.push(card.uniform('u_progress') as number);
    }
    expect(seen[0]).toBe(0);
    expect(seen[4]).toBeCloseTo(0.5, 5);
    expect(seen[8]).toBe(1);
    expect(seen).toEqual([...seen].sort((a, b) => a - b));
  });

  it('shows a chosen department at once where motion is off, and forgets it when nothing is chosen', () => {
    const { layer, frame, card } = setup();
    layer.select(['A', 'B'], 0);
    expect(frame()).toEqual({ drawn: 1, again: false });
    expect(card.uniform('u_progress')).toBe(1);
    layer.select([], TRACE);
    expect(frame()).toEqual({ drawn: 0, again: false });
  });

  it('does not draw under a complete outline the same border again', () => {
    const { layer, frame } = setup();
    layer.select(['A'], 0);
    layer.setHover('A');
    expect(frame().drawn).toBe(1);
    layer.setHover('B');
    expect(frame().drawn).toBe(2);
  });

  it('keeps what it has made for a border, and makes it again only on a new context', () => {
    const { layer, frame, textures, fire } = setup();
    layer.setHover('A');
    frame();
    const made = textures();
    frame();
    layer.setHover('B');
    frame();
    layer.setHover('A');
    frame();
    expect(textures()).toBe(2 * made);
    fire('webglcontextlost');
    frame();
    expect(textures()).toBe(3 * made);
  });

  it('leaves nothing behind when the map drops its layers, with a word or without', () => {
    const { layer, frame, card, fire } = setup();
    layer.select(['A'], 0);
    frame();
    expect(card.alive()).toBeGreaterThan(0);
    fire('webglcontextlost');
    expect(card.alive()).toBe(0);
    frame();
    layer.onRemove({ off: () => undefined } as unknown as maplibregl.Map);
    expect(card.alive()).toBe(0);
  });

  it('keeps what it has made for each zoom: flying back to a view makes nothing again', () => {
    const { layer, frame, textures, camera } = setup();
    layer.select(['A'], 0);
    frame();
    const far = textures();
    Object.assign(camera, { zoom: 8.3 });
    frame();
    const near = textures();
    expect(near).toBe(far + 1); // only which piece is nearest depends on the zoom
    Object.assign(camera, { zoom: 7.2 });
    frame();
    Object.assign(camera, { zoom: 8.9 });
    frame();
    expect(textures()).toBe(near);
  });

  it('fades to the colours of another theme', () => {
    const { layer, frame } = setup();
    layer.setHover('A');
    layer.setColors({ ...colors, hover: '#000000' }, 260);
    expect(frame().again).toBe(true);
    clock += 300;
    expect(frame().again).toBe(false);
  });
});

describe('OutlineLayer on the 3D ground', () => {
  /** A raised ground of tiles of zoom 9 around the departments; each is `size` across, and all hold some of the country. */
  const Z = 9;
  const size = 1 / 2 ** Z;
  function ground(tiles: readonly (readonly [x: number, y: number])[]) {
    const mesh = { vertexBuffer: { buffer: {}, itemSize: 8 }, indexBuffer: { buffer: {} }, isTable: false, segments: { get: () => [{ primitiveLength: 100 }] } };
    return {
      tileManager: { getRenderableTiles: () => tiles.map(([x, y]) => ({ tileID: { canonical: { z: Z, x, y }, wrap: 0 } })) },
      getTerrainMesh: () => mesh,
      getTerrainData: () => ({ texture: {}, u_terrain_matrix: [], u_terrain_unpack: [], u_terrain_dim: 256, u_terrain_exaggeration: 5 }),
      getSkirtLength: () => 7,
    };
  }
  const tileAt = (lon: number, lat: number) => toMercator([lon, lat]).map((v) => Math.floor(v / size)) as [number, number];
  const [corner, far] = [tileAt(-88, 14), tileAt(-84, 12)];

  it('lies on the ground around the border alone, a hair closer than the ground and without hiding anything', () => {
    const { layer, frame, card } = setup(ground([corner, far]));
    layer.setHover('A');
    expect(frame().drawn).toBe(0); // nothing of the flat map
    const calls = card.calls.map((call) => call.slice(0, 2).join(' '));
    const at = calls.findIndex((c) => c.startsWith('drawElements'));
    expect(card.count('drawElements')).toBe(1); // one line on one tile
    expect(calls.lastIndexOf('enable POLYGON_OFFSET_FILL', at)).toBeGreaterThan(-1);
    expect(calls.lastIndexOf('depthMask false', at)).toBeGreaterThan(-1);
    expect(calls.indexOf('disable POLYGON_OFFSET_FILL', at)).toBeGreaterThan(at);
    expect(calls.indexOf('depthMask true', at)).toBeGreaterThan(at);
  });

  it('gives positions from the corner of the border, which stay exact up close', () => {
    const { layer, frame, card } = setup(ground([corner]));
    layer.setHover('A');
    frame();
    const [left, top] = toMercator([-88, 15]);
    const [x, y, side] = card.uniform('u_place') as [number, number, number, number];
    expect(x).toBeCloseTo(corner[0] * size - left, 12);
    expect(y).toBeCloseTo(corner[1] * size - top, 12);
    expect(side).toBe(size);
  });

  it('draws nothing while no ground under the border is in view', () => {
    const { layer, frame, card } = setup(ground([far]));
    layer.setHover('A');
    frame();
    expect(card.count('drawElements') + card.count('drawArrays')).toBe(0);
  });
});
