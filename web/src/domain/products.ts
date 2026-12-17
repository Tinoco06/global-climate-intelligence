import type { Catalog, ProductId } from '../types';
import type { Locale } from '../i18n/locale';
import { productOf } from './dates';

/**
 * Plain-language names for the two data products. The technical name (CHIRPS, ERA5) comes second; the catalog
 * short_name (e.g. "SPI-3 CHIRPS" or "[SINTÉTICO] SPI-3 CHIRPS") stays available for traceability.
 */
const PLAIN: Record<Locale, Record<ProductId, string>> = {
  es: { spc03: 'Satélites y estaciones', spa03: 'Reconstrucción climática' },
  en: { spc03: 'Satellites and stations', spa03: 'Climate reconstruction' },
};
const BASIS: Record<Locale, Record<ProductId, string>> = {
  es: { spc03: 'la estimación por satélites y estaciones', spa03: 'la reconstrucción climática' },
  en: { spc03: 'the satellite-and-station estimate', spa03: 'the climate reconstruction' },
};
const TERM: Record<ProductId, string> = { spc03: 'CHIRPS', spa03: 'ERA5' };

export function productPlain(id: string, locale: Locale = 'es'): string {
  return (PLAIN[locale] as Record<string, string>)[id] ?? id;
}

/** Phrase for "Según …": "la estimación por satélites y estaciones". */
export function productBasis(id: string, locale: Locale = 'es'): string {
  return (BASIS[locale] as Record<string, string>)[id] ?? id;
}

export function productTerm(id: string): string {
  return (TERM as Record<string, string>)[id] ?? id;
}

/** Glossary id of a product. */
export function productGlossaryId(id: ProductId): 'chirps' | 'era5' {
  return id === 'spc03' ? 'chirps' : 'era5';
}

/** "[SINTÉTICO] " (with trailing space) when the catalog short name carries a marker prefix, else "". */
export function syntheticPrefix(catalog: Catalog, id: ProductId): string {
  const m = /^\[[^\]]+\]\s*/.exec(productOf(catalog, id).short_name);
  return m ? m[0] : '';
}

/** Catalog short name, unchanged: the traceable technical identifier. */
export function productTechnical(catalog: Catalog, id: ProductId): string {
  return productOf(catalog, id).short_name;
}

/** Technical term with the synthetic marker when present: "CHIRPS" or "[SINTÉTICO] CHIRPS". */
export function productTermTagged(catalog: Catalog, id: ProductId): string {
  return `${syntheticPrefix(catalog, id)}${productTerm(id)}`;
}

/** One-line text label: "Satélites y estaciones (CHIRPS)" or "Satélites y estaciones ([SINTÉTICO] CHIRPS)". */
export function productText(catalog: Catalog, id: ProductId, locale: Locale = 'es'): string {
  return `${productPlain(id, locale)} (${productTermTagged(catalog, id)})`;
}
