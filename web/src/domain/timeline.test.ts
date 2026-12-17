import { describe, expect, it } from 'vitest';
import { tinyPackage } from '../__fixtures__/tiny';
import { dateKey, dekadSlot, nearestDate, nextPlaybackDate, peakDeficit, playbackStepMs, PLAYBACK_SPEEDS, rowShareParts, stripesFor } from './timeline';

describe('timeline stripes', () => {
  it('scales the engine class shares by the valid area and keeps the rest as no data', async () => {
    const pkg = await tinyPackage();
    const col = stripesFor(pkg.stats.spc03, 'HN').get('2026-01-01');
    expect(col?.shares).toEqual([0, 0, 0.2, 0.8, 0, 0, 0]);
    expect(col?.nodata).toBe(0);
  });

  it('keeps a missing record missing (never zero)', async () => {
    const pkg = await tinyPackage();
    const col = stripesFor(pkg.stats.spc03, 'HN-VA').get('2026-01-11');
    expect(col?.shares).toBeNull();
    expect(col?.nodata).toBe(1);
  });

  it('has one column per date the product has, and none for an unknown region', async () => {
    const pkg = await tinyPackage();
    expect([...stripesFor(pkg.stats.spa03, 'HN').keys()]).toEqual(pkg.stats.spa03.dates);
    expect([...stripesFor(pkg.stats.spa03, 'XX').values()].every((c) => c.shares === null)).toBe(true);
  });
});

describe('playback', () => {
  const dates = ['2026-01-01', '2026-01-11', '2026-01-21'];

  it('steps through the available dates and stops at the last one', () => {
    expect(nextPlaybackDate(dates, '2026-01-01')).toBe('2026-01-11');
    expect(nextPlaybackDate(dates, '2026-01-21')).toBeNull();
  });

  it('starts from the first date when the current one is not available', () => {
    expect(nextPlaybackDate(dates, '2026-02-01')).toBe('2026-01-01');
  });

  it('is faster at higher speeds', () => {
    const ms = PLAYBACK_SPEEDS.map(playbackStepMs);
    expect(ms[0]).toBeGreaterThan(ms[1] as number);
    expect(ms[1]).toBeGreaterThan(ms[2] as number);
  });
});

describe('peakDeficit', () => {
  it('finds the date with the largest share at or below −1', async () => {
    const pkg = await tinyPackage();
    // the tiny fixture has a constant share: the earliest date wins the tie
    expect(peakDeficit(pkg.stats.spc03, 'HN-CH')).toEqual({ date: '2026-01-01', share: 0.9 });
  });

  it('returns null for an unknown region', async () => {
    const pkg = await tinyPackage();
    expect(peakDeficit(pkg.stats.spc03, 'XX')).toBeNull();
  });
});

describe('timeline geometry and keys', () => {
  it('places dekad starts in their slot and nothing else', () => {
    expect(dekadSlot('2026-01-01')).toBe(0);
    expect(dekadSlot('2026-01-21')).toBe(2);
    expect(dekadSlot('2026-10-21')).toBe(29);
    expect(dekadSlot('2026-12-21')).toBe(35);
    expect(dekadSlot('2026-10-15')).toBe(-1);
  });

  it('snaps a slot to the nearest available date, never to a missing one', () => {
    const dates = ['2026-01-01', '2026-01-11', '2026-10-21'];
    expect(nearestDate(dates, 1)).toBe('2026-01-11');
    expect(nearestDate(dates, 33)).toBe('2026-10-21');
    expect(nearestDate(dates, 16)).toBe('2026-10-21');
    expect(nearestDate(dates, 15)).toBe('2026-01-11'); // equal distance: the earlier date
    expect(nearestDate([], 3)).toBeNull();
  });

  it('steps through available dates with the keyboard and clamps at the ends', () => {
    const dates = ['a', 'b', 'c', 'd', 'e'];
    expect(dateKey(dates, 'c', 'ArrowLeft')).toBe('b');
    expect(dateKey(dates, 'c', 'ArrowRight')).toBe('d');
    expect(dateKey(dates, 'a', 'ArrowLeft')).toBe('a');
    expect(dateKey(dates, 'e', 'PageUp')).toBe('e');
    expect(dateKey(dates, 'd', 'PageDown')).toBe('a');
    expect(dateKey(dates, 'c', 'Home')).toBe('a');
    expect(dateKey(dates, 'c', 'End')).toBe('e');
    expect(dateKey(dates, 'c', 'Enter')).toBeNull();
  });
});

describe('timeline value text with several rows', () => {
  const pct = (v: number) => `${Math.round(v * 100)} %`;

  it('names every row next to its own share, so no value is shown without its source or region', () => {
    expect(rowShareParts([{ label: 'CHIRPS', share: 0.51 }, { label: 'ERA5', share: 0.4 }], pct, 'sin datos')).toBe('CHIRPS 51 %; ERA5 40 %');
  });

  it('says "no data" for a row without a value instead of borrowing another row', () => {
    expect(rowShareParts([{ label: 'Choluteca', share: 1 }, { label: 'Valle', share: null }], pct, 'sin datos')).toBe('Choluteca 100 %; Valle sin datos');
  });
});
