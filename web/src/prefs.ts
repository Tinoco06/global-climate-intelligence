import { DEFAULT_LOCALE, isLocale, type Locale } from './i18n/locale';

/**
 * Interface preferences kept in the browser only (no account, no server). There is no motion preference: the
 * animations are always on, whatever the system asks (owner decision, ADR-0021); an old stored choice is ignored.
 */
export type Theme = 'dark' | 'light';

export interface Prefs {
  theme: Theme;
  locale: Locale;
}

export const PREFS_KEY = 'gci.prefs.v1';

/** The observatory opens dark (ADR-0018); light is one click away and remembered. */
export const DEFAULT_PREFS: Prefs = { theme: 'dark', locale: DEFAULT_LOCALE };

export function isTheme(v: unknown): v is Theme {
  return v === 'dark' || v === 'light';
}

/** Parse stored preferences; anything unknown or malformed falls back to the defaults, field by field. */
export function parsePrefs(raw: string | null): Prefs {
  if (!raw) return DEFAULT_PREFS;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return DEFAULT_PREFS;
  }
  if (data === null || typeof data !== 'object') return DEFAULT_PREFS;
  const o = data as Record<string, unknown>;
  return {
    theme: isTheme(o.theme) ? o.theme : DEFAULT_PREFS.theme,
    locale: isLocale(o.locale) ? o.locale : DEFAULT_PREFS.locale,
  };
}

export function serializePrefs(p: Prefs): string {
  return JSON.stringify({ theme: p.theme, locale: p.locale });
}

type ReadStore = Pick<Storage, 'getItem'>;
type WriteStore = Pick<Storage, 'setItem'>;

/** Storage can be missing or blocked (private modes, policies): preferences then simply are not remembered. */
export function readPrefs(store: ReadStore | null | undefined): Prefs {
  try {
    return parsePrefs(store?.getItem(PREFS_KEY) ?? null);
  } catch {
    return DEFAULT_PREFS;
  }
}

export function writePrefs(store: WriteStore | null | undefined, p: Prefs): boolean {
  try {
    store?.setItem(PREFS_KEY, serializePrefs(p));
    return Boolean(store);
  } catch {
    return false;
  }
}

/** Browser storage when it can be reached; null otherwise. */
export function browserStore(): Storage | null {
  try {
    return typeof window !== 'undefined' ? window.localStorage : null;
  } catch {
    return null;
  }
}
