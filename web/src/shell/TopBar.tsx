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
  /** scope switch and source selector, set on the floating toolbar in the middle */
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

/** Language, theme and full screen: round glass buttons at the right end of the bar; full screen glows warm while on. */
function Prefs({ theme, locale, onTheme, onLocale, compact }: Omit<Props, 'children'>) {
  const t = useT();
  const [full, toggleFull] = useFullscreen();
  const canFull = typeof document !== 'undefined' && document.fullscreenEnabled;
  const nextLocale: Locale = locale === 'es' ? 'en' : 'es';
  const themeLabel = theme === 'dark' ? t.prefs.toLight : t.prefs.toDark;
  const fullLabel = full ? t.prefs.exitFullscreen : t.prefs.fullscreen;
  return (
    <div className="topbar-prefs">
      <button
        type="button"
        className="icon-btn topbar-btn"
        onClick={() => onLocale(nextLocale)}
        aria-label={`${t.prefs.language}: ${t.prefs.langNames[locale]}. ${t.prefs.langNames[nextLocale]}`}
        title={`${t.prefs.language}: ${t.prefs.langNames[nextLocale]}`}
      >
        <span className="lang-code" aria-hidden="true">
          {t.prefs.langShort[locale]}
        </span>
      </button>
      <button type="button" className="icon-btn topbar-btn" onClick={() => onTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={themeLabel} title={themeLabel}>
        <Icon name={theme === 'dark' ? 'sun' : 'moon'} />
      </button>
      {canFull && !compact && (
        <button type="button" className="icon-btn icon-btn-warm topbar-btn" onClick={toggleFull} aria-pressed={full} aria-label={fullLabel} title={fullLabel}>
          <Icon name={full ? 'exitFullscreen' : 'fullscreen'} />
        </button>
      )}
    </div>
  );
}

/**
 * The top of the window: the identity at the left, the analysis scope and source on a floating glass toolbar in the
 * middle, the reader's preferences at the right. No band across the window: the map runs up to the frame.
 */
export function TopBar({ children, ...prefs }: Props) {
  const t = useT();
  return (
    <header className="topbar" data-obstruct="top">
      <div className="brand">
        <Mark />
        <span className="brand-text">
          <span className="brand-name">{prefs.compact ? t.app.short : t.app.title}</span>
          {!prefs.compact && <span className="brand-sub">{t.app.subtitle}</span>}
        </span>
      </div>
      <div className="toolbar">{children}</div>
      <Prefs {...prefs} />
    </header>
  );
}
