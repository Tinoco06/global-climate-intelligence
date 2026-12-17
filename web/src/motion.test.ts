import { describe, expect, it } from 'vitest';
import { countUpAt, easeOutCubic } from './motion';

describe('motion helpers', () => {
  it('eases from 0 to 1 and clamps outside the range', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });

  it('counts up monotonically and lands exactly on the target', () => {
    let prev = -Infinity;
    for (let ms = 0; ms <= 700; ms += 50) {
      const v = countUpAt(10, 51, ms, 650);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(countUpAt(10, 51, 650, 650)).toBe(51);
    expect(countUpAt(10, 51, 5, 0)).toBe(51);
  });
});
