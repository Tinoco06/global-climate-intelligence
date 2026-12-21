import { describe, expect, it } from 'vitest';
import { CATALOG } from '../__fixtures__/tiny';
import {
  formatDayMonthLong,
  formatMonthYear,
  formatSeason,
  formatSeasonShort,
  commonPeriodDates,
  inCommonPeriod,
  intersectDates,
  isLastDate,
  productDates,
  snapDate,
  stepDate,
  yearSlots,
} from './dates';

describe('date selector logic', () => {
  it('offers only the dates of the selected product', () => {
    expect(productDates(CATALOG, 'spc03')).toEqual(['2026-01-01', '2026-01-11', '2026-01-21']);
    expect(productDates(CATALOG, 'spa03')).toContain('2026-02-01');
    expect(productDates(CATALOG, 'spc03')).not.toContain('2026-02-01');
  });
  it('defaults to the last date of the product', () => {
    const d = productDates(CATALOG, 'spa03');
    expect(isLastDate(d, '2026-02-01')).toBe(true);
    expect(isLastDate(d, '2026-01-21')).toBe(false);
  });
  it('steps within available dates and clamps at the ends', () => {
    const d = productDates(CATALOG, 'spc03');
    expect(stepDate(d, '2026-01-11', 1)).toBe('2026-01-21');
    expect(stepDate(d, '2026-01-21', 1)).toBe('2026-01-21');
    expect(stepDate(d, '2026-01-01', -1)).toBe('2026-01-01');
  });
  it('snaps to the latest earlier date, never a later or invented one', () => {
    const chirps = productDates(CATALOG, 'spc03');
    expect(snapDate(chirps, '2026-02-01')).toEqual({ date: '2026-01-21', snapped: true });
    expect(snapDate(chirps, '2026-01-11')).toEqual({ date: '2026-01-11', snapped: false });
    expect(snapDate(chirps, '2025-12-01')).toEqual({ date: '2026-01-01', snapped: true });
  });
});

describe('common period', () => {
  it('is the intersection of the product dates', () => {
    expect(commonPeriodDates(CATALOG)).toEqual(['2026-01-01', '2026-01-11', '2026-01-21']);
    expect(intersectDates(['b', 'a', 'c'], ['c', 'a'])).toEqual(['a', 'c']);
    expect(intersectDates(['a'], [])).toEqual([]);
  });
  it('agrees with the catalog common_period and excludes ERA5-only dates', () => {
    expect(commonPeriodDates(CATALOG)).toEqual(CATALOG.common_period.dates);
    expect(inCommonPeriod(CATALOG, '2026-01-21')).toBe(true);
    expect(inCommonPeriod(CATALOG, '2026-02-01')).toBe(false);
  });
  it('builds 36 dekad slots for a year', () => {
    const s = yearSlots(2026);
    expect(s).toHaveLength(36);
    expect(s[0]).toBe('2026-01-01');
    expect(s[35]).toBe('2026-12-21');
  });
});

describe('season and month labels', () => {
  it('writes the outlook season in both languages', () => {
    expect(formatSeason('2027-01', '2027-03')).toBe('enero–marzo de 2027');
    expect(formatSeason('2027-01', '2027-03', 'en')).toBe('January–March 2027');
    expect(formatSeason('2026-12', '2027-02')).toBe('diciembre de 2026–febrero de 2027');
  });

  it('writes the season compactly where room is tight', () => {
    expect(formatSeasonShort('2027-01', '2027-03')).toBe('ene–mar 2027');
    expect(formatSeasonShort('2027-01', '2027-03', 'en')).toBe('Jan–Mar 2027');
    expect(formatSeasonShort('2026-12', '2027-02')).toBe('dic 2026–feb 2027');
  });

  it('writes a month and year', () => {
    expect(formatMonthYear('2026-12')).toBe('diciembre de 2026');
    expect(formatMonthYear('2026-12', 'en')).toBe('December 2026');
  });
});

describe('formatDayMonthLong', () => {
  it('writes the day and the month in full, ignoring the year', () => {
    expect(formatDayMonthLong('2001-11-21')).toBe('21 de noviembre');
    expect(formatDayMonthLong('2026-01-01', 'en')).toBe('1 January');
  });
});
