import { describe, expect, it } from 'vitest';
import { meshBox, tilePlace, tileTouches } from './surface';

describe('tilePlace', () => {
  it('puts a tile in the mercator square, world copies included', () => {
    expect(tilePlace({ z: 0, x: 0, y: 0 })).toEqual([0, 0, 1]);
    expect(tilePlace({ z: 2, x: 1, y: 3 })).toEqual([0.25, 0.75, 0.25]);
    expect(tilePlace({ z: 1, x: 1, y: 0 }, -1)).toEqual([-0.5, 0, 0.5]);
  });
});

describe('meshBox', () => {
  it('is the smallest box around every position', () => {
    const positions = Float32Array.of(0.25, 0.5, 0.375, 0.4375, 0.3125, 0.625);
    expect(meshBox({ positions, indices: Uint32Array.of(0, 1, 2) })).toEqual([0.25, 0.4375, 0.375, 0.625]);
  });
});

describe('tileTouches', () => {
  const box = [0.26, 0.45, 0.28, 0.47] as const;

  it('keeps the tiles over the box and drops the rest', () => {
    expect(tileTouches({ z: 0, x: 0, y: 0 }, box)).toBe(true);
    expect(tileTouches({ z: 6, x: 17, y: 29 }, box)).toBe(true); // 0.2656–0.2813, 0.4531–0.4688
    expect(tileTouches({ z: 6, x: 14, y: 29 }, box)).toBe(false); // west of it
    expect(tileTouches({ z: 6, x: 17, y: 31 }, box)).toBe(false); // south of it
  });

  it('knows the tile of another world copy is somewhere else', () => {
    expect(tileTouches({ z: 6, x: 17, y: 29 }, box, 1)).toBe(false);
  });
});
