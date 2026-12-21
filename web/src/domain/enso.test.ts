import { describe, expect, it } from 'vitest';
import type { EnsoAnalog, StatsFile } from '../types';
import { bandJulJun, analogLine, analogSlot, currentLine, fileDate, lastValueDate, oldestFirst, rotateSlots, seasonText, windowSlots, windowYears } from './enso';
import type { BandSlots } from './compendium';

/** A statistics file with a value per date given, invented for these tests. */
function stats(year: number, values: Record<string, number | null>, region = 'HN'): StatsFile {
  const dates = Object.keys(values);
  return {
    product: 'spc03',
    year,
    method: 't',
    dates,
    regions: {
      [region]: {
        full_cell_equivalents: 1,
        n_cells_touched: 1,
        coarse: false,
        records: dates.map((date) => {
          const mean = values[date] ?? null;
          return mean === null ? null : { date, mean, min: null, max: null, share_le_minus1: 0, share_le_minus2: 0, class_shares: null, valid_area_fraction: 1, valid_area_km2: 1 };
        }),
      },
    },
  };
}

describe('windowSlots', () => {
  it('gives the 36 dekads from July to June, three per month', () => {
    const d = windowSlots('1997-07-01');
    expect(d).toHaveLength(36);
    expect(d.slice(0, 4)).toEqual(['1997-07-01', '1997-07-11', '1997-07-21', '1997-08-01']);
    expect(d[17]).toBe('1997-12-21');
    expect(d[18]).toBe('1998-01-01');
    expect(d[35]).toBe('1998-06-21');
  });

  it('is empty for a start that is not the first day of a month', () => {
    expect(windowSlots('1997-07-11')).toEqual([]);
    expect(windowSlots('nonsense')).toEqual([]);
    expect(windowSlots('1997-13-01')).toEqual([]);
  });

  it('names the two calendar years a July–June window touches', () => {
    expect(windowYears('2015-07-01')).toEqual([2015, 2016]);
  });
});

describe('rotateSlots and bandJulJun', () => {
  it('moves the first six months of a calendar year to the end', () => {
    const cal = Array.from({ length: 36 }, (_, i) => i);
    const r = rotateSlots(cal);
    expect(r.slice(0, 3)).toEqual([18, 19, 20]);
    expect(r[17]).toBe(35);
    expect(r[18]).toBe(0);
    expect(r[35]).toBe(17);
    expect(rotateSlots(cal, 0)).toEqual(cal);
  });

  it('re-orders every edge of the band the same way and changes no value', () => {
    const edge = (o: number) => Array.from({ length: 36 }, (_, i) => (i === 7 ? null : i + o));
    const band: BandSlots = { min: edge(0), q25: edge(100), q75: edge(200), max: edge(300) };
    const out = bandJulJun(band);
    expect(out.min[0]).toBe(18);
    expect(out.q25[0]).toBe(118);
    expect(out.q75[0]).toBe(218);
    expect(out.max[0]).toBe(318);
    // January 11 (calendar slot 1) is now at position 19
    expect(out.min[19]).toBe(1);
    // the gap travelled with its dekad (calendar slot 7 = 21 Feb → position 25)
    expect(out.min[25]).toBeNull();
    expect([...out.min].filter((v) => v !== null).sort((a, b) => (a as number) - (b as number))).toEqual([...band.min].filter((v) => v !== null).sort((a, b) => (a as number) - (b as number)));
  });
});

describe('analogLine', () => {
  const y0 = stats(1997, { '1997-07-01': -0.5, '1997-07-11': 0.25, '1997-12-21': -1.5 });
  const y1 = stats(1998, { '1998-01-01': -2, '1998-06-21': 0.75 });

  it('reads the 36 dekads of the window from the files of its two years', () => {
    const line = analogLine(y0, y1, 'HN', { from: '1997-07-01' });
    expect(line).toHaveLength(36);
    expect(line[0]).toBe(-0.5);
    expect(line[1]).toBe(0.25);
    expect(line[17]).toBe(-1.5);
    expect(line[18]).toBe(-2);
    expect(line[35]).toBe(0.75);
    // a dekad that neither file has is null, never zero and never another date
    expect(line[2]).toBeNull();
  });

  it('is null where a year is not loaded or the region has no record', () => {
    expect(analogLine(y0, null, 'HN', { from: '1997-07-01' }).slice(18).every((v) => v === null)).toBe(true);
    expect(analogLine(y0, y1, 'XX', { from: '1997-07-01' }).every((v) => v === null)).toBe(true);
    expect(analogLine(stats(1997, { '1997-07-01': null }), null, 'HN', { from: '1997-07-01' })[0]).toBeNull();
  });

  it('does not take a value from a file of another year for the same day and month', () => {
    const wrong = stats(1999, { '1999-07-01': 9 });
    expect(analogLine(wrong, null, 'HN', { from: '1997-07-01' })[0]).toBeNull();
  });
});

