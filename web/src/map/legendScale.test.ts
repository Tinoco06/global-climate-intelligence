import { describe, expect, it } from 'vitest';
import type { Legend } from '../types';
import { edgeLabeled, edgePosition, valuePosition } from './legendScale';
import type { RenderMode } from './options';

const bounds: [number | null, number | null][] = [[null, -2], [-2, -1.5], [-1.5, -1], [-1, 1], [1, 1.5], [1.5, 2], [2, null]];
const legend = { classes: bounds.map(([min, max], i) => ({ id: `c${i}`, min, max })) } as unknown as Legend;
const EDGES = [0, 1, 2, 3, 4, 5];
const written = (render: RenderMode) => EDGES.filter((i) => edgeLabeled(legend, i, render));

describe('legend scale', () => {
  it('spaces class edges by value in the smooth view and evenly in the native one', () => {
    expect(edgePosition(legend, 0, 'smooth')).toBeCloseTo(1 / 6);
    expect(edgePosition(legend, 2, 'smooth')).toBeCloseTo(2 / 6);
    expect(edgePosition(legend, 3, 'smooth')).toBeCloseTo(4 / 6);
    expect(edgePosition(legend, 0, 'native')).toBeCloseTo(1 / 7);
    expect(edgePosition(legend, 5, 'native')).toBeCloseTo(6 / 7);
  });

  it('keeps a value inside the segment of the class the engine gave it', () => {
    // −1.0004 belongs to class 2 but its display value is −1: the mark stays in segment 2
    const p = valuePosition(legend, -1, 2, 'native');
    expect(p).toBeGreaterThan(2 / 7);
    expect(p).toBeLessThan(3 / 7);
    expect(valuePosition(legend, -4.2, 0, 'native')).toBeCloseTo(0.5 / 7);
    expect(valuePosition(legend, 0, 3, 'native')).toBeCloseTo(3.5 / 7);
  });

  it('places a value along the axis in the smooth view, limited to its ends', () => {
    expect(valuePosition(legend, 0, 3, 'smooth')).toBeCloseTo(0.5);
    expect(valuePosition(legend, -4.2, 0, 'smooth')).toBe(0);
    expect(valuePosition(legend, 3.4, 6, 'smooth')).toBe(1);
  });

  it('writes every edge between equal segments, and only the whole values along the axis', () => {
    expect(written('native').map((i) => legend.classes[i]?.max)).toEqual([-2, -1.5, -1, 1, 1.5, 2]);
    // ±1.5 sit half a unit from their neighbours on the value axis: they stay unwritten notches
    expect(written('smooth').map((i) => legend.classes[i]?.max)).toEqual([-2, -1, 1, 2]);
  });

  it('never writes the open end of the scale', () => {
    expect(edgeLabeled(legend, 6, 'native')).toBe(false);
    expect(edgeLabeled(legend, 6, 'smooth')).toBe(false);
  });

  it('keeps written edges at least a seventh of the bar apart, so their numbers never touch', () => {
    for (const render of ['smooth', 'native'] as const) {
      const at = written(render).map((i) => edgePosition(legend, i, render));
      for (let k = 1; k < at.length; k++) expect((at[k] ?? 0) - (at[k - 1] ?? 0)).toBeGreaterThanOrEqual(1 / 7 - 1e-9);
    }
  });
});
