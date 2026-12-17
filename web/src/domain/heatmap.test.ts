import { describe, expect, it } from 'vitest';
import { tinyPackage } from '../__fixtures__/tiny';
import { departmentHeatmap } from './heatmap';

describe('departmentHeatmap', () => {
  it('has one row per department and one column per product date, with the engine means', async () => {
    const pkg = await tinyPackage();
    const h = departmentHeatmap(pkg.catalog, pkg.stats.spc03);
    expect(h.dates).toEqual(pkg.stats.spc03.dates);
    expect(h.rows.map((r) => r.region.id)).toEqual(['HN-AT', 'HN-CH', 'HN-VA']);
    const ch = h.rows.find((r) => r.region.id === 'HN-CH');
    expect(ch?.means[0]).toBeCloseTo(-1.4);
    // −1.4 falls in "−1.5 a −1" (index 2)
    expect(ch?.classes[0]).toBe(2);
  });

  it('keeps a missing record as no data (class −1, mean null)', async () => {
    const pkg = await tinyPackage();
    const va = departmentHeatmap(pkg.catalog, pkg.stats.spc03).rows.find((r) => r.region.id === 'HN-VA');
    expect(va?.means[1]).toBeNull();
    expect(va?.classes[1]).toBe(-1);
  });

  it('orders the rows as asked, then by name', async () => {
    const pkg = await tinyPackage();
    const h = departmentHeatmap(pkg.catalog, pkg.stats.spc03, ['HN-VA']);
    expect(h.rows.map((r) => r.region.id)).toEqual(['HN-VA', 'HN-AT', 'HN-CH']);
  });
});
