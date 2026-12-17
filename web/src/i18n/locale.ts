/** Interface languages. Spanish is the primary language (ADR-0010); English is a beta, not yet reviewed. */
export type Locale = 'es' | 'en';
export const LOCALES: readonly Locale[] = ['es', 'en'] as const;
export const DEFAULT_LOCALE: Locale = 'es';

export function isLocale(v: unknown): v is Locale {
  return v === 'es' || v === 'en';
}
