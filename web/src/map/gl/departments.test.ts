import { describe, expect, it } from 'vitest';
import { fakeGl } from '../../__fixtures__/gl';
import { boxMatrix, departmentMapSize, drawDepartmentMap } from './departments';
import { createMeshes, createProgram } from './gpu';

const box = [0.25, 0.4, 0.27, 0.41] as const;

describe('departmentMapSize', () => {
  it('keeps the texels square', () => {
    expect(departmentMapSize(box, 1000)).toEqual([1000, 500]);
  });
});

describe('boxMatrix', () => {
  const at = (x: number, y: number) => {
    const m = boxMatrix(box);
    return [m[0]! * x + m[12]!, m[5]! * y + m[13]!];
  };

  it('fills the texture with the box, its top in the first row', () => {
    const [left, top] = at(box[0], box[1]);
    const [right, bottom] = at(box[2], box[3]);
    expect(left).toBeCloseTo(-1, 3);
    expect(top).toBeCloseTo(-1, 3); // row 0 of a texture is the bottom of its framebuffer
    expect(right).toBeCloseTo(1, 3);
    expect(bottom).toBeCloseTo(1, 3);
  });
});

describe('drawDepartmentMap', () => {
  const triangle = { positions: Float32Array.of(0.25, 0.4, 0.27, 0.4, 0.26, 0.41), indices: Uint32Array.of(0, 1, 2) };

  /** The map of three departments, drawn on a card whose textures can be `limit` wide. */
  function draw(limit: number) {
    const card = fakeGl({ getParameter: (name: string) => (name === 'MAX_TEXTURE_SIZE' ? limit : null) });
    const meshes = createMeshes(card.gl, [triangle, triangle, triangle]);
    const map = drawDepartmentMap(card.gl, createProgram(card.gl, 'vertex', 'fragment'), meshes, meshes.ranges, box);
    const [, , , , width, height] = card.calls.find(([name]) => name === 'texStorage2D')!;
    return { card, map, width, height };
  }

  it('gives every department a number of its own, from 1', () => {
    const { card } = draw(16384);
    const reds = card.calls.filter(([name, at]) => name === 'uniform4f' && at === 'u_color').map(([, , red]) => Math.round((red as number) * 255));
    expect(reds).toEqual([1, 2, 3]);
    expect(card.count('drawElements')).toBe(3);
  });

  it('asks for no texture wider than the card can hold, and says how many texels it has', () => {
    const { map, width, height } = draw(2048);
    expect([width, height]).toEqual([2048, 1024]);
    expect(map.at[2]).toBeCloseTo(2048 / 0.02, 3);
    expect(map.at[3]).toBeCloseTo(1024 / 0.01, 3);
    expect(draw(16384).width).toBe(3072);
  });

  it('gives back the framebuffer it draws into', () => {
    const { card } = draw(16384);
    expect(card.calls.filter(([name]) => name === 'bindFramebuffer').at(-1)).toEqual(['bindFramebuffer', 'FRAMEBUFFER', null]);
    expect(card.count('deleteFramebuffer')).toBe(1);
  });
});
