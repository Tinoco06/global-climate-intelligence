import { describe, expect, it } from 'vitest';
import { boxMatrix, departmentMapSize } from './departments';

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
