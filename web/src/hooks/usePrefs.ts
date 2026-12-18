import { useCallback, useEffect, useState } from 'react';
import { browserStore, readPrefs, writePrefs, type Prefs, type Theme } from '../prefs';
import type { Locale } from '../i18n/locale';

/**
 * Apply the preferences to the document: theme attribute, colour scheme and language. data-motion is always "full":
 * the animations are always on (ADR-0021), and the style sheets read this attribute instead of prefers-reduced-motion.
 */
export function applyPrefs(p: Prefs): void {
  const root = document.documentElement;
  root.dataset.theme = p.theme;
  root.style.colorScheme = p.theme;
  root.lang = p.locale;
  root.dataset.motion = 'full';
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
