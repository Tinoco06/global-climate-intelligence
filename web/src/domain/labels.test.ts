import { describe, expect, it } from 'vitest';
import { labelPoint, placeLabels, polygonsOf, type PolygonRings } from './labels';

function contains([x, y]: [number, number], ring: [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number];
    const [xj, yj] = ring[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

describe('labelPoint', () => {
  it('puts the label of a concave U shape inside one of its arms, never in the notch', () => {
    // U shape: the bbox centre (-86, 14.5) lies in the notch, outside the polygon
    const u: PolygonRings = [[[-88, 13], [-84, 13], [-84, 16], [-85, 16], [-85, 14], [-87, 14], [-87, 16], [-88, 16], [-88, 13]]];
    const p = labelPoint([u]);
    expect(contains(p, u[0] as [number, number][])).toBe(true);
  });

  it('uses the largest polygon of a multipolygon (main island, not the islets)', () => {
    const big: PolygonRings = [[[-86.6, 16.25], [-86.2, 16.25], [-86.2, 16.45], [-86.6, 16.45], [-86.6, 16.25]]];
    const islet: PolygonRings = [[[-85.9, 16.4], [-85.88, 16.4], [-85.88, 16.42], [-85.9, 16.42], [-85.9, 16.4]]];
    const [lon] = labelPoint([islet, big]);
    expect(lon).toBeGreaterThan(-86.6);
    expect(lon).toBeLessThan(-86.2);
  });

  it('reads Polygon and MultiPolygon geometries and ignores anything else', () => {
    expect(polygonsOf({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] })).toHaveLength(1);
    expect(polygonsOf({ type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[2, 2], [3, 2], [3, 3], [2, 2]]]] })).toHaveLength(2);
    expect(polygonsOf({ type: 'Point', coordinates: [0, 0] })).toEqual([]);
    expect(polygonsOf(null)).toEqual([]);
  });
});

describe('placeLabels', () => {
  const box = (id: string, x: number, priority: number, force = false) => ({ id, x, y: 50, w: 60, h: 14, priority, force });

  it('hides the lower-priority label of two that overlap', () => {
    expect([...placeLabels([box('a', 100, 1), box('b', 120, 2)])]).toEqual(['b']);
  });

  it('shows labels that do not overlap', () => {
    expect(placeLabels([box('a', 100, 1), box('b', 300, 2)]).size).toBe(2);
  });

  it('always shows a forced label (the selected department), even over a higher-priority one', () => {
    const shown = placeLabels([box('big', 100, 10), box('selected', 110, 1, true)]);
    expect(shown.has('selected')).toBe(true);
    expect(shown.has('big')).toBe(false);
  });
});
