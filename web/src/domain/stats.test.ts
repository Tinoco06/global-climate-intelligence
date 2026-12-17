import { beforeAll, describe, expect, it } from 'vitest';
import { tinyPackage } from '../__fixtures__/tiny';
import type { LoadedPackage } from '../types';
import { meanSeries, rankDepartments, recordAt } from './stats';

let pkg: LoadedPackage;
beforeAll(async () => {
  pkg = await tinyPackage();
});

describe('stats helpers', () => {
  it('recordAt distinguishes a missing date from a missing record', () => {
    const stats = pkg.stats.spc03;
    expect(recordAt(stats, 'HN-VA', '2026-01-11')).toMatchObject({ record: null, dateAvailable: true });
    expect(recordAt(stats, 'HN-VA', '2026-02-01')).toMatchObject({ record: null, dateAvailable: false });
    expect(recordAt(stats, 'HN-CH', '2026-01-01').record?.mean).toBeCloseTo(-1.4, 6);
  });
  it('meanSeries keeps nulls', () => {
    expect(meanSeries(pkg.stats.spc03, 'HN-VA').map((p) => p.mean === null)).toEqual([false, true, false]);
  });
  it('rankDepartments excludes the country and sorts descending', () => {
    const rows = rankDepartments(pkg.catalog, pkg.stats.spc03, '2026-01-01');
    expect(rows.map((r) => r.region.id)).toEqual(['HN-CH', 'HN-VA', 'HN-AT']);
    expect(rows.find((r) => r.region.id === 'HN-VA')?.coarse).toBe(true);
  });
});
