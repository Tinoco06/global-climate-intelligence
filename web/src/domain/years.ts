/** The years of the package as the year selector offers them. Nothing here compares one year with another. */
import type { CatalogV2, YearStatus } from '../types';
import type { Dict } from '../i18n/dict';
import type { Locale } from '../i18n/locale';
import { formatDayMonth } from './dates';

export interface YearOption {
  year: number;
  /** the least complete status among the sources */
  status: YearStatus;
  /** the last date every source has in that year */
  until: string;
}

const ORDER: Record<YearStatus, number> = { complete: 0, year_to_date: 1, incomplete: 2 };

/** One option per catalog year, ascending. */
export function yearOptions(catalog: Pick<CatalogV2, 'years' | 'products'>): YearOption[] {
  return catalog.years.map((year) => {
    let status: YearStatus = 'complete';
    let until = '';
    for (const p of catalog.products) {
      const s = p.coverage.years.find((y) => y.year === year)?.status ?? 'incomplete';
      if (ORDER[s] > ORDER[status]) status = s;
      const last = p.temporal.dates.filter((d) => d.startsWith(`${year}-`)).reduce((a, d) => (d > a ? d : a), '');
      if (last && (until === '' || last < until)) until = last;
    }
    return { year, status, until };
  });
}

/** "2025", "2026 (hasta 21 oct)", "2019 (con huecos)": a year that is not complete says so where it is chosen. */
export function yearLabel(o: YearOption, words: Dict['years'], locale: Locale): string {
  if (o.status === 'complete') return String(o.year);
  if (o.status === 'year_to_date' && o.until) return words.untilOption(o.year, formatDayMonth(o.until, locale));
  return words.gapsOption(o.year);
}
