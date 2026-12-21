import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Catalog, CellProps, FeatureCollection, LoadedPackage, OutlookFile, ProductId, ValuesFile } from '../types';
import { outlookClass } from '../domain/outlook';
import { colorAt, fieldStore, indicatorFieldData, latticeStep, outlookField, outlookFieldData, type FieldData } from './fields';
import { NO_CLASS, NO_VALUE } from './gl/grid';

const legend = { classes: [{ color: '#aa0000' }, { color: '#eeeeee' }, { color: '#0000aa' }] };

function cellsAt(centers: readonly [number, number][]): FeatureCollection<CellProps> {
  return {
    type: 'FeatureCollection',
    features: centers.map(([lon, lat], i) => ({ type: 'Feature', properties: { cell_id: i, inside_fraction: 1, lon, lat }, geometry: null })),
  };
}

/** Three cells of an L: the fourth position of the 2×2 lattice was never published. */
function tinyPackage(): LoadedPackage {
  const values: ValuesFile = {
    product: 'spc03',
    year: 2026,
    dates: ['2026-01-01', '2026-01-11'],
    cell_ids: [0, 1, 2],
    rounding: 0.001,
    values: [
      [-2.5, 0.25, null],
      [1.5, -0.125, 0],
    ],
    classes: [
      [0, 1, null],
      [2, 1, 1],
    ],
  };
  const cell = (id: number, lon: number, lat: number, below: number | null) => ({ id, lon, lat, inside_fraction: 1, below, normal: below === null ? null : 30, above: below === null ? null : 70 - below, dominant: null });
  const outlook: OutlookFile = {
    source: 'iri',
    variable: 'precip',
    cells: [cell(0, -88, 14, 45), cell(1, -87, 14, null), cell(2, -88, 15, 20)],
    regions: {},
  };
  return {
    catalog: { legend, products: [{ id: 'spc03', grid: { resolution_deg: 0.5 } }] } as unknown as Catalog,
    cells: { spc03: cellsAt([[-88, 14], [-87.5, 14], [-88, 14.5]]) },
    values: { spc03: values },
    outlook: { seasons: [], default_target: '2027-01', files: { 'iri_precip_2027-01': outlook }, cells: {} },
  } as unknown as LoadedPackage;
}

/** Value and class a field holds at a cell, read back through its lattice. */
function readBack(f: FieldData, layer: number, cell: number): { value: number | undefined; cls: number | undefined } {
  const at = layer * f.grid.nx * f.grid.ny + f.grid.cellToTexel[cell]!;
  return { value: f.values?.[at], cls: f.classes[at] };
}

describe('indicatorFieldData', () => {
  it('places every value and class at its own cell and date', () => {
    const f = indicatorFieldData(tinyPackage(), 'spc03');
    expect([f.grid.nx, f.grid.ny, f.layers]).toEqual([2, 2, 2]);
    expect(readBack(f, 0, 0)).toEqual({ value: -2.5, cls: 0 });
    expect(readBack(f, 0, 1)).toEqual({ value: 0.25, cls: 1 });
    expect(readBack(f, 1, 0)).toEqual({ value: 1.5, cls: 2 });
    expect(readBack(f, 1, 2)).toEqual({ value: 0, cls: 1 });
    expect(f.colors).toEqual(['#aa0000', '#eeeeee', '#0000aa']);
  });

  it('keeps missing values and unpublished positions as no data, never as zero', () => {
    const f = indicatorFieldData(tinyPackage(), 'spc03');
    expect(readBack(f, 0, 2)).toEqual({ value: NO_VALUE, cls: NO_CLASS });
    expect(f.values![3]).toBe(NO_VALUE);
    expect(f.classes[3]).toBe(NO_CLASS);
  });

  it('refuses a package whose cells are in another order', () => {
    const pkg = tinyPackage();
    const swapped = { ...pkg, values: { spc03: { ...pkg.values.spc03, cell_ids: [1, 0, 2] } } } as unknown as LoadedPackage;
    expect(() => indicatorFieldData(swapped, 'spc03')).toThrow(/order/);
  });
});

