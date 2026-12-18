import { useEffect, useState, type ReactNode } from 'react';
import type { Theme } from '../prefs';
import type { Locale } from '../i18n/locale';
import { Icon } from '../components/Icon';
import { useT } from '../i18n';
import { GciMark } from '../brand/GciMark';
import { useBarMark } from '../brand/useBarMark';

interface Props {
  theme: Theme;
  locale: Locale;
  onTheme: (t: Theme) => void;
  onLocale: (l: Locale) => void;
  /** scope switch and source selector, placed in the middle */
  children: ReactNode;
  compact: boolean;
  /** the source and the date on the map: a change makes the mark pulse once (ADR-0022 §4). Leave it out while the
   *  timeline plays, so that playback does not pulse at every step. */
  pulseKey?: string;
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

/** The GCI isohyet mark (ADR-0022): alive at first, then at rest; it turns while the map is prepared. */
function BarMark({ pulseKey }: { pulseKey?: string }) {
  const { state, pulse, ref } = useBarMark(pulseKey);
  return <GciMark ref={ref} variant="bar" className="brand-mark" state={state} pulse={pulse} />;
}

/** Identity, the analysis scope and source, and the reader's preferences. */
export function TopBar({ theme, locale, onTheme, onLocale, children, compact, pulseKey }: Props) {
  const t = useT();
  const [full, toggleFull] = useFullscreen();
  const canFull = typeof document !== 'undefined' && document.fullscreenEnabled;
  const nextLocale: Locale = locale === 'es' ? 'en' : 'es';
  return (
    <header className="topbar" data-obstruct="top">
      <div className="brand">
        <BarMark pulseKey={pulseKey} />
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
