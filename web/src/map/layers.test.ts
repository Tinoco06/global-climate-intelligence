import { describe, expect, it, vi } from 'vitest';
import type * as maplibregl from 'maplibre-gl';
import type { LoadedPackage } from '../types';
import { addClimate, addGeography, markCell } from './layers';
import { MAP_PALETTES } from './palette';

interface Layer {
  id: string;
  type: string;
  source?: string;
  filter?: unknown;
  layout?: { visibility?: string };
}

/** The sources and layers of the geography, as the map is told to make them. */
const geography = (context: string[]) => {
  const sources = new Map<string, { data: { features: { properties: { level: string } }[] } }>();
  const layers: Layer[] = [];
  const map = {
    addSource: (id: string, source: never) => sources.set(id, source),
    addLayer: (layer: Layer) => layers.push(layer),
    getLayersOrder: () => [],
  } as unknown as maplibregl.Map;
  const collection = (levels: string[]) => ({ type: 'FeatureCollection', features: levels.map((level) => ({ properties: { level }, geometry: { type: 'Polygon', coordinates: [] } })) });
  const custom = { id: 'custom', type: 'custom', render: vi.fn() } as unknown as maplibregl.CustomLayerInterface;
  const pkg = { boundaries: collection(['country', 'department']), context: context.length ? collection(context) : null };
  addGeography(map, pkg as unknown as LoadedPackage, MAP_PALETTES.dark, custom, custom);
  return { sources, layers };
};

describe('addGeography', () => {
  it('keeps the neighbours with the boundaries: every source with something to show takes its time in every frame', () => {
    const { sources, layers } = geography(['context']);
    expect([...sources.keys()]).toEqual(['boundaries', 'graticule', 'cell-sel']);
    expect(sources.get('boundaries')!.data.features.map((f) => f.properties.level)).toEqual(['country', 'department', 'context']);
    const shown = (level: string) => layers.filter((l) => l.source === 'boundaries' && JSON.stringify(l.filter) === JSON.stringify(['==', ['get', 'level'], level])).map((l) => l.id);
    expect(shown('context')).toEqual(['context-fill', 'context-line']);
    expect(shown('department')).toEqual(['dept-line']);
    expect(shown('country')).toEqual(['hn-shadow', 'hn-land', 'hn-halo', 'hn-line']);
    expect(layers.filter((l) => l.source === 'boundaries')).toHaveLength(7);
  });

  it('draws no neighbours when the package has none', () => {
    const { sources, layers } = geography([]);
    expect(sources.get('boundaries')!.data.features).toHaveLength(2);
    expect(layers.map((l) => l.id)).not.toContain('context-fill');
  });

  it('has no symbols or circles: the 3D view leaves out the depth pass that hides them behind the ground', () => {
    const types: string[] = [];
    const map = {
      addSource: vi.fn(),
      addLayer: ({ type }: { type: string }) => types.push(type),
      getLayersOrder: () => [],
    } as unknown as maplibregl.Map;
    const boundaries = { type: 'FeatureCollection', features: [] };
    const custom = { id: 'custom', type: 'custom', render: vi.fn() } as unknown as maplibregl.CustomLayerInterface;
    addGeography(map, { boundaries, context: boundaries } as unknown as LoadedPackage, MAP_PALETTES.dark, custom, custom);
    expect(types.length).toBeGreaterThan(5);
    expect(types.filter((t) => t === 'symbol' || t === 'circle')).toEqual([]);
  });
});

describe('markCell', () => {
  const setData = vi.fn();
  const visibility = new Map<string, string>();
  const map = {
    getSource: () => ({ setData }),
    setLayoutProperty: (id: string, _: string, value: string) => visibility.set(id, value),
  } as unknown as maplibregl.Map;
  const cell = { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [] } } as const;

  it('has nothing to show until a cell is pinned', () => {
    const marks = geography([]).layers.filter((l) => l.source === 'cell-sel');
    expect(marks.map((l) => l.layout?.visibility)).toEqual(['none', 'none']);
  });

  it('shows the footprint of the pinned cell, and hides it with the pin', () => {
    markCell(map, cell);
    expect(setData.mock.lastCall![0].features).toEqual([cell]);
    expect([...visibility.values()]).toEqual(['visible', 'visible']);
    markCell(map, null);
    expect(setData.mock.lastCall![0].features).toEqual([]);
    expect([...visibility.values()]).toEqual(['none', 'none']);
  });

  it('waits for the map to have its layers', () => {
    expect(() => markCell({ getSource: () => undefined } as unknown as maplibregl.Map, cell)).not.toThrow();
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
