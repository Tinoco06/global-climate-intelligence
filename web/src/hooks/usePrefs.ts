import { useCallback, useEffect, useState } from 'react';
import { browserStore, readPrefs, writePrefs, type Prefs, type Theme } from '../prefs';
import type { Locale } from '../i18n/locale';

/** Apply the preferences to the document: theme attribute, colour scheme and language. */
export function applyPrefs(p: Prefs): void {
  const root = document.documentElement;
  root.dataset.theme = p.theme;
  root.style.colorScheme = p.theme;
  root.lang = p.locale;
}

/** Theme and language, remembered in this browser only. */
export function usePrefs(): {
  prefs: Prefs;
  setTheme: (t: Theme) => void;
  setLocale: (l: Locale) => void;
} {
  const [prefs, setPrefs] = useState<Prefs>(() => readPrefs(browserStore()));
  useEffect(() => {
    applyPrefs(prefs);
    writePrefs(browserStore(), prefs);
  }, [prefs]);
  const setTheme = useCallback((theme: Theme) => setPrefs((p) => ({ ...p, theme })), []);
  const setLocale = useCallback((locale: Locale) => setPrefs((p) => ({ ...p, locale })), []);
  return { prefs, setTheme, setLocale };
}
