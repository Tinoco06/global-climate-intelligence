import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { BoundaryProps, FeatureCollection } from '../types';
import { labelPoint, polygonsOf } from '../domain/labels';
import { regionFinder } from './regions';

const ring = (w: number, s: number, e: number, n: number) => [[w, s], [e, s], [e, n], [w, n], [w, s]];
const feature = (id: string, level: string, coordinates: unknown, type = 'Polygon') => ({
  type: 'Feature' as const,
  properties: { id, name: id, level, area_km2: 1, demo: false },
  geometry: { type, coordinates },
});

const boundaries: FeatureCollection<BoundaryProps> = {
  type: 'FeatureCollection',
  features: [
    feature('HN', 'country', [ring(0, 0, 10, 10)]),
    feature('A', 'department', [ring(0, 0, 5, 10), ring(1, 1, 2, 2)]),
    feature('B', 'department', [[ring(5, 0, 10, 10)], [ring(12, 0, 13, 1)]], 'MultiPolygon'),
  ],
};

describe('regionFinder', () => {
  const at = regionFinder(boundaries);

  it('names the department under a position, islands included', () => {
    expect(at(3, 5)).toBe('A');
    expect(at(7, 5)).toBe('B');
    expect(at(12.5, 0.5)).toBe('B');
  });

  it('finds nothing in a hole, at sea or beyond the country', () => {
    expect(at(1.5, 1.5)).toBeNull();
    expect(at(11, 0.5)).toBeNull();
    expect(at(-1, 5)).toBeNull();
  });
});

const FILE = new URL('../../public/data/boundaries.geojson', import.meta.url);

describe.skipIf(!existsSync(FILE))('published boundaries', () => {
  it('finds each of the 18 departments at its own label point', () => {
    const fc = JSON.parse(readFileSync(FILE, 'utf8')) as FeatureCollection<BoundaryProps>;
    const at = regionFinder(fc);
    const departments = fc.features.filter((f) => f.properties.level === 'department');
    expect(departments).toHaveLength(18);
    for (const f of departments) expect(at(...labelPoint(polygonsOf(f.geometry)))).toBe(f.properties.id);
  });
});
