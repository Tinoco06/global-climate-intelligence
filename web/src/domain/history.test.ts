import { describe, expect, it } from 'vitest';
import { tinyYear } from '../__fixtures__/tiny';
import type { StatsFile } from '../types';
import {
  MAX_CURVE_YEARS,
  SHARE_BINS,
  addPick,
  defaultCurveYears,
  historyMatrix,
  historyRow,
  meanBySlot,
  moveCursor,
  pickAt,
  removePick,
  pickedYears,
  picksFrom,
  withShownYear,
  sameDate,
  sameDekad,
  shareBin,
} from './history';

async function stats() {
  const y25 = await tinyYear(2025);
  const y26 = await tinyYear(2026);
  return { s25: y25.stats.spc03, s26: y26.stats.spc03, e26: y26.stats.spa03 };
}

describe('shareBin: five classed bins of the share of area', () => {
  it('puts 0–20, 20–40, 40–60, 60–80, 80–100 % in bins 0–4; each bin includes its lower edge and the last includes 100 %', () => {
    expect(SHARE_BINS).toBe(5);
    expect([0, 0.1999, 0.2, 0.39, 0.4, 0.599, 0.6, 0.799, 0.8, 0.9999, 1].map(shareBin)).toEqual([0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 4]);
  });
  it('is -1 for a missing value, never a bin', () => {
    expect(shareBin(null)).toBe(-1);
    expect(shareBin(Number.NaN)).toBe(-1);
  });
  it('clamps rounding noise outside 0–1', () => {
    expect(shareBin(-1e-9)).toBe(0);
    expect(shareBin(1.0000001)).toBe(4);
  });
});

describe('historyRow', () => {
  it('has 36 slots: the dekad of each date, with null where the year has no date', async () => {
    const { s25, s26 } = await stats();
    const full = historyRow(2025, s25, 'HN');
    expect(full.state).toBe('loaded');
    expect(full.cells).toHaveLength(36);
    expect(full.cells.every((c) => c !== null)).toBe(true);
    expect(full.cells[0]?.date).toBe('2025-01-01');
    expect(full.cells[35]?.date).toBe('2025-12-21');
    const part = historyRow(2026, s26, 'HN');
    expect(part.cells.slice(0, 3).map((c) => c?.date)).toEqual(['2026-01-01', '2026-01-11', '2026-01-21']);
    expect(part.cells.slice(3).every((c) => c === null)).toBe(true);
  });

  it('takes the engine share_le_minus1 of the region, binned', async () => {
    const { s25 } = await stats();
    const hn = historyRow(2025, s25, 'HN').cells[0];
    expect(hn).toMatchObject({ share: 0.2, bin: 1 });
    const ch = historyRow(2025, s25, 'HN-CH').cells[0];
    expect(ch).toMatchObject({ share: 0.9, bin: 4 });
    const at = historyRow(2025, s25, 'HN-AT').cells[5];
    expect(at).toMatchObject({ share: 0, bin: 0 });
  });

  it('keeps a missing record as a cell without value (bin -1), never 0', async () => {
    const { s25 } = await stats();
    const va = historyRow(2025, s25, 'HN-VA').cells[1];
    expect(va).not.toBeNull();
    expect(va).toMatchObject({ date: '2025-01-11', share: null, share2: null, mean: null, bin: -1 });
  });

  it('an unknown region has dates but no values', async () => {
    const { s25 } = await stats();
    expect(historyRow(2025, s25, 'HN-ZZ').cells[0]).toMatchObject({ share: null, bin: -1 });
  });

  it('a year whose statistics have not arrived is pending: no cells, nothing invented', () => {
    const r = historyRow(2019, null, 'HN');
    expect(r).toMatchObject({ year: 2019, state: 'pending' });
    expect(r.cells).toHaveLength(36);
    expect(r.cells.every((c) => c === null)).toBe(true);
  });

  it('ignores a date that is not on a dekad start', () => {
    const odd = { product: 'spc03', year: 2025, method: 'm3', dates: ['2025-01-05'], regions: { HN: { full_cell_equivalents: 1, n_cells_touched: 1, coarse: false, records: [null] } } } as unknown as StatsFile;
    expect(historyRow(2025, odd, 'HN').cells.every((c) => c === null)).toBe(true);
  });
});

describe('historyMatrix', () => {
  it('has one row per year of the package, newest on top, and draws no year that is not in the package', async () => {
    const { s25, s26 } = await stats();
    const m = historyMatrix([2025, 2026], new Map([[2025, s25], [2026, s26]]), 'HN');
    expect(m.map((r) => r.year)).toEqual([2026, 2025]);
    expect(m.map((r) => r.state)).toEqual(['loaded', 'loaded']);
    // statistics of a year outside the list are not drawn
    const extra = historyMatrix([2025], new Map([[2025, s25], [2026, s26]]), 'HN');
    expect(extra.map((r) => r.year)).toEqual([2025]);
  });

  it('marks the years still on their way as pending, in place', async () => {
    const { s26 } = await stats();
    const m = historyMatrix([2024, 2025, 2026], new Map([[2026, s26]]), 'HN');
    expect(m.map((r) => [r.year, r.state])).toEqual([[2026, 'loaded'], [2025, 'pending'], [2024, 'pending']]);
  });

  it('does not mutate its inputs', async () => {
    const { s25 } = await stats();
    const before = JSON.stringify(s25);
    const years = [2025];
    historyMatrix(years, new Map([[2025, s25]]), 'HN');
    expect(JSON.stringify(s25)).toBe(before);
    expect(years).toEqual([2025]);
  });
});

