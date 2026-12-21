import { describe, expect, it } from 'vitest';
import { tinyBase, tinyYear } from './__fixtures__/tiny';
import { yearView } from './domain/yearView';
import { historyMatrix, pickAt } from './domain/history';
import { yearLabel, yearOptions } from './domain/years';
import { selectionForPick, selectionForYear } from './workspaceRules';
import { en } from './i18n/en';
import { es } from './i18n/es';
import type { Selection } from './state';

async function cat(year: number) {
  return yearView(await tinyBase(), await tinyYear(year)).catalog;
}

describe('selectionForYear', () => {
  const sel: Selection = { product: 'spc03', region: 'HN-CH', date: '2025-01-11' };

  it('keeps the same day and month when the new year has that dekad', async () => {
    const r = selectionForYear(await cat(2026), 'explore', sel, 2026);
    expect(r).toEqual({ sel: { ...sel, date: '2026-01-11' }, kept: true });
  });

  it('goes to the last available date of the new year, and says so, when it does not', async () => {
    const r = selectionForYear(await cat(2026), 'explore', { ...sel, date: '2025-07-21' }, 2026);
    expect(r).toEqual({ sel: { ...sel, date: '2026-01-21' }, kept: false });
  });

  it('judges each source on its own dates', async () => {
    // ERA5 has 1 February 2026, CHIRPS does not
    const era = selectionForYear(await cat(2026), 'explore', { ...sel, product: 'spa03', date: '2025-02-01' }, 2026);
    expect(era.sel.date).toBe('2026-02-01');
    expect(era.kept).toBe(true);
    const chirps = selectionForYear(await cat(2026), 'explore', { ...sel, date: '2025-02-01' }, 2026);
    expect(chirps.sel.date).toBe('2026-01-21');
    expect(chirps.kept).toBe(false);
  });

  it('in the compare view only the common period counts', async () => {
    const r = selectionForYear(await cat(2026), 'compare', { ...sel, product: 'spa03', date: '2025-02-01' }, 2026);
    expect(r.sel.date).toBe('2026-01-21');
    expect(r.kept).toBe(false);
  });

  it('going back to a complete year keeps the dekad', async () => {
    const r = selectionForYear(await cat(2025), 'explore', { ...sel, date: '2026-01-21' }, 2025);
    expect(r).toEqual({ sel: { ...sel, date: '2025-01-21' }, kept: true });
  });

  it('leaves everything else of the selection alone', async () => {
    const r = selectionForYear(await cat(2025), 'explore', { product: 'spa03', region: 'HN-VA', date: '2026-01-01' }, 2025);
    expect(r.sel).toMatchObject({ product: 'spa03', region: 'HN-VA' });
  });
});

describe('year options', () => {
  it('lists every catalog year with its status, newest last, and names an incomplete year', async () => {
    const base = await tinyBase();
    const opts = yearOptions(base.catalog);
    expect(opts.map((o) => o.year)).toEqual([2025, 2026]);
    expect(opts.map((o) => o.status)).toEqual(['complete', 'year_to_date']);
    // the status is the least complete of the sources; `until` is the last date both have
    expect(opts.map((o) => o.until)).toEqual(['2025-12-21', '2026-01-21']);
  });

  it('labels years: plain when complete, "hasta <día mes>" when year to date, "con huecos" when it has gaps', async () => {
    const base = await tinyBase();
    const [a, b] = yearOptions(base.catalog);
    expect(yearLabel(a!, es.years, 'es')).toBe('2025');
    expect(yearLabel(b!, es.years, 'es')).toBe('2026 (hasta 21 ene)');
    expect(yearLabel(b!, en.years, 'en')).toBe('2026 (to 21 Jan)');
    expect(yearLabel({ year: 2019, status: 'incomplete', until: '2019-12-21' }, es.years, 'es')).toBe('2019 (con huecos)');
    expect(yearLabel({ year: 2019, status: 'incomplete', until: '2019-12-21' }, en.years, 'en')).toBe('2019 (with gaps)');
  });
});

describe('selectionForPick: a cell of the history matrix', () => {
  const sel: Selection = { product: 'spc03', region: 'HN-CH', date: '2026-01-21' };

  it('selects the year and the exact date of the cell', async () => {
    const r = selectionForPick(await cat(2025), 'history', sel, 2025, '2025-07-11');
    expect(r).toEqual({ sel: { ...sel, date: '2025-07-11' }, kept: true });
  });

  it('keeps the region and the source', async () => {
    const r = selectionForPick(await cat(2025), 'history', { ...sel, product: 'spa03' }, 2025, '2025-03-01');
    expect(r.sel).toMatchObject({ product: 'spa03', region: 'HN-CH', date: '2025-03-01' });
  });

  it('a date the year does not have (a stale cell) falls back to the year change rule, with a notice', async () => {
    const r = selectionForPick(await cat(2026), 'history', { ...sel, date: '2025-07-21' }, 2026, '2026-07-21');
    expect(r).toEqual({ sel: { ...sel, date: '2026-01-21' }, kept: false });
  });
});

describe('choosing a cell of the history matrix', () => {
  it('changes the year and the date of the whole app: the cell\'s exact date, in the cell\'s year', async () => {
    const y25 = await tinyYear(2025);
    const y26 = await tinyYear(2026);
    const rows = historyMatrix([2025, 2026], new Map([[2025, y25.stats.spc03], [2026, y26.stats.spc03]]), 'HN-CH');
    const sel: Selection = { product: 'spc03', region: 'HN-CH', date: '2026-01-21' };
    // Enter on the 2025 row, 21 July
    const hit = pickAt(rows, { row: rows.findIndex((r) => r.year === 2025), slot: 20 });
    expect(hit).toEqual({ year: 2025, date: '2025-07-21' });
    const next = selectionForPick(await cat(hit!.year), 'history', sel, hit!.year, hit!.date);
    expect(next.sel).toEqual({ product: 'spc03', region: 'HN-CH', date: '2025-07-21' });
    expect(next.sel.date.startsWith('2025-')).toBe(true);
    expect(next.kept).toBe(true);
    // and the other way, back to the year in progress
    const back = pickAt(rows, { row: rows.findIndex((r) => r.year === 2026), slot: 1 });
    expect(selectionForPick(await cat(2026), 'history', next.sel, 2026, back!.date).sel.date).toBe('2026-01-11');
  });
});
