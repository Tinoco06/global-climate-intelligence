import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { tinyPackage } from '../__fixtures__/tiny';
import type { LoadedPackage } from '../types';
import { HoverStore } from './hover';
import type { MapEngine } from './MapEngine';
import { MapLabels } from './MapLabels';
import { MapStage } from './MapStage';
import { DEFAULT_MAP_OPTIONS } from './options';
import type { MapView } from './types';

vi.mock('./MapEngine', () => ({ MapEngine: class {} }));

const outlook = { source: 'ecmwf', variable: 'precip', target: '2026-02' } as unknown as MapView['outlook'];
const view: MapView = { mode: 'spi', product: 'spc03', date: '2026-01-01', outlook };
const engine = { isInside: () => true, field: () => null } as unknown as MapEngine;
const valle = {
  type: 'Feature',
  id: 1,
  properties: { id: 'HN-VA', name: 'Valle', level: 'department', area_km2: 1600, demo: false },
  geometry: { type: 'Polygon', coordinates: [[[-88, 13], [-87, 13], [-87, 14], [-88, 14], [-88, 13]]] },
};

let pkg: LoadedPackage;
beforeEach(async () => {
  pkg = await tinyPackage();
  pkg = { ...pkg, boundaries: { ...pkg.boundaries, features: [...pkg.boundaries.features, valle] as never } };
});

/** What both take of the workspace: Honduras, drawn as smooth fields, with nothing chosen. */
const shared = () => ({ pkg, theme: 'dark' as const, options: DEFAULT_MAP_OPTIONS, region: 'HN', corridorIds: null, divider: 0.5, hover: new HoverStore() });

describe('MapLabels', () => {
  const render = (shown: boolean) => renderToStaticMarkup(createElement(MapLabels, { ...shared(), engine, view, veil: 0.4, shown, onSelect: () => undefined }));

  it('says in words what the map shows under the name of each department', () => {
    const names = render(true).match(/<button[^>]*>/g) ?? [];
    expect(names.length).toBe(1);
    expect(names[0]).toMatch(/aria-label="Valle[^"]*−1[.,]1/);
  });

  it('lets no name take the focus while the map is not shown yet', () => {
    expect(render(false)).toMatch(/^<div class="mlabels" inert=""/);
    expect(render(true)).not.toContain('inert');
  });
});

describe('MapStage', () => {
  it('lets the map take no focus before it is shown', () => {
    const none = () => undefined;
    const html = renderToStaticMarkup(
      createElement(MapStage, {
        ...shared(),
        mode: 'spi',
        product: 'spc03',
        date: '2026-01-01',
        cellId: null,
        outlook,
        onOptions: none,
        camera: { target: 'HN', n: 0 },
        onDivider: none,
        onSelectRegion: none,
        onSelectCell: none,
        dateFade: 240,
        chromeRoot: { current: null },
        onReady: none,
      }),
    );
    expect(html).toMatch(/^<div class="mapstage" data-map="loading"><div class="mapstage-canvas" inert=""/);
  });
});
