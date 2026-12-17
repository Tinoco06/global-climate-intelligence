import { useEffect, useState, type ReactNode } from 'react';
import type { Theme } from '../prefs';
import type { Locale } from '../i18n/locale';
import { Icon } from '../components/Icon';
import { useT } from '../i18n';

interface Props {
  theme: Theme;
  locale: Locale;
  onTheme: (t: Theme) => void;
  onLocale: (l: Locale) => void;
  /** scope switch and source selector, placed in the middle */
  children: ReactNode;
  compact: boolean;
}

function useFullscreen(): [boolean, () => void] {
  const [on, setOn] = useState(() => typeof document !== 'undefined' && document.fullscreenElement !== null);
  useEffect(() => {
    const sync = () => setOn(document.fullscreenElement !== null);
    document.addEventListener('fullscreenchange', sync);
    return () => document.removeEventListener('fullscreenchange', sync);
  }, []);
  const toggle = () => {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
    else void document.documentElement.requestFullscreen?.().catch(() => undefined);
  };
  return [on, toggle];
}

/** The observatory's mark: Honduras' latitude band crossed by an isoline, drawn for this interface. */
function Mark() {
  return (
    <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <circle cx="16" cy="16" r="14.5" className="brand-mark-ring" />
      <path d="M4.5 12.5h23M3.5 19.5h25" className="brand-mark-lat" />
      <path d="M6 22c3.5-1 4.5-7.5 9-8.5s5.5 4 11-1.5" className="brand-mark-iso" />
    </svg>
  );
}

/** Identity, the analysis scope and source, and the reader's preferences. */
export function TopBar({ theme, locale, onTheme, onLocale, children, compact }: Props) {
  const t = useT();
  const [full, toggleFull] = useFullscreen();
  const canFull = typeof document !== 'undefined' && document.fullscreenEnabled;
  const nextLocale: Locale = locale === 'es' ? 'en' : 'es';
  return (
    <header className="topbar" data-obstruct="top">
      <div className="brand">
        <Mark />
        <span className="brand-text">
          <span className="brand-name">{compact ? t.app.short : t.app.title}</span>
          {!compact && <span className="brand-sub">{t.app.subtitle}</span>}
        </span>
      </div>
      <div className="topbar-center">{children}</div>
      <div className="topbar-prefs">
        {locale === 'en' && (
          <span className="beta" title={t.prefs.enBeta}>
            beta
            <span className="sr-only">{t.prefs.enBeta}</span>
          </span>
        )}
        <button
          type="button"
          className="icon-btn"
          onClick={() => onLocale(nextLocale)}
          aria-label={`${t.prefs.language}: ${t.prefs.langNames[locale]}. ${t.prefs.langNames[nextLocale]}`}
          title={`${t.prefs.language}: ${t.prefs.langNames[nextLocale]}`}
        >
          <span className="lang-code" aria-hidden="true">
            {t.prefs.langShort[locale]}
          </span>
        </button>
        <button
          type="button"
          className="icon-btn"
          onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={theme === 'dark' ? t.prefs.toLight : t.prefs.toDark}
          title={theme === 'dark' ? t.prefs.toLight : t.prefs.toDark}
        >
          <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
        </button>
        {canFull && !compact && (
          <button
            type="button"
            className="icon-btn"
            onClick={toggleFull}
            aria-pressed={full}
            aria-label={full ? t.prefs.exitFullscreen : t.prefs.fullscreen}
            title={full ? t.prefs.exitFullscreen : t.prefs.fullscreen}
          >
            <Icon name={full ? 'exitFullscreen' : 'fullscreen'} />
          </button>
        )}
      </div>
    </header>
  );
}
