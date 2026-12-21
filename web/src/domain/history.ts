/**
 * The history views: years side by side. Every function here reads what the engine computed for ONE year at a time
 * and lays it out; none of them compares years, ranks them, averages across them or fills a gap. A date a year lacks
 * is a null cell, and a dekad that is not in a year is never replaced by another date.
 */
import type { StatsFile, StatsRecord, StatsRegion } from '../types';
import { dekadSlot } from './timeline';

export const SLOTS = 36;
/** Classed bins of the share of area: 0–20, 20–40, 40–60, 60–80 and 80–100 %. */
export const SHARE_BINS = 5;

/** Bin of a share (0–1): each bin includes its lower edge and the last one includes 100 %; -1 when there is no value. */
export function shareBin(share: number | null): number {
  if (share === null || Number.isNaN(share)) return -1;
  const i = Math.floor(Math.min(1, Math.max(0, share)) * SHARE_BINS + 1e-9);
  return Math.min(SHARE_BINS - 1, i);
}

export interface HistoryCell {
  date: string;
  /** engine share of the valid area with SPI-3 ≤ −1 (0–1); null = the record or value is missing */
  share: number | null;
  /** engine share with SPI-3 ≤ −2, when the statistics have it */
  share2: number | null;
  mean: number | null;
  /** classed bin of `share` (0–4), -1 = no value */
  bin: number;
}

export type RowState = 'loaded' | 'pending';

export interface HistoryRow {
  year: number;
  state: RowState;
  /** one per dekad of the year: null where the year has no such date (or its statistics have not arrived) */
  cells: (HistoryCell | null)[];
}

const empty = (): (HistoryCell | null)[] => Array.from({ length: SLOTS }, () => null);

/** One year of the matrix for a region. `stats` is null while the year's statistics have not arrived. */
export function historyRow(year: number, stats: StatsFile | null, regionId: string): HistoryRow {
  if (!stats) return { year, state: 'pending', cells: empty() };
  const region = stats.regions[regionId];
  const cells = empty();
  stats.dates.forEach((date, i) => {
    const slot = dekadSlot(date);
    if (slot < 0) return;
    const rec = region?.records[i] ?? null;
    const share = rec?.share_le_minus1 ?? null;
    cells[slot] = { date, share, share2: rec?.share_le_minus2 ?? null, mean: rec?.mean ?? null, bin: shareBin(share) };
  });
  return { year, state: 'loaded', cells };
}

/** Rows for the years of the package, newest on top. Years whose statistics are on their way are pending rows. */
export function historyMatrix(years: readonly number[], stats: ReadonlyMap<number, StatsFile>, regionId: string): HistoryRow[] {
  return [...years].sort((a, b) => b - a).map((y) => historyRow(y, stats.get(y) ?? null, regionId));
}

/**
 * The date of `year` that falls on the same day and month as `from` ("MM-DD" or a full date), only when the year has
 * it among its dates. Null otherwise: the nearest date is never offered in its place.
 */
export function sameDekad(dates: readonly string[], year: number, from: string): string | null {
  const monthDay = from.length > 5 ? from.slice(5) : from;
  const wanted = `${year}-${monthDay}`;
  return dates.includes(wanted) ? wanted : null;
}

export type SameDate =
  | { state: 'pending'; year: number }
  | { state: 'no_date'; year: number }
  | { state: 'ok'; year: number; date: string; record: StatsRecord | null; region: StatsRegion | null };

/** The engine's values of one region on the same dekad of a year. A year without that dekad says so. */
export function sameDate(stats: StatsFile | null, regionId: string, year: number, from: string): SameDate {
  if (!stats) return { state: 'pending', year };
  const date = sameDekad(stats.dates, year, from);
  if (!date) return { state: 'no_date', year };
  const region = stats.regions[regionId] ?? null;
  return { state: 'ok', year, date, record: region?.records[stats.dates.indexOf(date)] ?? null, region };
}

/** The regional mean of a year by dekad slot (36 values): null where the year has no date or the record is missing. */
export function meanBySlot(stats: StatsFile, regionId: string): (number | null)[] {
  const out: (number | null)[] = Array.from({ length: SLOTS }, () => null);
  const region = stats.regions[regionId];
  stats.dates.forEach((date, i) => {
    const slot = dekadSlot(date);
    if (slot >= 0) out[slot] = region?.records[i]?.mean ?? null;
  });
  return out;
}

