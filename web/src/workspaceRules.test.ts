import { describe, expect, it } from 'vitest';
import { CATALOG } from './__fixtures__/tiny';
import {
  cameraTarget,
  initialSelection,
  mapModeFor,
  selectionForProduct,
  selectionForView,
  timelineDates,
  timelineSources,
  viewAfterRegion,
} from './workspaceRules';

describe('workspace rules', () => {
  it('opens on Honduras, CHIRPS, latest CHIRPS date', () => {
    expect(initialSelection(CATALOG)).toEqual({ product: 'spc03', region: 'HN', date: '2026-01-21' });
  });

  it('picks the map mode from the view', () => {
    expect(mapModeFor('explore', true)).toBe('spi');
    expect(mapModeFor('compare', true)).toBe('compare');
    expect(mapModeFor('outlook', true)).toBe('outlook');
    expect(mapModeFor('outlook', false)).toBe('spi');
  });

  it('offers only the common period in the compare view', () => {
    expect(timelineDates(CATALOG, 'compare', 'spa03')).toEqual(['2026-01-01', '2026-01-11', '2026-01-21']);
    expect(timelineDates(CATALOG, 'explore', 'spa03')).toEqual(['2026-01-01', '2026-01-11', '2026-01-21', '2026-02-01']);
  });

  it('builds one timeline row per source or per corridor department', () => {
    const sel = { product: 'spc03' as const, region: 'HN-AT', date: '2026-01-11' };
    expect(timelineSources(CATALOG, 'compare', sel)).toEqual([
      { id: 'spc03', product: 'spc03', region: 'HN-AT' },
      { id: 'spa03', product: 'spa03', region: 'HN-AT' },
    ]);
    expect(timelineSources(CATALOG, 'territory', sel).map((r) => r.region)).toEqual(['HN-CH', 'HN-VA']);
    expect(timelineSources(CATALOG, 'risks', sel)).toEqual([{ id: 'HN-AT', product: 'spc03', region: 'HN-AT' }]);
  });

  it('snaps to the latest common date not after the selection when entering the compare view', () => {
    const sel = { product: 'spa03' as const, region: 'HN', date: '2026-02-01' };
    expect(selectionForView(CATALOG, 'compare', sel).date).toBe('2026-01-21');
    expect(selectionForView(CATALOG, 'explore', sel)).toBe(sel);
    const common = { ...sel, date: '2026-01-11' };
    expect(selectionForView(CATALOG, 'compare', common)).toBe(common);
  });

  it('keeps the date on a source switch when the source has it, otherwise snaps back and says so', () => {
    const sel = { product: 'spa03' as const, region: 'HN', date: '2026-02-01' };
    const r = selectionForProduct(CATALOG, sel, 'spc03');
    expect(r.sel).toEqual({ product: 'spc03', region: 'HN', date: '2026-01-21' });
    expect(r.snap.snapped).toBe(true);
    const back = selectionForProduct(CATALOG, r.sel, 'spa03');
    expect(back.sel.date).toBe('2026-01-21');
    expect(back.snap.snapped).toBe(false);
  });

  it('frames the corridor in its view and the region elsewhere', () => {
    expect(cameraTarget('territory', 'HN-CH')).toBe('corridor');
    expect(cameraTarget('explore', 'HN-CH')).toBe('HN-CH');
  });

  it('leaves the Dry Corridor view only for departments outside the case', () => {
    expect(viewAfterRegion(CATALOG, 'territory', 'HN-VA')).toBe('territory');
    expect(viewAfterRegion(CATALOG, 'territory', 'HN-AT')).toBe('explore');
    expect(viewAfterRegion(CATALOG, 'risks', 'HN-AT')).toBe('risks');
  });
});
