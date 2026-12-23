import { describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import type { BoundaryProps, FeatureCollection } from '../types';
import { addClimate, outlines, traceGradient } from './layers';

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

describe('addClimate', () => {
  const climate = { id: 'climate', type: 'custom', render: vi.fn() } as unknown as maplibregl.CustomLayerInterface;
  const placed = (layers: string[]) => {
    const addLayer = vi.fn();
    addClimate({ getLayersOrder: () => layers, addLayer } as unknown as maplibregl.Map, climate);
    return addLayer.mock.calls[0]![1] as string | undefined;
  };

  it('puts the data on top while the map has nothing over the ground yet', () => {
    expect(placed(['bg', 'hn-land'])).toBeUndefined();
  });

  it('puts the data back under the shading and the lines when the map had to rebuild its style', () => {
    expect(placed(['bg', 'hn-land', 'relief', 'contour-minor', 'dept-line'])).toBe('relief');
  });
});
