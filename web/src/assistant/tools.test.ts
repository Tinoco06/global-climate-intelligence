import { beforeAll, describe, expect, it } from 'vitest';
import { tinyPackage } from '../__fixtures__/tiny';
import type { LoadedPackage } from '../types';
import {
  compare_products,
  explain_indicator,
  get_catalog,
  get_limitations,
  get_region_stats,
  get_region_timeseries,
  list_regions,
  rank_regions,
  runTool,
} from './tools';

let pkg: LoadedPackage;
beforeAll(async () => {
  pkg = await tinyPackage();
});

const sha = (file: string) => pkg.manifest.files.find((f) => f.path === file)?.sha256;

describe('assistant evidence tools', () => {
  it('get_region_stats returns the stored record and evidence ids', () => {
    const r = get_region_stats(pkg, 'spc03', 'HN-CH', '2026-01-11');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.record?.mean).toBeCloseTo(-1.3, 6);
    expect(r.data.record?.share_le_minus1).toBe(0.9);
    expect(r.data.coarse).toBe(false);
    expect(r.evidence).toEqual([
      { product: 'spc03', region: 'HN-CH', date: '2026-01-11', file: 'stats/spc03.json', sha256: sha('stats/spc03.json') },
    ]);
  });

  it('keeps a missing record as null (never 0) and flags coarse regions', () => {
    const r = get_region_stats(pkg, 'spc03', 'HN-VA', '2026-01-11');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.record).toBeNull();
    expect(r.data.coarse).toBe(true);
  });

  it('rejects unknown products, regions and dates that the product lacks', () => {
    expect(get_region_stats(pkg, 'xx', 'HN', '2026-01-01')).toMatchObject({ ok: false, error: { code: 'unknown_product' } });
    expect(get_region_stats(pkg, 'spc03', 'HN-ZZ', '2026-01-01')).toMatchObject({ ok: false, error: { code: 'unknown_region' } });
    expect(get_region_stats(pkg, 'spc03', 'HN', '2026-02-01')).toMatchObject({ ok: false, error: { code: 'date_not_available' } });
    expect(get_region_stats(pkg, 'spa03', 'HN', '2026-02-01').ok).toBe(true);
  });

  it('get_region_timeseries returns every date with nulls preserved', () => {
    const r = get_region_timeseries(pkg, 'spc03', 'HN-VA');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.points.map((p) => p.date)).toEqual(['2026-01-01', '2026-01-11', '2026-01-21']);
    expect(r.data.points[1]?.mean).toBeNull();
    expect(r.data.points[0]?.mean).toBeCloseTo(-1.1, 6);
    expect(r.evidence[0]).toMatchObject({ product: 'spc03', region: 'HN-VA', date: null, file: 'stats/spc03.json' });
  });

  it('compare_products returns the two values separately with one evidence entry per product', () => {
    const r = compare_products(pkg, 'HN-CH', '2026-01-01');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.spc03.record?.mean).toBeCloseTo(-1.4, 6);
    expect(r.data.spa03.record?.mean).toBeCloseTo(-1.35, 6);
    expect(Object.keys(r.data)).not.toContain('difference');
    expect(r.data.independence_note).toContain('ERA5');
    expect(r.evidence.map((e) => [e.product, e.file, e.sha256])).toEqual([
      ['spc03', 'stats/spc03.json', sha('stats/spc03.json')],
      ['spa03', 'stats/spa03.json', sha('stats/spa03.json')],
    ]);
  });

  it('compare_products refuses dates outside the common period', () => {
    expect(compare_products(pkg, 'HN', '2026-02-01')).toMatchObject({ ok: false, error: { code: 'date_not_in_common_period' } });
  });

  it('rank_regions orders departments by share <= -1 with missing last', () => {
    const r = rank_regions(pkg, 'spc03', '2026-01-11');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.rows.map((x) => x.region.id)).toEqual(['HN-CH', 'HN-AT', 'HN-VA']);
    expect(r.data.rows[2]?.share_le_minus1).toBeNull();
    expect(r.data.rows.map((x) => x.rank)).toEqual([1, 2, 3]);
    expect(r.evidence[0]).toMatchObject({ product: 'spc03', date: '2026-01-11', file: 'stats/spc03.json' });
    const r2 = rank_regions(pkg, 'spc03', '2026-01-01');
    if (r2.ok) expect(r2.data.rows.map((x) => x.region.id)).toEqual(['HN-CH', 'HN-VA', 'HN-AT']);
  });

  it('catalog-level tools cite catalog.json', () => {
    for (const r of [get_catalog(pkg), list_regions(pkg), get_limitations(pkg), explain_indicator(pkg, 'spa03')]) {
      expect(r.ok).toBe(true);
      expect(r.evidence[0]).toMatchObject({ file: 'catalog.json', sha256: sha('catalog.json') });
    }
    const e = explain_indicator(pkg, 'spc03');
    if (e.ok) expect(e.data.limitation_texts.map((l) => l.id)).toEqual(['partial_history', 'no_forecast']);
    const l = list_regions(pkg);
    if (l.ok) expect(l.data.regions).toHaveLength(4);
  });

  it('runTool dispatches by name', () => {
    const r = runTool(pkg, { tool: 'get_region_stats', product: 'spa03', region: 'HN', date: '2026-02-01' });
    expect(r.ok).toBe(true);
    expect(r.tool).toBe('get_region_stats');
  });
});
