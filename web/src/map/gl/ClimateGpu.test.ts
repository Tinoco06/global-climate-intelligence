import { describe, expect, it } from 'vitest';
import { fakeGl } from '../../__fixtures__/gl';
import type { FieldData } from '../fields';
import { ClimateGpu } from './ClimateGpu';
import type { Look, PaneState } from './ClimateLayer';
import type { GroundFrame } from './ground';

const triangle = { positions: Float32Array.of(0.26, 0.45, 0.28, 0.45, 0.27, 0.47), indices: Uint32Array.of(0, 1, 2) };
const field = {
  id: 'spc03',
  grid: { nx: 2, ny: 2, lon0: -88, lat0: 14, res: 0.25 },
  layers: 1,
  values: new Float32Array(4),
  classes: new Uint8Array(4),
  colors: ['#000000', '#ffffff'],
} as unknown as FieldData;
const pane: PaneState = { field, slots: [{ layer: 0, weight: 1 }], alpha: 0.8, hover: null };
const grey = [0.5, 0.5, 0.5, 1] as const;

const look = (dim: readonly (readonly [string, number])[] = []): Look => ({
  smooth: 1,
  bicubic: false,
  reveal: [0, 0, -1],
  colors: { land: [0.1, 0.2, 0.3, 1], noData: grey, noDataLine: grey, cellLine: grey, hoverCell: grey, hoverCellRing: grey, mask: [0, 0, 0, 0.6] },
  dim: new Map(dim),
});

/** The ground as MapLibre would give it, in so many tiles. */
const frame = (tiles: number): GroundFrame => ({
  tiles: Array.from({ length: tiles }, (_, i) => ({
    matrix: new Float32Array(16),
    place: [i / 8, 0.4, 1 / 8] as const,
    print: { print: i },
    elevation: { texture: { elevation: i }, matrix: new Float32Array(16), unpack: [1, 1, 1, 0], dim: 256, exaggeration: 5 },
  })),
  mesh: { vertices: {}, stride: 8, indices: {}, count: 600 },
  skirt: 7,
});

function setup() {
  const card = fakeGl();
  const shapes = { country: triangle, departments: new Map([['A', triangle], ['B', triangle]]), box: [0.26, 0.45, 0.28, 0.47] as const };
  const gpu = new ClimateGpu(card.gl, shapes, { lut: new Uint8Array(8), domain: [-3, 3] });
  /** The drawing calls of `work` alone. */
  const during = (work: () => void) => {
    const before = card.calls.length;
    work();
    return card.calls.slice(before).map((call) => call.slice(0, 2).join(' '));
  };
  return { card, gpu, during };
}

describe('ClimateGpu on the 3D ground', () => {
  it('draws the land, the data, the veil and the print in one pass over the ground', () => {
    const { card, gpu, during } = setup();
    gpu.prepareSurface();
    const calls = during(() => gpu.drawSurface(frame(3), pane, look([['A', 0], ['B', 0.5]]), 1));
    expect(calls.filter((c) => c.startsWith('drawElements')).length).toBe(3);
    expect(card.uniform('u_land')).toEqual([0.1, 0.2, 0.3]);
    expect(card.uniform('u_alpha')).toBe(0.8);
    expect(card.uniform('u_dim')).toEqual([0, 0, 0.5]);
    expect(card.uniform('u_veil')).toEqual([0, 0, 0, 0.6]);
    const prints = card.calls.filter(([name, , texture]) => name === 'bindTexture' && 'print' in (texture as object));
    expect(prints.map(([, , texture]) => texture)).toEqual([{ print: 0 }, { print: 1 }, { print: 2 }]);
    // opaque: it takes the place of the map's own ground
    const [off, first, on] = [calls.indexOf('disable BLEND'), calls.findIndex((c) => c.startsWith('drawElements')), calls.lastIndexOf('enable BLEND')];
    expect(off).toBeGreaterThan(-1);
    expect(first).toBeGreaterThan(off);
    expect(on).toBeGreaterThan(first);
  });

  it('spares itself the veil while no department is out of focus', () => {
    const { card, gpu } = setup();
    gpu.prepareSurface();
    gpu.drawSurface(frame(1), pane, look([['A', 0], ['B', 0]]), 1);
    expect(card.uniform('u_veil')).toEqual([0, 0, 0, 0]);
  });

  it('shows the bare land while there is no data', () => {
    const { card, gpu, during } = setup();
    gpu.prepareSurface();
    expect(during(() => gpu.drawSurface(frame(1), null, look(), 1))).toContain('drawElements TRIANGLES');
    expect(card.uniform('u_alpha')).toBe(0);
  });

  it('makes what the ground needs once, before anything of it is drawn', () => {
    const { gpu, during } = setup();
    expect(during(() => gpu.drawSurface(frame(1), pane, look(), 1))).toEqual([]);
    expect(during(() => gpu.prepareSurface())).toContain('createFramebuffer');
    expect(during(() => gpu.prepareSurface())).toEqual([]);
  });

  it('uploads the data once, and again only when it changed', () => {
    const { gpu, during } = setup();
    gpu.prepareSurface();
    const uploads = () => during(() => gpu.drawSurface(frame(1), pane, look(), 1)).filter((c) => c.startsWith('texSubImage3D')).length;
    expect(uploads()).toBe(2);
    expect(uploads()).toBe(0);
    gpu.forgetFields();
    expect(uploads()).toBe(2);
  });

  it('frees everything it has made', () => {
    const { card, gpu } = setup();
    gpu.prepareSurface();
    gpu.drawSurface(frame(2), pane, look(), 1);
    expect(card.alive()).toBeGreaterThan(10);
    gpu.dispose();
    expect(card.alive()).toBe(0);
  });
});
