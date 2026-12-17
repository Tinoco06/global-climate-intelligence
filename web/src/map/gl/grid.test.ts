import { describe, expect, it } from 'vitest';
import { buildGrid, cellAt, cellOutline, classLayers, NO_CLASS, NO_VALUE, valueLayers, type CellCenter } from './grid';
import { cubicWeights, sampleAt } from './sample';

/** A full nx × ny block of 0.25° cells, south-west centre at (-88, 14). */
const block = (nx: number, ny: number, res = 0.25): CellCenter[] =>
  Array.from({ length: nx * ny }, (_, k) => ({ lon: -88 + (k % nx) * res, lat: 14 + Math.floor(k / nx) * res }));

describe('buildGrid', () => {
  it('maps cells to texels whatever their order, leaving holes where no cell exists', () => {
    const cells = [
      { lon: -87.5, lat: 14.25 },
      { lon: -88, lat: 14 },
      { lon: -87.75, lat: 14.25 },
    ];
    const g = buildGrid(cells, 0.25);
    expect([g.nx, g.ny]).toEqual([3, 2]);
    expect([...g.texelToCell]).toEqual([1, -1, -1, -1, 2, 0]);
    expect([...g.cellToTexel]).toEqual([5, 0, 4]);
  });

  it('absorbs the float noise of provider coordinates', () => {
    const g = buildGrid([{ lon: -89.374999, lat: 12.974999 }, { lon: -89.325001, lat: 12.975001 }], 0.05);
    expect([g.nx, g.ny]).toEqual([2, 1]);
  });

  it('fails fast on cells that are not on a lattice, repeated or invalid', () => {
    expect(() => buildGrid([{ lon: 0, lat: 0 }, { lon: 0.3, lat: 0 }], 0.25)).toThrow(/lattice/);
    expect(() => buildGrid([{ lon: 0, lat: 0 }, { lon: 0, lat: 0 }], 0.25)).toThrow(/share/);
    expect(() => buildGrid([{ lon: Number.NaN, lat: 0 }], 0.25)).toThrow(/invalid/i);
    expect(() => buildGrid([], 0.25)).toThrow();
    expect(() => buildGrid(block(1, 1), 0)).toThrow();
  });
});

describe('cellAt', () => {
  const g = buildGrid(block(3, 3), 0.25);
  it('finds the cell that contains a position, up to its edges', () => {
    expect(cellAt(g, -88, 14)).toBe(0);
    expect(cellAt(g, -87.876, 14.124)).toBe(0);
    expect(cellAt(g, -87.874, 14.126)).toBe(4);
  });
  it('is null outside the lattice and over holes', () => {
    expect(cellAt(g, -89, 14)).toBeNull();
    expect(cellAt(buildGrid([{ lon: 0, lat: 0 }, { lon: 2, lat: 0 }], 1), 1, 0)).toBeNull();
  });
});

describe('texture layers', () => {
  const g = buildGrid([{ lon: 0, lat: 0 }, { lon: 2, lat: 0 }], 1);
  it('keeps values exact and marks holes and nulls as no value, never as zero', () => {
    const t = valueLayers(g, [[-1.234, 0], [null, 2.5]]);
    expect([...t]).toEqual([Math.fround(-1.234), NO_VALUE, 0, NO_VALUE, NO_VALUE, 2.5]);
  });
  it('keeps engine classes and marks missing ones', () => {
    expect([...classLayers(g, [[3, null], Int8Array.from([-1, 6])])]).toEqual([3, NO_CLASS, NO_CLASS, NO_CLASS, NO_CLASS, 6]);
  });
});

describe('sampleAt', () => {
  const cells = block(4, 4);
  const g = buildGrid(cells, 0.25);
  const rows = cells.map((_, k) => Math.sin(k * 1.7) * 2);
  const layer = valueLayers(g, [rows]);

  it('reproduces the source value at every cell centre, in both methods', () => {
    cells.forEach((c, k) => {
      expect(sampleAt(g, layer, c.lon, c.lat)).toBeCloseTo(rows[k]!, 5);
      expect(sampleAt(g, layer, c.lon, c.lat, 'bicubic')).toBeCloseTo(rows[k]!, 5);
    });
  });

  it('never leaves the range of the four nearest values', () => {
    for (let x = 0; x <= 3; x += 0.17) {
      for (let y = 0; y <= 3; y += 0.13) {
        const i = Math.min(2, Math.floor(x));
        const j = Math.min(2, Math.floor(y));
        const near = [rows[j * 4 + i]!, rows[j * 4 + i + 1]!, rows[(j + 1) * 4 + i]!, rows[(j + 1) * 4 + i + 1]!];
        for (const m of ['bilinear', 'bicubic'] as const) {
          const v = sampleAt(g, layer, -88 + x * 0.25, 14 + y * 0.25, m)!;
          expect(v).toBeGreaterThanOrEqual(Math.min(...near) - 1e-5);
          expect(v).toBeLessThanOrEqual(Math.max(...near) + 1e-5);
        }
      }
    }
  });

  it('never fills a cell without data, and leaves missing neighbours out instead of treating them as zero', () => {
    const withGap = valueLayers(g, [rows.map((v, k) => (k === 5 ? null : v === 0 ? 0 : -1.5))]);
    const gap = cells[5]!;
    expect(sampleAt(g, withGap, gap.lon, gap.lat)).toBeNull();
    expect(sampleAt(g, withGap, gap.lon + 0.12, gap.lat - 0.12)).toBeNull();
    expect(sampleAt(g, withGap, gap.lon + 0.13, gap.lat)).toBeCloseTo(-1.5, 5);
    expect(sampleAt(g, withGap, gap.lon + 0.13, gap.lat, 'bicubic')).toBeCloseTo(-1.5, 5);
  });

  it('is null outside the published cells', () => {
    expect(sampleAt(g, layer, -80, 14)).toBeNull();
  });
});

describe('cubicWeights', () => {
  it('always sums to one', () => {
    for (let t = 0; t < 1; t += 0.1) expect(cubicWeights(t).reduce((a, b) => a + b, 0)).toBeCloseTo(1, 12);
  });
});

describe('cellOutline', () => {
  it('is the cell at its native size', () => {
    const g = buildGrid(block(2, 2), 0.25);
    const ring = cellOutline(g, 3)!.geometry.coordinates[0]!;
    expect(ring).toHaveLength(5);
    expect(ring[0]).toEqual([-87.875, 14.125]);
    expect(ring[2]).toEqual([-87.625, 14.375]);
    expect(cellOutline(g, 99)).toBeNull();
  });
});