describe('outlookFieldData', () => {
  it('holds classes only, so it can never be interpolated', () => {
    const pkg = tinyPackage();
    const f = outlookFieldData(pkg, 'iri', 'precip', '2027-01')!;
    expect(f.values).toBeNull();
    expect(f.grid.res).toBe(1);
    pkg.outlook!.files['iri_precip_2027-01']!.cells.forEach((c, i) => {
      const cls = outlookClass(c);
      expect(readBack(f, 0, i).cls).toBe(cls < 0 ? NO_CLASS : cls);
    });
  });

  it('is absent when the package has no such outlook', () => {
    expect(outlookFieldData(tinyPackage(), 'nmme', 'temp', '2027-01')).toBeNull();
  });
});

describe('colorAt', () => {
  const ramp = [
    { v: -1, color: '#000000' },
    { v: 1, color: '#ffffff' },
  ];

  it('gives the class colour in the native view and the ramp colour in the smooth one', () => {
    const f = indicatorFieldData(tinyPackage(), 'spc03');
    expect(colorAt(f, 0, [-88, 14], 'native', ramp)).toBe('#aa0000');
    expect(colorAt(f, 0, [-88, 14], 'smooth', ramp)).toBe('#000000');
    expect(colorAt(f, 1, [-88.1, 14.1], 'native', ramp)).toBe('#0000aa');
  });

  it('is null where there is no cell or no value, and never uses the ramp for a class-only field', () => {
    const pkg = tinyPackage();
    const f = indicatorFieldData(pkg, 'spc03');
    expect(colorAt(f, 0, [-88, 14.5], 'smooth', ramp)).toBeNull();
    expect(colorAt(f, 0, [-87.5, 14.5], 'native', ramp)).toBeNull();
    expect(colorAt(f, 0, [-60, 2], 'native', ramp)).toBeNull();
    const o = outlookFieldData(pkg, 'iri', 'precip', '2027-01')!;
    expect(colorAt(o, 0, [-88, 14], 'smooth', ramp)).toBe(o.colors[outlookClass(pkg.outlook!.files['iri_precip_2027-01']!.cells[0]!)]);
  });
});

describe('latticeStep', () => {
  it('finds the cell size and needs two positions', () => {
    expect(latticeStep([{ lon: 0, lat: 0 }, { lon: 0.25, lat: 0 }, { lon: 1, lat: 0 }])).toBeCloseTo(0.25, 12);
    expect(() => latticeStep([{ lon: 1, lat: 1 }])).toThrow();
  });
});

describe('fieldStore', () => {
  it('builds each field once and knows nothing else', () => {
    const get = fieldStore(tinyPackage());
    expect(get('spc03')).toBe(get('spc03'));
    expect(get(outlookField('iri', 'precip', '2027-01'))?.layers).toBe(1);
    expect(get('soil-moisture')).toBeNull();
  });
});

// The published package is generated and not versioned: this check runs wherever it has been built.
const DATA = new URL('../../public/data/', import.meta.url);
const hasPackage = existsSync(new URL('manifest.json', DATA));
const read = <T>(path: string): T => JSON.parse(readFileSync(new URL(path, DATA), 'utf8')) as T;

describe.skipIf(!hasPackage)('published package', () => {
  it.each(['spc03', 'spa03'] as const)('every %s value and class reaches its texel unchanged', (product: ProductId) => {
    const catalog = read<Catalog & { default_year?: number }>('catalog.json');
    // schema 1.x names the year, 2.x the default year; the test reads that year's values
    const year = catalog.default_year ?? catalog.year;
    const values = read<ValuesFile>(`values/${product}_${year}.json`);
    const pkg = { catalog, cells: { [product]: read(`cells/${product}.geojson`) }, values: { [product]: values } } as unknown as LoadedPackage;
    const f = indicatorFieldData(pkg, product);
    let wrong = 0;
    let drawn = 0;
    values.dates.forEach((_, d) => {
      values.cell_ids.forEach((_id, k) => {
        const v = values.values[d]![k] ?? null;
        const c = values.classes[d]![k] ?? null;
        const got = readBack(f, d, k);
        if (got.value !== (v === null ? NO_VALUE : Math.fround(v)) || got.cls !== (c === null ? NO_CLASS : c)) wrong++;
        if (v !== null) drawn++;
      });
    });
    expect(wrong).toBe(0);
    // nothing is drawn where nothing was published
    expect(f.values!.filter((v) => v !== NO_VALUE)).toHaveLength(drawn);
  });
});
