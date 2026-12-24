import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import { fakeGl, type FakeGl } from '../../__fixtures__/gl';
import type { Ring } from '../geometry';
import { BlockWalls } from './BlockWalls';

const border: Ring = [[-88, 13], [-84, 13], [-84, 16], [-88, 16], [-88, 13]];
const colors = { wall: '#445566', foot: '#112233', rim: 'rgba(255, 255, 255, 0.5)' };
/** A camera that looks down on the origin from some way off. */
const input = { defaultProjectionData: { mainMatrix: Float32Array.of(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 1, 0, 0, 0, 5) } } as unknown as maplibregl.CustomRenderMethodInput;

/** The walls in a map whose ground is up, with their elevation known. */
function setup(card: FakeGl) {
  const map = { getTerrain: () => ({}), getZoom: () => 7, triggerRepaint: vi.fn() } as unknown as maplibregl.Map;
  const walls = new BlockWalls('walls', [border], colors, { exaggeration: 5, plinth: 1000 });
  walls.setGround(() => 100);
  walls.setVisible(true);
  walls.onAdd(map, card.gl);
  return { walls, map, frame: () => walls.render(card.gl, input) };
}

const warn = vi.fn();
beforeEach(() => {
  warn.mockClear();
  vi.spyOn(console, 'warn').mockImplementation(warn);
});
afterEach(() => vi.restoreAllMocks());

describe('BlockWalls', () => {
  it('stands only while the model is up', () => {
    const card = fakeGl();
    const { walls, frame } = setup(card);
    frame();
    expect(card.count('drawElements')).toBe(1);
    walls.setVisible(false);
    frame();
    expect(card.count('drawElements')).toBe(1);
  });

  it('lets the map go on where it cannot be drawn, and says why once', () => {
    const card = fakeGl({ getProgramParameter: () => false, getShaderParameter: () => false, getShaderInfoLog: () => 'out of registers' });
    const { frame } = setup(card);
    for (let i = 0; i < 3; i++) expect(frame).not.toThrow();
    expect(card.count('drawElements')).toBe(0);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]?.[1])).toContain('out of registers');
  });

  it('lets the map go on where its program cannot even be made', () => {
    const card = fakeGl({ createShader: () => null });
    const { frame } = setup(card);
    expect(frame).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('is drawn again on the next context when the browser takes this one away', () => {
    const [lost, next] = [fakeGl({ getProgramParameter: () => false, isContextLost: () => true }), fakeGl()];
    const { walls, map, frame } = setup(lost);
    frame();
    expect(warn).not.toHaveBeenCalled();
    walls.onAdd(map, next.gl);
    walls.render(next.gl, input);
    expect(next.count('drawElements')).toBe(1);
  });

  it('leaves nothing behind, also when the map takes it in again without having let it go', () => {
    const card = fakeGl();
    const { walls, map, frame } = setup(card);
    frame();
    const once = card.alive();
    walls.onAdd(map, card.gl);
    frame();
    expect(card.alive()).toBe(once);
    walls.onRemove();
    expect(card.alive()).toBe(0);
  });
});
