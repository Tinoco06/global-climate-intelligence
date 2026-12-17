import { describe, expect, it } from 'vitest';
import { LEGEND } from '../__fixtures__/tiny';
import { classIndex, classOf, colorOf } from './legend';

const id = (v: number | null) => classOf(v, LEGEND)?.id ?? null;

describe('legend classification', () => {
  it('puts exact edges in the class the catalog conventions define', () => {
    expect(id(-2)).toBe('dry_3'); // v <= -2
    expect(id(-1.5)).toBe('dry_2'); // -2 < v <= -1.5
    expect(id(-1)).toBe('dry_1'); // -1.5 < v <= -1
    expect(id(1)).toBe('wet_1'); // 1 <= v < 1.5
    expect(id(1.5)).toBe('wet_2'); // 1.5 <= v < 2
    expect(id(2)).toBe('wet_3'); // v >= 2
  });
  it('handles values just inside each edge', () => {
    expect(id(-2.0001)).toBe('dry_3');
    expect(id(-1.9999)).toBe('dry_2');
    expect(id(-1.4999)).toBe('dry_1');
    expect(id(-0.9999)).toBe('normal');
    expect(id(0)).toBe('normal');
    expect(id(0.9999)).toBe('normal');
    expect(id(1.4999)).toBe('wet_1');
    expect(id(1.9999)).toBe('wet_2');
    expect(id(5)).toBe('wet_3');
    expect(id(-7)).toBe('dry_3');
  });
  it('treats null / undefined / NaN as no data, never as 0', () => {
    expect(classIndex(null, LEGEND)).toBe(-1);
    expect(classIndex(undefined, LEGEND)).toBe(-1);
    expect(classIndex(Number.NaN, LEGEND)).toBe(-1);
    expect(colorOf(null, LEGEND)).toBe(LEGEND.no_data_color);
    expect(colorOf(0, LEGEND)).toBe('#f2f0e6');
  });
  it('returns the class index in legend order', () => {
    expect(classIndex(-2, LEGEND)).toBe(0);
    expect(classIndex(2, LEGEND)).toBe(6);
  });
});
