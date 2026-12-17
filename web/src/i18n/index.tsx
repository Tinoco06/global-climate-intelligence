import { createContext, useContext, type ReactNode } from 'react';
import { es } from './es';
import { en } from './en';
import type { Dict } from './dict';
import { glossary, notMeasured, spiClasses, type GlossaryEntry, type GlossaryId } from './glossary';
import { glossaryEn, notMeasuredEn, spiClassesEn } from './glossary.en';
import type { Locale } from './locale';

export type { Dict } from './dict';

/** Everything a component needs to speak the interface language. */
export interface I18n {
  locale: Locale;
  t: Dict;
  glossary: Readonly<Record<GlossaryId, GlossaryEntry>>;
  classNames: Readonly<Record<string, string>>;
  notMeasured: string;
}

const BUNDLES: Readonly<Record<Locale, I18n>> = {
  es: { locale: 'es', t: es, glossary, classNames: spiClasses, notMeasured },
  en: { locale: 'en', t: en, glossary: glossaryEn, classNames: spiClassesEn, notMeasured: notMeasuredEn },
};

const I18nContext = createContext<I18n>(BUNDLES.es);

export function bundleFor(locale: Locale): I18n {
  return BUNDLES[locale];
}

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  return <I18nContext.Provider value={BUNDLES[locale]}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}

/** The dictionary of the current interface language. Spanish by default. */
export function useT(): Dict {
  return useContext(I18nContext).t;
}
