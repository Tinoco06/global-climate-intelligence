import { describe, expect, it } from 'vitest';
import { cellClass, cellValue, regionName } from './cellValues';
import { LEGEND, tinyPackage } from '../__fixtures__/tiny';

describe('cell values', () => {
  it('reads the engine value and the engine class of a cell', async () => {
    const pkg = await tinyPackage();
    const d0 = pkg.values.spc03.dates[0]!;
    expect(cellValue(pkg, 'spc03', d0, 0)).toBe(-2);
    expect(cellClass(pkg, 'spc03', d0, 0)).toBe(LEGEND.classes[0]);
    expect(cellValue(pkg, 'spc03', d0, 1)).toBe(1.5);
    expect(cellClass(pkg, 'spc03', d0, 1)).toBe(LEGEND.classes[5]);
  });

  it('never turns a missing value into zero, and knows no unavailable date', async () => {
    const pkg = await tinyPackage();
    const d1 = pkg.values.spc03.dates[1]!;
    expect(cellValue(pkg, 'spc03', d1, 0)).toBeNull();
    expect(cellClass(pkg, 'spc03', d1, 0)).toBeNull();
    expect(cellValue(pkg, 'spc03', '1999-01-01', 0)).toBeNull();
    expect(cellClass(pkg, 'spc03', '1999-01-01', 0)).toBeNull();
  });

  it('names regions from the catalog', async () => {
    const pkg = await tinyPackage();
    expect(regionName(pkg, 'HN-CH')).toBe('Choluteca');
    expect(regionName(pkg, 'XX')).toBe('XX');
  });
});
