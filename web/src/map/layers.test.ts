import { describe, expect, it } from 'vitest';
import type { BoundaryProps, FeatureCollection } from '../types';
import { outlines, traceGradient } from './layers';

const ring = (w: number) => [[w, 0], [w + 1, 0], [w + 1, 1], [w, 0]];
const feature = (id: string, level: string, type: string, coordinates: unknown) => ({
  type: 'Feature' as const,
  properties: { id, name: id, level, area_km2: 1, demo: false },
  geometry: { type, coordinates },
});
const boundaries: FeatureCollection<BoundaryProps> = {
  type: 'FeatureCollection',
  features: [feature('HN', 'country', 'Polygon', [ring(0)]), feature('A', 'department', 'Polygon', [ring(1)]), feature('B', 'department', 'MultiPolygon', [[ring(2)], [ring(5)]])],
};

describe('outlines', () => {
  it('gives one line per ring of the chosen departments, islands included', () => {
    const { features } = outlines(boundaries, ['B']);
    expect(features.map((f) => [f.properties.id, f.geometry.type])).toEqual([['B', 'LineString'], ['B', 'LineString']]);
    expect(features[1]!.geometry.coordinates).toEqual(ring(5));
  });

  it('is empty without a selection and never includes the country', () => {
    expect(outlines(boundaries, []).features).toEqual([]);
    expect(outlines(boundaries, ['HN']).features).toEqual([]);
  });
});

describe('traceGradient', () => {
  it('runs from nothing to the whole line, always with a valid stop', () => {
    expect(traceGradient('#fff', 0)).toEqual(['step', ['line-progress'], 'rgba(0, 0, 0, 0)', 1, 'rgba(0, 0, 0, 0)']);
    expect(traceGradient('#fff', 0.4)).toEqual(['step', ['line-progress'], '#fff', 0.4, 'rgba(0, 0, 0, 0)']);
    expect(traceGradient('#fff', 1)).toEqual(['step', ['line-progress'], '#fff', 1, '#fff']);
  });
});
