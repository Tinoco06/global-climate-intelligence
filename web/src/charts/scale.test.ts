import { describe, expect, it } from 'vitest';
import { areaPath, bandPath, linear, linePath, nearestIndex, spiDomain, spiTicks, spreadLabels, valuesKey, zeroStop } from './scale';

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

describe('area between a series and its baseline', () => {
  it('closes a run of values down to the baseline', () => {
    const d = areaPath(
      [
        { x: 0, y: 10 },
        { x: 10, y: 20 },
        { x: 20, y: 5 },
      ],
      15,
    );
    expect(d).toBe('M0.0,15.0L0.0,10.0L10.0,20.0L20.0,5.0L20.0,15.0Z');
  });

  it('never bridges a missing value: each run is closed on its own', () => {
    const d = areaPath(
      [
        { x: 0, y: 10 },
        { x: 10, y: 12 },
        { x: 20, y: null },
        { x: 30, y: 6 },
        { x: 40, y: 7 },
      ],
      15,
    );
    expect(d).toBe('M0.0,15.0L0.0,10.0L10.0,12.0L10.0,15.0ZM30.0,15.0L30.0,6.0L40.0,7.0L40.0,15.0Z');
  });

  it('gives a lone value no area, as the line draws none for it', () => {
    const d = areaPath(
      [
        { x: 0, y: 10 },
        { x: 10, y: null },
        { x: 20, y: 5 },
        { x: 30, y: 6 },
      ],
      15,
    );
    expect(d).toBe('M20.0,15.0L20.0,5.0L30.0,6.0L30.0,15.0Z');
    expect(areaPath([], 15)).toBe('');
    expect(areaPath([{ x: 0, y: null }], 15)).toBe('');
  });
});

describe('zeroStop', () => {
  it('places the zero line inside a gradient that runs from the top of the domain to its bottom', () => {
    expect(zeroStop([-3, 3])).toBe(0.5);
    expect(zeroStop([-4, 3])).toBeCloseTo(3 / 7, 12);
  });

  it('clamps when zero lies outside the domain, and survives a flat domain', () => {
    expect(zeroStop([1, 3])).toBe(1);
    expect(zeroStop([-3, -1])).toBe(0);
    expect(zeroStop([2, 2])).toBe(0.5);
  });
});

describe('valuesKey', () => {
  it('is the same for the same values and changes with any value', () => {
    expect(valuesKey([1, null, -0.5])).toBe(valuesKey([1, null, -0.5]));
    expect(valuesKey([1, 2])).not.toBe(valuesKey([1, 2.001]));
    expect(valuesKey([1, 2])).not.toBe(valuesKey([1, 2, 3]));
  });

  it('tells a missing value from zero', () => {
    expect(valuesKey([1, null])).not.toBe(valuesKey([1, 0]));
  });
});

describe('spreadLabels', () => {
  it('moves labels that sit close together apart, in the order of their lines, and leaves distant ones alone', () => {
    const out = spreadLabels([{ id: 'a', x: 100, y: 50 }, { id: 'b', x: 100, y: 54 }, { id: 'c', x: 100, y: 200 }, { id: 'd', x: 300, y: 52 }], 13, 70);
    const y = Object.fromEntries(out.map((l) => [l.id, l.y]));
    expect(y.c).toBe(200);
    expect(y.d).toBe(52); // far to the right of the others: no clash
    expect(Math.abs((y.a as number) - (y.b as number))).toBeGreaterThanOrEqual(13);
    expect((y.a as number) < (y.b as number)).toBe(true);
  });
  it('does not change its input', () => {
    const input = [{ id: 'a', x: 1, y: 1 }, { id: 'b', x: 1, y: 2 }];
    spreadLabels(input, 13, 70);
    expect(input).toEqual([{ id: 'a', x: 1, y: 1 }, { id: 'b', x: 1, y: 2 }]);
  });
});

describe('band between two edges', () => {
  it('closes one shape per run, going along the upper edge and back along the lower one', () => {
    expect(bandPath([0, 10, 20], [1, 2, 3], [5, 6, 7])).toBe('M0.0,1.0L10.0,2.0L20.0,3.0L20.0,7.0L10.0,6.0L0.0,5.0Z');
  });

  it('breaks at a missing edge and draws nothing for a lone point', () => {
    const d = bandPath([0, 10, 20, 30, 40], [1, 1, null, 1, 1], [2, 2, 2, 2, null]);
    expect(d.match(/M/g)).toHaveLength(1);
    expect(d).toBe('M0.0,1.0L10.0,1.0L10.0,2.0L0.0,2.0Z');
    expect(bandPath([0, 10], [1, null], [2, 2])).toBe('');
  });
});
