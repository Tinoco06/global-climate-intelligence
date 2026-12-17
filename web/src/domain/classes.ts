import type { LegendClass } from '../types';
import type { Locale } from '../i18n/locale';
import { spiClasses } from '../i18n/glossary';

export type ClassNames = Readonly<Record<string, string>>;

/** Plain name of a legend class (e.g. "Déficit moderado"). Falls back to the catalog interval label. */
export function className(c: LegendClass, names: ClassNames = spiClasses): string {
  return names[c.id] ?? c.label;
}

/**
 * The catalog interval label in the interface language. The catalog writes intervals in Spanish ("−1.5 a −1");
 * English only swaps the connecting word. The numbers are never changed.
 */
export function intervalLabel(label: string, locale: Locale = 'es'): string {
  return locale === 'en' ? label.replace(/ a /g, ' to ') : label;
}

/** Plain name with the numeric interval kept visible: "Déficit moderado (−1.5 a −1)". */
export function classLabel(c: LegendClass, names: ClassNames = spiClasses, locale: Locale = 'es'): string {
  const name = names[c.id];
  const interval = intervalLabel(c.label, locale);
  return name ? `${name} (${interval})` : interval;
}
