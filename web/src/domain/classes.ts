import type { LegendClass } from '../types';
import { spiClasses } from '../i18n/glossary';

/** Plain name of a legend class (e.g. "Déficit moderado"). Falls back to the catalog interval label. */
export function className(c: LegendClass): string {
  return (spiClasses as Record<string, string>)[c.id] ?? c.label;
}

/** Plain name with the numeric interval kept visible: "Déficit moderado (−1.5 a −1)". */
export function classLabel(c: LegendClass): string {
  const name = (spiClasses as Record<string, string>)[c.id];
  return name ? `${name} (${c.label})` : c.label;
}