// ---------------------------------------------------------------- which years the curves draw

export const MAX_CURVE_YEARS = 4;

/**
 * The selected year and the package's latest year, so a past year is always read against the current one; on the
 * latest year itself, the year before it. Only years of the package.
 */
export function defaultCurveYears(years: readonly number[], selected: number): number[] {
  const latest = years.length ? Math.max(...years) : selected;
  const other = selected === latest ? selected - 1 : latest;
  return [selected, other].filter((y, i, all) => years.includes(y) && all.indexOf(y) === i);
}

/**
 * The years of the curves, each in a fixed colour position (1–4): a year keeps its colour while others come and go,
 * because colour follows the year, not its rank. `null` is a free position.
 */
export type CurvePicks = readonly (number | null)[];

export interface CurvePick {
  year: number;
  slot: 1 | 2 | 3 | 4;
}

/** Positions filled in order with the given years of the package, four at most. */
export function picksFrom(chosen: readonly number[], years: readonly number[]): CurvePicks {
  const own = chosen.filter((y, i) => years.includes(y) && chosen.indexOf(y) === i).slice(0, MAX_CURVE_YEARS);
  return Array.from({ length: MAX_CURVE_YEARS }, (_, i) => own[i] ?? null);
}

/** The chosen years with their colour position, in position order. */
export function pickedYears(picks: CurvePicks): CurvePick[] {
  return picks.flatMap((y, i) => (y === null ? [] : [{ year: y, slot: (i + 1) as CurvePick['slot'] }]));
}

/** Add a year of the package in the first free position; nothing changes for a repeat, a stranger or a full list. */
export function addPick(picks: CurvePicks, year: number, years: readonly number[]): CurvePicks {
  const free = picks.indexOf(null);
  if (picks.includes(year) || !years.includes(year) || free < 0) return picks;
  return picks.map((y, i) => (i === free ? year : y));
}

/** Free a year's position; the last year stays (a chart needs a line). The others keep their colours. */
export function removePick(picks: CurvePicks, year: number): CurvePicks {
  if (!picks.includes(year) || pickedYears(picks).length <= 1) return picks;
  return picks.map((y) => (y === year ? null : y));
}

/**
 * A newly shown year joins the curves: in a free position, or else in place of the first year that is not the
 * latest one. The years already drawn keep their colours.
 */
export function withShownYear(picks: CurvePicks, shown: number, years: readonly number[]): CurvePicks {
  if (picks.includes(shown) || !years.includes(shown)) return picks;
  const free = picks.indexOf(null);
  const latest = Math.max(...years);
  const at = free >= 0 ? free : picks.findIndex((y) => y !== latest);
  return picks.map((y, i) => (i === at ? shown : y));
}

// ---------------------------------------------------------------- keyboard: a cursor over the matrix

export interface Cursor {
  row: number;
  slot: number;
}

/** Where a key moves the cursor on a matrix of `rows` years × 36 dekads (rows run newest first); null for other keys. */
export function moveCursor(c: Cursor, key: string, rows: number): Cursor | null {
  const clamp = (v: number, hi: number) => Math.min(hi, Math.max(0, v));
  switch (key) {
    case 'ArrowRight':
      return { row: c.row, slot: clamp(c.slot + 1, SLOTS - 1) };
    case 'ArrowLeft':
      return { row: c.row, slot: clamp(c.slot - 1, SLOTS - 1) };
    case 'ArrowDown':
      return { row: clamp(c.row + 1, rows - 1), slot: c.slot };
    case 'ArrowUp':
      return { row: clamp(c.row - 1, rows - 1), slot: c.slot };
    case 'Home':
      return { row: c.row, slot: 0 };
    case 'End':
      return { row: c.row, slot: SLOTS - 1 };
    default:
      return null;
  }
}

/** What Enter picks at the cursor: the year and exact date of a cell that has one; null for an empty or pending cell. */
export function pickAt(rows: readonly HistoryRow[], c: Cursor): { year: number; date: string } | null {
  const row = rows[c.row];
  const cell = row?.cells[c.slot] ?? null;
  return row && cell ? { year: row.year, date: cell.date } : null;
}
