import { describe, expect, it } from 'vitest';
import { bandBySlot, compendiumRef, countBySlot, hasBand, positionAt, rangeText, referenceLabel } from './compendium';
import { SLOTS } from './history';
import { yearSlots } from './dates';
import type { CatalogV2, CompendiumFile, CompendiumRow } from '../types';

const SLOT_DATES = yearSlots(2001);

function row(slot: number, patch: Partial<CompendiumRow> = {}): CompendiumRow {
  const dekad = (SLOT_DATES[slot] as string).slice(5);
  return { dekad, n: 35, min: -2, q25: -0.5, q75: 0.5, max: 2, subject: null, ...patch };
}

/** Invented values: 36 dekads, with a hole where nothing was computed and a subject year that stops at slot 2. */
function file(): CompendiumFile {
  const rows = Array.from({ length: SLOTS }, (_, s) => {
    if (s === 5) return row(s, { n: 0, min: null, q25: null, q75: null, max: null });
    if (s < 3) return row(s, { min: -2 + s, subject: { date: `2026-${(SLOT_DATES[s] as string).slice(5)}`, mean: -1.61, n_le: s === 2 ? 0 : 1, years_le: s === 2 ? [] : [2009] } });
    return row(s);
  });
  return {
    product: 'spc03',
    variable: 'mean',
    subject_year: 2026,
    reference_years: Array.from({ length: 35 }, (_, i) => 1991 + i),
    quantiles: [0.25, 0.75],
    quantile_method: 'linear',
    regions: { HN: rows, 'HN-CH': rows.map((r) => ({ ...r, min: -9 })) },
  };
}

describe('compendium: the band by dekad slot', () => {
  it('gives 36 values per edge, in the same slot order as the curves', () => {
    const b = bandBySlot(file(), 'HN');
    for (const k of ['min', 'q25', 'q75', 'max'] as const) expect(b[k]).toHaveLength(SLOTS);
    expect(b.min[0]).toBe(-2);
    expect(b.min[1]).toBe(-1);
    expect(b.q25[0]).toBe(-0.5);
    expect(b.q75[35]).toBe(0.5);
    expect(b.max[10]).toBe(2);
  });

  it('keeps a missing edge as null, never as zero or a neighbour', () => {
    const b = bandBySlot(file(), 'HN');
    for (const k of ['min', 'q25', 'q75', 'max'] as const) expect(b[k][5]).toBeNull();
  });

  it('places a row by its own dekad, not by its position in the list', () => {
    const f = file();
    f.regions.HN = [...(f.regions.HN as CompendiumRow[])].reverse();
    expect(bandBySlot(f, 'HN').min[1]).toBe(-1);
  });

  it('reads the region asked for', () => {
    expect(bandBySlot(file(), 'HN-CH').min[0]).toBe(-9);
  });

  it('is empty for a region the file does not have, and for no file', () => {
    expect(hasBand(bandBySlot(file(), 'HN-XX'))).toBe(false);
    expect(hasBand(bandBySlot(null, 'HN'))).toBe(false);
    expect(bandBySlot(null, 'HN').min).toHaveLength(SLOTS);
    expect(hasBand(bandBySlot(file(), 'HN'))).toBe(true);
  });
});

describe('compendium: the position of the subject year', () => {
  it('finds the dekad of a date by month and day, whatever its year', () => {
    const f = file();
    expect(positionAt(f, 'HN', '2026-01-11')?.dekad).toBe('01-11');
    expect(positionAt(f, 'HN', '1999-01-11')?.dekad).toBe('01-11');
    expect(positionAt(f, 'HN', '01-21')?.dekad).toBe('01-21');
    expect(positionAt(f, 'HN', '2026-01-11')?.subject?.years_le).toEqual([2009]);
  });

  it('is null for a date that is not a dekad start, a region or a file that is not there', () => {
    expect(positionAt(file(), 'HN', '2026-01-05')).toBeNull();
    expect(positionAt(file(), 'HN-XX', '2026-01-01')).toBeNull();
    expect(positionAt(null, 'HN', '2026-01-01')).toBeNull();
  });

  it('keeps the row of a dekad where the subject year has no value (subject null)', () => {
    const r = positionAt(file(), 'HN', '2026-07-01');
    expect(r?.n).toBe(35);
    expect(r?.subject).toBeNull();
  });

  it('counts by slot only where the subject year has a value', () => {
    const c = countBySlot(file(), 'HN');
    expect(c).toHaveLength(SLOTS);
    expect(c.slice(0, 4)).toEqual([1, 1, 0, null]);
    expect(c[20]).toBeNull();
    expect(countBySlot(null, 'HN').every((v) => v === null)).toBe(true);
  });
});

describe('compendium: labels and the catalog entry', () => {
  it('writes the reference range from its first and last year', () => {
    expect(referenceLabel(Array.from({ length: 35 }, (_, i) => 1991 + i))).toBe('1991–2025');
    expect(referenceLabel([2001])).toBe('2001');
    expect(referenceLabel([])).toBe('');
    expect(referenceLabel([2005, 1991, 2010])).toBe('1991–2010');
  });

  const cat = (compendium: CatalogV2['compendium']) => ({ compendium }) as Pick<CatalogV2, 'compendium'>;
  const section = { status: 'available', subject_year: 2026, products: [{ id: 'spc03' as const, file: 'compendium/spc03.json', reference_years: [1991, 2025] }], note: 'n' };

  it('gives the product entry only when the compendium is available and has that product', () => {
    expect(compendiumRef(cat(section), 'spc03')?.file).toBe('compendium/spc03.json');
    expect(compendiumRef(cat(section), 'spa03')).toBeNull();
    expect(compendiumRef(cat({ status: 'not_available', note: 'x' }), 'spc03')).toBeNull();
    expect(compendiumRef(cat(undefined), 'spc03')).toBeNull();
  });
});

describe('compendium: the text of two edges', () => {
  it('joins two edges with the connecting word, with a true minus sign', () => {
    expect(rangeText(-0.7034, 0.5738, 'a', '—')).toBe('−0.70 a 0.57');
  });

  it('says there is no data when an edge is missing', () => {
    expect(rangeText(null, 0.5, 'a', 'Sin datos')).toBe('Sin datos');
    expect(rangeText(0.5, null, 'a', 'Sin datos')).toBe('Sin datos');
  });
});