describe('currentLine', () => {
  const y0 = stats(2026, { '2026-07-01': -0.2, '2026-10-11': -0.4, '2026-10-21': -0.6, '2026-11-01': -0.8, '2026-12-01': -1 });

  it('stops at the last available dekad of the product and never extends or fills', () => {
    const line = currentLine(y0, null, 'HN', { from: '2026-07-01' }, '2026-10-21');
    expect(line[0]).toBe(-0.2);
    expect(line[10]).toBe(-0.4); // 11 Oct
    expect(line[11]).toBe(-0.6); // 21 Oct is the 12th dekad of the window
    expect(lastValueDate(line, '2026-07-01')).toBe('2026-10-21');
    // 1 Nov is in the file but after the product's last date: not drawn
    expect(line[12]).toBeNull();
    expect(line.slice(12).every((v) => v === null)).toBe(true);
    expect(line.slice(18).every((v) => v === null)).toBe(true);
  });

  it('reads on to the last dekad of another product', () => {
    const line = currentLine(y0, null, 'HN', { from: '2026-07-01' }, '2026-12-01');
    expect(lastValueDate(line, '2026-07-01')).toBe('2026-12-01');
    expect(line[15]).toBe(-1);
  });

  it('has no last value date when nothing is drawn', () => {
    expect(lastValueDate(currentLine(null, null, 'HN', { from: '2026-07-01' }, '2026-10-21'), '2026-07-01')).toBeNull();
  });
});

describe('oldestFirst and analogSlot', () => {
  const a = (from: string): EnsoAnalog => ({ label: from.slice(0, 4), peak: 2, peak_season: { season: 'NDJ', year: 2000 }, start: { season: 'AMJ', year: 2000 }, end: { season: 'AMJ', year: 2001 }, window: { from, to: '' } });
  it('orders by the start of the window without changing the input', () => {
    const input = [a('2015-07-01'), a('1991-07-01'), a('2009-07-01')];
    expect(oldestFirst(input).map((x) => x.label)).toEqual(['1991', '2009', '2015']);
    expect(input.map((x) => x.label)).toEqual(['2015', '1991', '2009']);
  });

  it('gives the analogs slots 2 to 5 and never cycles back', () => {
    expect([0, 1, 2, 3, 4, 5].map(analogSlot)).toEqual([2, 3, 4, 5, 5, 5]);
  });
});

describe('fileDate', () => {
  it('formats the day of an HTTP Last-Modified header in the reader language', () => {
    expect(fileDate('Thu, 03 Dec 2026 19:31:55 GMT', 'es')).toBe('3 dic 2026');
    expect(fileDate('Thu, 03 Dec 2026 19:31:55 GMT', 'en')).toBe('3 Dec 2026');
  });

  it('is null when there is no date to read', () => {
    expect(fileDate(null)).toBeNull();
    expect(fileDate('not a date')).toBeNull();
  });
});

describe('seasonText', () => {
  it('writes a season from its code and the year of its central month', () => {
    expect(seasonText({ season: 'SON', year: 2026 }, 'es', 'x')).toBe('septiembre–noviembre de 2026');
    expect(seasonText({ season: 'SON', year: 2026 }, 'en', 'x')).toBe('September–November 2026');
    expect(seasonText({ season: 'DJF', year: 1992 }, 'es', 'x')).toBe('diciembre de 1991–febrero de 1992');
    expect(seasonText({ season: 'NDJ', year: 2009 }, 'en', 'x')).toBe('November 2009–January 2010');
  });

  it('falls back to the text given for a code it does not know', () => {
    expect(seasonText({ season: 'XYZ', year: 2026 }, 'es', 'texto del motor')).toBe('texto del motor');
  });
});
