import { describe, expect, it } from 'vitest';
import { frameOf } from './SeriesChart';

describe('frameOf: the axis can start in another month', () => {
  const domain: [number, number] = [-3, 3];

  it('keeps January–December as it was', () => {
    const f = frameOf(640, 220, 2001, domain);
    expect(f.startMonth).toBe(0);
    expect(f.xMonth(0)).toBeCloseTo(f.xd('2001-01-01'), 6);
    expect(f.xMonth(6)).toBeCloseTo(f.xd('2001-07-01'), 6);
  });

  it('starts July–June at the left edge and ends the last June at the right edge', () => {
    const f = frameOf(640, 220, 2001, domain, 6);
    expect(f.startMonth).toBe(6);
    expect(f.xd('2001-07-01')).toBeCloseTo(30, 6);
    expect(f.xMonth(0)).toBeCloseTo(f.xd('2001-07-01'), 6);
    expect(f.xMonth(6)).toBeCloseTo(f.xd('2002-01-01'), 6);
    expect(f.xd('2002-06-30')).toBeCloseTo(640 - 12, 6);
    // the dekads of the second half sit to the right of the first half, in order
    expect(f.xd('2002-01-01')).toBeGreaterThan(f.xd('2001-12-21'));
    expect(f.xd('2002-06-21')).toBeGreaterThan(f.xd('2002-06-11'));
  });
});
