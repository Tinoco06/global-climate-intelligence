import { describe, expect, it } from 'vitest';
import { linear, linePath, nearestIndex, spiDomain, spiTicks } from './scale';

describe('chart scales', () => {
  it('maps a domain linearly onto a range, including inverted ranges', () => {
    const y = linear([-3, 3], [200, 0]);
    expect(y(-3)).toBe(200);
    expect(y(0)).toBe(100);
    expect(y(3)).toBe(0);
    expect(linear([1, 1], [0, 10])(5)).toBe(0);
  });

  it('keeps at least ±3 and widens to whole numbers around the data', () => {
    expect(spiDomain([0.5, -1.2])).toEqual([-3, 3]);
    expect(spiDomain([null, -3.4], [3.2])).toEqual([-4, 4]);
    expect(spiTicks([-4, 4])).toEqual([-4, -3, -2, -1, 0, 1, 2, 3, 4]);
  });

  it('breaks the line at missing values instead of bridging them', () => {
    const d = linePath([
      { x: 0, y: 1 },
      { x: 1, y: 2 },
      { x: 2, y: null },
      { x: 3, y: 4 },
    ]);
    expect(d).toBe('M0.0,1.0L1.0,2.0M3.0,4.0');
  });

  it('finds the nearest point horizontally', () => {
    expect(nearestIndex([0, 10, 20], 12)).toBe(1);
    expect(nearestIndex([], 3)).toBe(-1);
  });
});
