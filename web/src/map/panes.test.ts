import { describe, expect, it } from 'vitest';
import type { LoadedPackage } from '../types';
import { fieldOn, panesFor } from './panes';
import { productOn, type MapView } from './types';

const pkg = {
  values: { spc03: { dates: ['2026-01-01', '2026-01-11'] }, spa03: { dates: ['2026-01-01', '2026-01-11', '2026-01-21'] } },
  outlook: { files: { iri_precip: {} }, cells: {} },
} as unknown as LoadedPackage;

const view = (v: Partial<MapView>): MapView => ({ mode: 'spi', product: 'spc03', date: '2026-01-11', outlook: { source: 'iri', variable: 'precip' }, ...v });

describe('panesFor', () => {
  it('draws one source in the single view', () => {
    expect(panesFor(pkg, view({}))).toEqual({ left: { field: 'spc03', layer: 1 }, right: null });
    expect(panesFor(pkg, view({ product: 'spa03' }))).toEqual({ left: { field: 'spa03', layer: 1 }, right: null });
  });

  it('draws nothing for a date the source does not have, rather than a neighbouring one', () => {
    expect(panesFor(pkg, view({ date: '2026-01-21' })).left).toBeNull();
    expect(panesFor(pkg, view({ date: '2026-01-21', product: 'spa03' })).left).toEqual({ field: 'spa03', layer: 2 });
  });

  it('keeps each source on its own side in the compare view, whatever the selected source', () => {
    const v = view({ mode: 'compare', product: 'spa03' });
    expect(panesFor(pkg, v)).toEqual({ left: { field: 'spc03', layer: 1 }, right: { field: 'spa03', layer: 1 } });
    expect([productOn(v, 'left'), productOn(v, 'right')]).toEqual(['spc03', 'spa03']);
    expect([fieldOn(v, 'left'), fieldOn(v, 'right')]).toEqual(['spc03', 'spa03']);
  });

  it('shows the chosen outlook, or nothing when the package lacks it', () => {
    expect(panesFor(pkg, view({ mode: 'outlook' })).left).toEqual({ field: 'outlook:iri:precip', layer: 0 });
    expect(panesFor(pkg, view({ mode: 'outlook', outlook: { source: 'nmme', variable: 'temp' } })).left).toBeNull();
    expect(productOn(view({ mode: 'outlook' }), 'left')).toBeNull();
  });
});
