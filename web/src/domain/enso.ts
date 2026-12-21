/**
 * The ENSO analog years (schema 2.3, ADR-0025), read as the engine wrote them. Which episodes are analogs was decided by
 * the engine from the RONI file; nothing here chooses, ranks, averages or fills anything. Each episode is a line of the
 * regional mean from July of its first year to June of the next, taken as published from the per-year statistics files
 * of ONE product. A dekad a file does not have is a null, never another date and never a value carried forward.
 */
import type { EnsoAnalog, EnsoSeasonRef, StatsFile } from '../types';
import type { Locale } from '../i18n/locale';
import type { BandSlots } from './compendium';
import { formatDateLong, formatSeason } from './dates';
import { SLOTS } from './history';

/** The axis of this section starts in July (month index 6). */
export const ENSO_START_MONTH = 6;

/** Colour slots of the lines: 1 is the current episode (the emphasis colour of the history view), 2–5 the analogs, oldest first. */
export type EnsoSlot = 1 | 2 | 3 | 4 | 5;

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The 36 dekad dates of a window that starts on the first day of a month: three per month, for twelve months. A start
 * that is not the first day of a month gives none (the engine always writes the first of July).
 */
export function windowSlots(from: string): string[] {
  const m = /^(\d{4})-(\d{2})-01$/.exec(from);
  const year = Number(m?.[1]);
  const month = Number(m?.[2]);
  if (!m || month < 1 || month > 12) return [];
  const out: string[] = [];
  for (let i = 0; i < SLOTS; i++) {
    const mi = month - 1 + Math.floor(i / 3);
    out.push(`${year + Math.floor(mi / 12)}-${pad((mi % 12) + 1)}-${['01', '11', '21'][i % 3]}`);
  }
  return out;
}

/** The calendar years a window touches (two for July–June), ascending. */
export function windowYears(from: string): number[] {
  return [...new Set(windowSlots(from).map((d) => Number(d.slice(0, 4))))];
}

/** Values given by calendar dekad slot (January first) in the order of an axis that starts in `startMonth` (0 = January). */
export function rotateSlots<T>(values: readonly T[], startMonth: number = ENSO_START_MONTH): T[] {
  const k = (((startMonth * 3) % values.length) + values.length) % values.length;
  return [...values.slice(k), ...values.slice(0, k)];
}

/** The band of the reference years re-ordered July → June (same four edges, same values: only the order changes). */
export function bandJulJun(band: BandSlots): BandSlots {
  return { min: rotateSlots(band.min), q25: rotateSlots(band.q25), q75: rotateSlots(band.q75), max: rotateSlots(band.max) };
}

/**
 * The regional mean of one region on each date, read from the statistics files given (one per calendar year the window
 * touches; a file not yet loaded is null). A date no file has, a missing record and every date after `lastDate` are null.
 */
function lineOver(files: readonly (StatsFile | null)[], regionId: string, dates: readonly string[], lastDate: string | null): (number | null)[] {
  return dates.map((d) => {
    if (lastDate !== null && d > lastDate) return null;
    for (const f of files) {
      const i = f ? f.dates.indexOf(d) : -1;
      if (f && i >= 0) return f.regions[regionId]?.records[i]?.mean ?? null;
    }
    return null;
  });
}

/** An analog episode: the 36 dekads of its window, from the statistics of its two calendar years. */
export function analogLine(statsY0: StatsFile | null, statsY1: StatsFile | null, regionId: string, window: Pick<EnsoAnalog['window'], 'from'>): (number | null)[] {
  return lineOver([statsY0, statsY1], regionId, windowSlots(window.from), null);
}

/** The current episode: the same window, but nothing after `lastDate` (the product's last dekad): the line stops there, never extended. */
export function currentLine(statsY0: StatsFile | null, statsY1: StatsFile | null, regionId: string, window: Pick<EnsoAnalog['window'], 'from'>, lastDate: string | null): (number | null)[] {
  return lineOver([statsY0, statsY1], regionId, windowSlots(window.from), lastDate);
}

/** The date of the last value of a line over a window, or null when it has none. */
export function lastValueDate(line: readonly (number | null)[], from: string): string | null {
  const dates = windowSlots(from);
  for (let i = Math.min(line.length, dates.length) - 1; i >= 0; i--) if (line[i] !== null && line[i] !== undefined) return dates[i] ?? null;
  return null;
}

/** The analogs oldest first (by the start of their window), as the colours are assigned. A copy. */
export function oldestFirst(analogs: readonly EnsoAnalog[]): EnsoAnalog[] {
  return [...analogs].sort((a, b) => a.window.from.localeCompare(b.window.from));
}

/**
 * Colour slot of the i-th analog (0 = oldest): 2, 3, 4, then 5. The colours are never cycled; a fifth analog or more
 * would share slot 5, and the names at the ends of the lines and the table tell them apart.
 */
export function analogSlot(i: number): EnsoSlot {
  return Math.min(i + 2, 5) as EnsoSlot;
}

/** The day a provider's `Last-Modified` header names, as "3 dic 2026" (UTC day); null when it cannot be read. */
export function fileDate(lastModified: string | null | undefined, locale: Locale = 'es'): string | null {
  const ms = lastModified ? Date.parse(lastModified) : Number.NaN;
  if (Number.isNaN(ms)) return null;
  const d = new Date(ms);
  return formatDateLong(`${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`, locale);
}

const SEASON_CODES = ['DJF', 'JFM', 'FMA', 'MAM', 'AMJ', 'MJJ', 'JJA', 'JAS', 'ASO', 'SON', 'OND', 'NDJ'] as const;

/**
 * A RONI season in words: "SON 2026" is "septiembre–noviembre de 2026" (the year is that of the season's central month, so
 * DJF 1992 starts in December 1991). A code that is not one of the twelve returns `fallback`.
 */
export function seasonText(ref: EnsoSeasonRef, locale: Locale, fallback: string): string {
  const k = (SEASON_CODES as readonly string[]).indexOf(ref.season);
  if (k < 0) return fallback;
  const ym = (month: number): string => {
    const y = ref.year + (month < 1 ? -1 : month > 12 ? 1 : 0);
    return `${y}-${pad(month < 1 ? month + 12 : month > 12 ? month - 12 : month)}`;
  };
  return formatSeason(ym(k), ym(k + 2), locale);
}
