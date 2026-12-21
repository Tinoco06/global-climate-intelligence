import { beforeAll, describe, expect, it } from 'vitest';
import { tinyBaseWithEnso, tinyPackage, tinyYear } from '../__fixtures__/tiny';
import { yearView } from '../domain/yearView';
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
  TOOL_NAMES,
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

describe('assistant tools on a year of the 2.x package (the year shown only)', () => {
  let v: LoadedPackage;
  beforeAll(async () => {
    const { tinyBase, tinyYear } = await import('../__fixtures__/tiny');
    const { yearView } = await import('../domain/yearView');
    v = yearView(await tinyBase(), await tinyYear(2025));
  });

  it('reads the year shown: its dates, its 36 periods, and no date of another year', () => {
    const ok = get_region_stats(v, 'spc03', 'HN-CH', '2025-01-11');
    expect(ok.ok).toBe(true);
    expect(get_region_stats(v, 'spc03', 'HN-CH', '2026-01-11')).toMatchObject({ ok: false, error: { code: 'date_not_available' } });
    const ts = get_region_timeseries(v, 'spc03', 'HN');
    expect(ts.ok && ts.data.points).toHaveLength(36);
  });

  it('names the file of that year as evidence, with the SHA-256 the manifest lists', () => {
    const r = get_region_stats(v, 'spc03', 'HN-CH', '2025-01-11');
    expect(r.ok && r.evidence[0]?.file).toBe('stats/spc03_2025.json');
    const want = v.manifest.files.find((f) => f.path === 'stats/spc03_2025.json')?.sha256;
    expect(want).toMatch(/^[0-9a-f]{64}$/);
    expect(r.evidence[0]?.sha256).toBe(want);
    const c = compare_products(v, 'HN', '2025-01-11');
    expect(c.evidence.map((e) => e.file)).toEqual(['stats/spc03_2025.json', 'stats/spa03_2025.json']);
  });

  it('the catalog summary is the shown year, complete for it', () => {
    const r = get_catalog(v);
    expect(r.ok && r.data.year).toBe(2025);
    expect(r.ok && r.data.products.map((p) => [p.available_dekads, p.coverage_status])).toEqual([
      [36, 'complete'],
      [36, 'complete'],
    ]);
  });

  it('rank_regions and get_limitations keep working', () => {
    expect(rank_regions(v, 'spc03', '2025-07-21').ok).toBe(true);
    expect(get_limitations(v).ok).toBe(true);
  });
});

describe('assistant tools: no ENSO analog tool (ADR-0025 §8)', () => {
  it('has no tool that reads the El Niño analog years or the RONI', () => {
    expect(TOOL_NAMES.filter((n) => /enso|analog|nino|niño|roni|el_nino/i.test(n))).toEqual([]);
  });

  it('does not expose the ENSO section through the tools that read the catalog', async () => {
    const withEnso = yearView(await tinyBaseWithEnso(), await tinyYear(2026));
    expect(withEnso.history?.catalog.enso?.status).toBe('available');
    const text = JSON.stringify([get_catalog(withEnso), get_limitations(withEnso), list_regions(withEnso)]);
    expect(text).not.toMatch(/enso|roni|análog|analog/i);
  });
});
