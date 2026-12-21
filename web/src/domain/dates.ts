import type { Catalog, CatalogProduct, ProductId } from '../types';
import type { Locale } from '../i18n/locale';

export function productOf(catalog: Catalog, id: ProductId): CatalogProduct {
  const p = catalog.products.find((x) => x.id === id);
  if (!p) throw new Error(`Producto desconocido: ${id}`);
  return p;
}

/** Dates offered by the selector: ONLY the dates the product actually has, sorted ascending. */
export function productDates(catalog: Catalog, id: ProductId): string[] {
  return [...productOf(catalog, id).temporal.dates].sort();
}

export function lastDate(dates: readonly string[]): string | null {
  return dates.length ? (dates[dates.length - 1] ?? null) : null;
}

export function isLastDate(dates: readonly string[], date: string): boolean {
  return lastDate(dates) === date;
}

/** Move by delta positions inside the available dates; clamps at the ends, never invents a date. */
export function stepDate(dates: readonly string[], current: string, delta: number): string {
  const i = dates.indexOf(current);
  if (i < 0) return lastDate(dates) ?? current;
  const j = Math.min(dates.length - 1, Math.max(0, i + delta));
  return dates[j] ?? current;
}

export interface SnapResult {
  date: string;
  /** true when `requested` was not available and another date was chosen */
  snapped: boolean;
}

/**
 * Pick a date for a (possibly different) product. Keeps `requested` if available; otherwise the latest
 * available date not after it (never a later one, never an extrapolation); otherwise the first date.
 */
export function snapDate(dates: readonly string[], requested: string): SnapResult {
  if (dates.includes(requested)) return { date: requested, snapped: false };
  let best: string | null = null;
  for (const d of dates) if (d <= requested) best = d;
  return { date: best ?? dates[0] ?? requested, snapped: true };
}

/** Intersection of two date lists (sorted). */
export function intersectDates(a: readonly string[], b: readonly string[]): string[] {
  const sb = new Set(b);
  return a.filter((d) => sb.has(d)).sort();
}

/** Common period computed from the products' own date lists. */
export function commonPeriodDates(catalog: Catalog): string[] {
  const lists = catalog.products.map((p) => p.temporal.dates);
  const first = lists[0];
  if (!first) return [];
  return lists.slice(1).reduce((acc, l) => intersectDates(acc, l), [...first].sort());
}

export function inCommonPeriod(catalog: Catalog, date: string): boolean {
  return catalog.common_period.dates.includes(date);
}

/** Dekad slots of a calendar year: days 1, 11 and 21 of every month (36 slots). */
export function yearSlots(year: number): string[] {
  const out: string[] = [];
  for (let m = 1; m <= 12; m++) {
    for (const d of [1, 11, 21]) {
      out.push(`${year}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`);
    }
  }
  return out;
}

export function dateToMs(date: string): number {
  return Date.parse(`${date}T00:00:00Z`);
}

const MONTHS_SHORT: Record<Locale, readonly string[]> = {
  es: ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'],
  en: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
};
const MONTHS_LONG: Record<Locale, readonly string[]> = {
  es: ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'],
  en: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
};

export function monthShort(monthIndex0: number, locale: Locale = 'es'): string {
  return MONTHS_SHORT[locale][monthIndex0] ?? '';
}

export function monthLong(monthIndex0: number, locale: Locale = 'es'): string {
  return MONTHS_LONG[locale][monthIndex0] ?? '';
}

/** "2026-10-21" -> "21 oct 2026" (es) or "21 Oct 2026" (en) */
export function formatDateLong(date: string, locale: Locale = 'es'): string {
  const [y, m, d] = date.split('-');
  const mi = Number(m) - 1;
  return `${Number(d)} ${MONTHS_SHORT[locale][mi] ?? m} ${y}`;
}

/** "2026-10-21" -> "21 de octubre de 2026" (es) or "21 October 2026" (en) */
export function formatDateFull(date: string, locale: Locale = 'es'): string {
  const [y, m, d] = date.split('-');
  const month = MONTHS_LONG[locale][Number(m) - 1] ?? m;
  return locale === 'es' ? `${Number(d)} de ${month} de ${y}` : `${Number(d)} ${month} ${y}`;
}

/** "2026-10-21" -> "21 oct" (es) or "21 Oct" (en): day and month only, for dense axes. */
export function formatDayMonth(date: string, locale: Locale = 'es'): string {
  const [, m, d] = date.split('-');
  return `${Number(d)} ${MONTHS_SHORT[locale][Number(m) - 1] ?? m}`;
}

/** "2026-11-21" (the year is ignored) -> "21 de noviembre" (es) or "21 November" (en) */
export function formatDayMonthLong(date: string, locale: Locale = 'es'): string {
  const [, m, d] = date.split('-');
  const month = MONTHS_LONG[locale][Number(m) - 1] ?? m;
  return locale === 'es' ? `${Number(d)} de ${month}` : `${Number(d)} ${month}`;
}

/** "2027-01" -> "enero de 2027" (es) or "January 2027" (en). */
export function formatMonthYear(ym: string, locale: Locale = 'es'): string {
  const [y, m] = ym.split('-');
  const month = MONTHS_LONG[locale][Number(m) - 1] ?? m;
  return locale === 'es' ? `${month} de ${y}` : `${month} ${y}`;
}

/**
 * A season from its first and last months: "enero–marzo de 2027" (es) or "January–March 2027" (en). Months of
 * different years keep both years.
 */
/** The season in short month names, for tight spaces such as the timeline: "ene–mar 2027", "dic 2026–feb 2027". */
export function formatSeasonShort(from: string, to: string, locale: Locale = 'es'): string {
  const [y1, m1] = from.split('-');
  const [y2, m2] = to.split('-');
  const a = MONTHS_SHORT[locale][Number(m1) - 1] ?? m1;
  const b = MONTHS_SHORT[locale][Number(m2) - 1] ?? m2;
  return y1 === y2 ? `${a}–${b} ${y2}` : `${a} ${y1}–${b} ${y2}`;
}

export function formatSeason(from: string, to: string, locale: Locale = 'es'): string {
  const [y1, m1] = from.split('-');
  const [y2, m2] = to.split('-');
  const a = MONTHS_LONG[locale][Number(m1) - 1] ?? m1;
  const b = MONTHS_LONG[locale][Number(m2) - 1] ?? m2;
  if (y1 !== y2) return `${formatMonthYear(from, locale)}–${formatMonthYear(to, locale)}`;
  return locale === 'es' ? `${a}–${b} de ${y2}` : `${a}–${b} ${y2}`;
}
