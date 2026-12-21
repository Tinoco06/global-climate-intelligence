import { describe, expect, it } from 'vitest';
import { tinyBase, tinyYear } from '../__fixtures__/tiny';
import { isPartialYear, yearView } from './yearView';
import { commonPeriodDates, productDates, productOf } from './dates';
import type { LoadedBase, YearData } from '../types';

function deepFreeze<T>(o: T): T {
  if (o && typeof o === 'object') {
    Object.values(o as object).forEach(deepFreeze);
    Object.freeze(o);
  }
  return o;
}

async function views() {
  const base = await tinyBase();
  const y2025 = await tinyYear(2025);
  const y2026 = await tinyYear(2026);
  return { base, y2025, y2026, v2025: yearView(base, y2025), v2026: yearView(base, y2026) };
}

describe('yearView', () => {
  it('a complete year has its 36 dates for each source, a complete coverage and no "partial"', async () => {
    const { v2025 } = await views();
    const { catalog } = v2025;
    expect(catalog.year).toBe(2025);
    expect(productDates(catalog, 'spc03')).toHaveLength(36);
    expect(productDates(catalog, 'spa03')).toHaveLength(36);
    expect(productDates(catalog, 'spc03').every((d) => d.startsWith('2025-'))).toBe(true);
    for (const p of catalog.products) {
      expect(p.coverage.status).toBe('complete');
      expect(p.coverage.first).toBe('2025-01-01');
      expect(p.coverage.last).toBe('2025-12-21');
      expect(p.coverage.available_dekads).toBe(36);
      expect(p.coverage.expected_dekads_per_year).toBe(36);
    }
    expect(isPartialYear(catalog)).toBe(false);
  });

  it('the last year is partial and holds only the dates it has', async () => {
    const { v2026 } = await views();
    const { catalog } = v2026;
    expect(catalog.year).toBe(2026);
    expect(productDates(catalog, 'spc03')).toEqual(['2026-01-01', '2026-01-11', '2026-01-21']);
    expect(productDates(catalog, 'spa03')).toEqual(['2026-01-01', '2026-01-11', '2026-01-21', '2026-02-01']);
    expect(productOf(catalog, 'spc03').coverage).toMatchObject({ status: 'partial', first: '2026-01-01', last: '2026-01-21', available_dekads: 3 });
    expect(productOf(catalog, 'spa03').coverage).toMatchObject({ status: 'partial', last: '2026-02-01', available_dekads: 4 });
    expect(isPartialYear(catalog)).toBe(true);
  });

  it('the common period is the year\'s own, from the products\' own dates', async () => {
    const { v2025, v2026 } = await views();
    expect(v2025.catalog.common_period.dates).toHaveLength(36);
    expect(v2025.catalog.common_period).toMatchObject({ first: '2025-01-01', last: '2025-12-21' });
    expect(v2026.catalog.common_period.dates).toEqual(['2026-01-01', '2026-01-11', '2026-01-21']);
    expect(v2026.catalog.common_period).toMatchObject({ first: '2026-01-01', last: '2026-01-21' });
    expect(commonPeriodDates(v2026.catalog)).toEqual(v2026.catalog.common_period.dates);
    expect(commonPeriodDates(v2025.catalog)).toEqual(v2025.catalog.common_period.dates);
  });

  it('takes the stats and values of that year, aligned with its dates', async () => {
    const { v2025, v2026, y2025 } = await views();
    expect(v2025.stats.spc03).toBe(y2025.stats.spc03);
    expect(v2025.stats.spc03.dates).toEqual(productDates(v2025.catalog, 'spc03'));
    expect(v2025.values.spa03.year).toBe(2025);
    expect(v2026.values.spc03.dates).toEqual(productDates(v2026.catalog, 'spc03'));
  });

  it('maps the year\'s source record to the field names the views read, and does not mix years', async () => {
    const { v2025, v2026 } = await views();
    const s25 = productOf(v2025.catalog, 'spc03').source;
    const s26 = productOf(v2026.catalog, 'spc03').source;
    expect(s25).toMatchObject({ synthetic: false, filename: 'spi-chirps_2025.nc', etag: '"etag-spc03-2025"', retrieved_utc: '2026-12-19T10:00:00Z', file_bytes: 3025 });
    expect(s26.filename).toBe('spi-chirps_2026.nc');
    expect(s26.etag).toBe('"etag-spc03-2026"');
    expect(productOf(v2025.catalog, 'spa03').source.filename).toBe('spi-era5_2025.nc');
  });

  it('carries no multi-year fields into the view and keeps the whole record in `history`', async () => {
    const { base, v2025 } = await views();
    expect('years' in v2025.catalog).toBe(false);
    expect('default_year' in v2025.catalog).toBe(false);
    expect('sources' in v2025.catalog.products[0]!).toBe(false);
    expect(v2025.history?.catalog).toBe(base.catalog);
    expect(v2025.history?.manifest).toBe(base.manifest);
    expect(v2025.manifest.year).toBe(2025);
    expect(v2025.manifest.package_id).toBe('tiny-test-2');
    expect(v2025.manifest.inputs.every((i) => i.sha256.length === 64)).toBe(true);
    expect(v2025.manifest.inputs).toHaveLength(2);
    // the assistant's evidence can find any file of the package in the manifest
    expect(v2025.manifest.files).toBe(base.manifest.files);
  });

  it('merges the verified files of the start with those of the year', async () => {
    const { v2025, y2025 } = await views();
    expect(v2025.verified['stats/spc03_2025.json']).toBe(y2025.verified['stats/spc03_2025.json']);
    expect(v2025.verified['catalog.json']).toMatch(/^[0-9a-f]{64}$/);
  });

  it('does not mutate the package, the year data or any shared object', async () => {
    const base: LoadedBase = deepFreeze(await tinyBase());
    const data: YearData = deepFreeze(await tinyYear(2025));
    const before = JSON.stringify([base.catalog, base.manifest, data.stats]);
    const v = yearView(base, data);
    expect(JSON.stringify([base.catalog, base.manifest, data.stats])).toBe(before);
    expect(base.catalog.products[0]!.temporal.dates).toHaveLength(36 + 3);
    expect(v.catalog.products[0]!.temporal.dates).toHaveLength(36);
  });

  it('refuses a year the catalog does not have', async () => {
    const base = await tinyBase();
    const data = { ...(await tinyYear(2025)), year: 1999 };
    expect(() => yearView(base, data)).toThrow(/1999/);
  });

  it('never fills a gap: an incomplete year keeps only the dates it has and is partial', async () => {
    const base = await tinyBase();
    const gap = '2025-03-11';
    const cat = JSON.parse(JSON.stringify(base.catalog)) as typeof base.catalog;
    for (const p of cat.products) {
      p.temporal.dates = p.temporal.dates.filter((d) => d !== gap);
      const yc = p.coverage.years.find((y) => y.year === 2025)!;
      yc.status = 'incomplete';
      yc.available = 35;
      p.coverage.missing_dates = [gap];
    }
    const v = yearView({ ...base, catalog: cat }, await tinyYear(2025));
    expect(productDates(v.catalog, 'spc03')).toHaveLength(35);
    expect(productDates(v.catalog, 'spc03')).not.toContain(gap);
    expect(productOf(v.catalog, 'spc03').coverage.status).toBe('partial');
    expect(productOf(v.catalog, 'spc03').coverage.available_dekads).toBe(35);
  });
});
