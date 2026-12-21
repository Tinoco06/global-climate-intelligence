import { describe, expect, it } from 'vitest';
import type { LoadedPackage } from '../types';
import { fieldOn, panesFor } from './panes';
import { productOn, type MapView } from './types';

const pkg = {
  values: { spc03: { dates: ['2026-01-01', '2026-01-11'] }, spa03: { dates: ['2026-01-01', '2026-01-11', '2026-01-21'] } },
  outlook: { seasons: [], default_target: '2027-01', files: { 'iri_precip_2027-01': {}, 'nmme_precip_2027-02': {} }, cells: {} },
} as unknown as LoadedPackage;

const view = (v: Partial<MapView>): MapView => ({ mode: 'spi', product: 'spc03', date: '2026-01-11', outlook: { source: 'iri', variable: 'precip', target: '2027-01' }, ...v });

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
    expect(panesFor(pkg, view({ mode: 'outlook' })).left).toEqual({ field: 'outlook:iri:precip:2027-01', layer: 0 });
    expect(panesFor(pkg, view({ mode: 'outlook', outlook: { source: 'nmme', variable: 'temp', target: '2027-01' } })).left).toBeNull();
    expect(productOn(view({ mode: 'outlook' }), 'left')).toBeNull();
  });

  it('follows the chosen season, and draws nothing for a season a source does not have', () => {
    const season = (target: string, source: 'iri' | 'nmme') => view({ mode: 'outlook', outlook: { source, variable: 'precip', target } });
    expect(panesFor(pkg, season('2027-02', 'nmme')).left).toEqual({ field: 'outlook:nmme:precip:2027-02', layer: 0 });
    expect(panesFor(pkg, season('2027-02', 'iri')).left).toBeNull();
    expect(fieldOn(season('2027-02', 'nmme'), 'left')).toBe('outlook:nmme:precip:2027-02');
  });
});