describe('sameDekad: never invents a date', () => {
  const dates = ['2026-01-01', '2026-01-11', '2026-01-21'];
  it('gives the same day and month in the year when the year has that date', () => {
    expect(sameDekad(dates, 2026, '2025-01-11')).toBe('2026-01-11');
    expect(sameDekad(dates, 2026, '01-21')).toBe('2026-01-21');
  });
  it('gives null, not a neighbouring date, when it has not', () => {
    expect(sameDekad(dates, 2026, '2025-02-01')).toBeNull();
    expect(sameDekad(dates, 2026, '2025-01-12')).toBeNull();
    expect(sameDekad([], 2026, '2025-01-01')).toBeNull();
  });
  it('does not answer with a date of another year', () => {
    expect(sameDekad(['2025-01-01'], 2026, '2026-01-01')).toBeNull();
  });
});

describe('sameDate: the values of the same dekad in a year', () => {
  it('reads the record of that date', async () => {
    const { s25, s26 } = await stats();
    const a = sameDate(s26, 'HN-CH', 2026, '2025-01-11');
    expect(a).toMatchObject({ state: 'ok', date: '2026-01-11' });
    expect(a.state === 'ok' && a.record?.share_le_minus1).toBe(0.9);
    expect(a.state === 'ok' && a.region?.full_cell_equivalents).toBe(8);
    expect(sameDate(s25, 'HN', 2025, '2025-07-21')).toMatchObject({ state: 'ok', date: '2025-07-21' });
  });
  it('says "no date" for a year without that dekad, and does not take another', async () => {
    const { s26 } = await stats();
    expect(sameDate(s26, 'HN', 2026, '2025-07-21')).toEqual({ state: 'no_date', year: 2026 });
  });
  it('is pending while the statistics have not arrived', () => {
    expect(sameDate(null, 'HN', 2019, '2025-07-21')).toEqual({ state: 'pending', year: 2019 });
  });
  it('keeps a missing record as an ok date with no record (never 0)', async () => {
    const { s26 } = await stats();
    const r = sameDate(s26, 'HN-VA', 2026, '2025-01-11');
    expect(r).toMatchObject({ state: 'ok', date: '2026-01-11', record: null });
  });
});

describe('meanBySlot', () => {
  it('puts the regional mean of each date at its slot and leaves the others null', async () => {
    const { s26 } = await stats();
    const m = meanBySlot(s26, 'HN-CH');
    expect(m).toHaveLength(36);
    expect(m[0]).toBeCloseTo(-1.4, 6);
    expect(m[2]).toBeCloseTo(-1.2, 6);
    expect(m.slice(3).every((v) => v === null)).toBe(true);
    expect(meanBySlot(s26, 'HN-VA')[1]).toBeNull();
  });
});

describe('the years of the curves', () => {
  const years = [2023, 2024, 2025, 2026];
  it('start with the selected year and the previous one on the latest year', () => {
    expect(defaultCurveYears(years, 2026)).toEqual([2026, 2025]);
    expect(defaultCurveYears([2026], 2026)).toEqual([2026]);
  });
  it('keep the latest year beside a past year, so it is read against the current one', () => {
    expect(defaultCurveYears(years, 2023)).toEqual([2023, 2026]);
    expect(defaultCurveYears([2025, 2026], 2025)).toEqual([2025, 2026]);
  });
  it('fill free colour positions, at most four, and refuse a repeat or a year outside the package', () => {
    expect(MAX_CURVE_YEARS).toBe(4);
    let p = picksFrom([2026], years);
    p = addPick(p, 2025, years);
    p = addPick(p, 2025, years);
    p = addPick(p, 1999, years);
    p = addPick(p, 2024, years);
    p = addPick(p, 2023, years);
    expect(pickedYears(p)).toEqual([
      { year: 2026, slot: 1 },
      { year: 2025, slot: 2 },
      { year: 2024, slot: 3 },
      { year: 2023, slot: 4 },
    ]);
    expect(addPick(p, 2022, [...years, 2022])).toBe(p);
  });
  it('keep the colour of every other year when one is removed, and never remove the last one', () => {
    const p = removePick(picksFrom([2026, 2025, 2024], years), 2025);
    expect(pickedYears(p)).toEqual([
      { year: 2026, slot: 1 },
      { year: 2024, slot: 3 },
    ]);
    expect(pickedYears(addPick(p, 2023, years))).toContainEqual({ year: 2023, slot: 2 });
    const one = picksFrom([2025], years);
    expect(removePick(one, 2025)).toBe(one);
  });
  it('add a newly shown year without repainting the others, and keep the latest year when full', () => {
    const p = picksFrom([2026, 2025], years);
    expect(withShownYear(p, 2025, years)).toBe(p);
    expect(pickedYears(withShownYear(p, 2023, years))).toEqual([
      { year: 2026, slot: 1 },
      { year: 2025, slot: 2 },
      { year: 2023, slot: 3 },
    ]);
    const full = picksFrom([2025, 2026, 2024, 2023], [...years, 2022]);
    expect(pickedYears(withShownYear(full, 2022, [...years, 2022]))).toEqual([
      { year: 2022, slot: 1 },
      { year: 2026, slot: 2 },
      { year: 2024, slot: 3 },
      { year: 2023, slot: 4 },
    ]);
    expect(pickedYears(picksFrom([2024, 1999, 2024], years))).toEqual([{ year: 2024, slot: 1 }]);
  });
});

