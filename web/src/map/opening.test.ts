import { describe, expect, it } from 'vitest';
import { REVEAL_FEATHER_DEG } from './gl/shaders';
import { openingCenter, openingRadius } from './opening';

describe('opening disc', () => {
  const box: [number, number, number, number] = [-89, 13, -83, 17];

  it('starts at the centre of the country', () => {
    expect(openingCenter(box)).toEqual([-86, 15]);
  });

  it('ends past the farthest corner, soft edge included, so no cell stays hidden', () => {
    const [cx, cy] = openingCenter(box);
    for (const [x, y] of [[-89, 13], [-83, 17], [-89, 17], [-83, 13]] as const) {
      expect(openingRadius(box) - REVEAL_FEATHER_DEG).toBeGreaterThanOrEqual(Math.hypot(x - cx, y - cy) - 1e-12);
    }
  });
});
