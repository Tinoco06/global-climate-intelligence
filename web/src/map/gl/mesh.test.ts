import { describe, expect, it } from 'vitest';
import { latitudeOf, mercatorX, mercatorY, meshArea, triangulate } from './mesh';

const box = (w: number, s: number, e: number, n: number): [number, number][] => [
  [w, s],
  [e, s],
  [e, n],
  [w, n],
  [w, s],
];
const boxArea = (w: number, s: number, e: number, n: number) => (mercatorX(e) - mercatorX(w)) * (mercatorY(s) - mercatorY(n));

describe('mercator', () => {
  it('matches known positions and inverts exactly', () => {
    expect(mercatorX(-180)).toBe(0);
    expect(mercatorY(0)).toBeCloseTo(0.5, 12);
    for (const lat of [10.5, 13.3, 15.199, 17.4]) expect(latitudeOf(mercatorY(lat))).toBeCloseTo(lat, 10);
  });
});

describe('triangulate', () => {
  it('covers exactly the polygon area, with its holes left out', () => {
    const mesh = triangulate([{ type: 'Polygon', coordinates: [box(-88, 14, -86, 16), [...box(-87.5, 14.5, -87, 15)].reverse()] }]);
    expect(meshArea(mesh) / (boxArea(-88, 14, -86, 16) - boxArea(-87.5, 14.5, -87, 15))).toBeCloseTo(1, 3);
  });

  it('draws every part of a multipolygon (mainland and islands)', () => {
    const mesh = triangulate([{ type: 'MultiPolygon', coordinates: [[box(-88, 14, -87, 15)], [box(-86, 16, -85.5, 16.2)]] }]);
    expect(mesh.indices).toHaveLength(12);
    expect(Math.max(...mesh.indices)).toBeLessThan(mesh.positions.length / 2);
    expect(meshArea(mesh) / (boxArea(-88, 14, -87, 15) + boxArea(-86, 16, -85.5, 16.2))).toBeCloseTo(1, 3);
  });

  it('refuses a boundary with nothing to draw', () => {
    expect(() => triangulate([null, { type: 'Point', coordinates: [0, 0] }])).toThrow();
  });
});