describe('keyboard cursor and picking a cell', () => {
  it('arrow keys move one cell and stop at the edges; Home and End go to the ends of the year', () => {
    expect(moveCursor({ row: 1, slot: 5 }, 'ArrowRight', 3)).toEqual({ row: 1, slot: 6 });
    expect(moveCursor({ row: 1, slot: 5 }, 'ArrowLeft', 3)).toEqual({ row: 1, slot: 4 });
    expect(moveCursor({ row: 1, slot: 5 }, 'ArrowUp', 3)).toEqual({ row: 0, slot: 5 });
    expect(moveCursor({ row: 1, slot: 5 }, 'ArrowDown', 3)).toEqual({ row: 2, slot: 5 });
    expect(moveCursor({ row: 0, slot: 0 }, 'ArrowLeft', 3)).toEqual({ row: 0, slot: 0 });
    expect(moveCursor({ row: 0, slot: 0 }, 'ArrowUp', 3)).toEqual({ row: 0, slot: 0 });
    expect(moveCursor({ row: 2, slot: 35 }, 'ArrowRight', 3)).toEqual({ row: 2, slot: 35 });
    expect(moveCursor({ row: 2, slot: 35 }, 'ArrowDown', 3)).toEqual({ row: 2, slot: 35 });
    expect(moveCursor({ row: 1, slot: 5 }, 'Home', 3)).toEqual({ row: 1, slot: 0 });
    expect(moveCursor({ row: 1, slot: 5 }, 'End', 3)).toEqual({ row: 1, slot: 35 });
    expect(moveCursor({ row: 1, slot: 5 }, 'a', 3)).toBeNull();
  });

  it('Enter picks the year and the exact date of the cell under the cursor, and nothing on an empty or pending cell', async () => {
    const { s25, s26 } = await stats();
    const rows = historyMatrix([2024, 2025, 2026], new Map([[2025, s25], [2026, s26]]), 'HN');
    expect(rows.map((r) => r.year)).toEqual([2026, 2025, 2024]);
    expect(pickAt(rows, { row: 0, slot: 2 })).toEqual({ year: 2026, date: '2026-01-21' });
    expect(pickAt(rows, { row: 1, slot: 20 })).toEqual({ year: 2025, date: '2025-07-21' });
    expect(pickAt(rows, { row: 0, slot: 3 })).toBeNull(); // 2026 has no such date
    expect(pickAt(rows, { row: 2, slot: 0 })).toBeNull(); // 2024 has not arrived
    expect(pickAt(rows, { row: 9, slot: 0 })).toBeNull();
  });
});

// The published package is generated and not versioned: this check runs wherever it has been built (schema 2.x).
import { existsSync, readFileSync } from 'node:fs';
const DATA = new URL('../../public/data/', import.meta.url);
const published = existsSync(new URL('manifest.json', DATA)) && (JSON.parse(readFileSync(new URL('manifest.json', DATA), 'utf8')) as { schema_version?: string }).schema_version?.startsWith('2.');

describe.skipIf(!published)('published package', () => {
  it.each(['spc03', 'spa03'] as const)('lays out every published year of %s: dates at their slots, shares in 0–1, nothing invented', (product) => {
    const manifest = JSON.parse(readFileSync(new URL('manifest.json', DATA), 'utf8')) as { years: number[] };
    for (const year of manifest.years) {
      const s = JSON.parse(readFileSync(new URL(`stats/${product}_${year}.json`, DATA), 'utf8')) as StatsFile;
      const row = historyRow(year, s, 'HN');
      const filled = row.cells.filter((c) => c !== null);
      expect(filled).toHaveLength(s.dates.length);
      for (const c of filled) {
        expect(c!.date.startsWith(`${year}-`)).toBe(true);
        if (c!.share !== null) {
          expect(c!.share).toBeGreaterThanOrEqual(0);
          expect(c!.share).toBeLessThanOrEqual(1);
          expect(c!.bin).toBe(shareBin(c!.share));
        }
      }
      expect(meanBySlot(s, 'HN').filter((v) => v !== null).length).toBeLessThanOrEqual(s.dates.length);
    }
  });
});
