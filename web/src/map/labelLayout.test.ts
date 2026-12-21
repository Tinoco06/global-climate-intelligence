import { describe, expect, it } from 'vitest';
import type { LabelBox } from '../domain/labels';
import { findSpot, fits, type Size } from './labelLayout';

const FRAME: Size = [400, 300];
const NAME: Size = [60, 14];
const box = (x: number, y: number): LabelBox => ({ id: 'other', x, y, w: 60, h: 14, priority: 1 });

describe('name placement', () => {
  it('keeps names whole: not cut by the edge of the map, not under the chrome', () => {
    expect(fits({ x: 200, y: 150 }, NAME, FRAME, [])).toBe(true);
    expect(fits({ x: 20, y: 150 }, NAME, FRAME, [])).toBe(false);
    expect(fits({ x: 200, y: 296 }, NAME, FRAME, [])).toBe(false);
    expect(fits({ x: 200, y: 150 }, NAME, FRAME, [{ l: 220, t: 0, r: 400, b: 300 }])).toBe(false);
  });

  it('gives a secondary name its first free position', () => {
    const spots = [{ x: 100, y: 100 }, { x: 200, y: 100 }, { x: 300, y: 100 }];
    expect(findSpot(spots, NAME, FRAME, [], [], null)).toBe(0);
    expect(findSpot(spots, NAME, FRAME, [], [box(110, 104)], null)).toBe(1);
    expect(findSpot(spots, NAME, FRAME, [{ l: 0, t: 0, r: 400, b: 300 }], [], null)).toBeNull();
  });

  it('keeps the position in use while it still works, so names do not jump while the map moves', () => {
    const spots = [{ x: 100, y: 100 }, { x: 200, y: 100 }];
    expect(findSpot(spots, NAME, FRAME, [], [], 1)).toBe(1);
    expect(findSpot(spots, NAME, FRAME, [], [box(210, 100)], 1)).toBe(0);
  });
});
