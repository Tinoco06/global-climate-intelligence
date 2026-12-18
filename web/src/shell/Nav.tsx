import { useEffect, useId, useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { ViewId } from '../state';
import { Icon, type IconName } from '../components/Icon';
import { useReducedMotion } from '../hooks/useMediaQuery';
import { useT } from '../i18n';
import { revealInline } from './reveal';
import { MONITOR_TABS, NAV_SECTIONS, rovingIndex, type MonitorView, type SectionId } from './sections';

const ICONS: Record<SectionId, IconName> = {
  explore: 'explore',
  monitor: 'risks',
  outlook: 'outlook',
  intelligence: 'intelligence',
  sources: 'sources',
};

interface Props {
  section: SectionId;
  onSection: (s: SectionId) => void;
  orientation: 'vertical' | 'horizontal';
}

/**
 * The observatory's sections: a rail of round buttons on wide screens, a scrolling row in the phone's sheet. Each
 * button carries its name as a caption. Arrow keys move between them; the current one is marked for assistive
 * technology. Sources and method sits apart, after the four sections.
 */
export function Nav({ section, onSection, orientation }: Props) {
  const t = useT();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const listRef = useRef<HTMLUListElement>(null);
  const reduced = useReducedMotion();
  const revealed = useRef(false);
  // on a phone the sections scroll sideways: on first render and whenever the section changes, the current one is
  // brought into view, sideways only; at once on first render and with reduced motion, otherwise with a short glide
  useEffect(() => {
    const list = listRef.current;
    if (orientation !== 'horizontal' || !list) return;
    revealInline(list, NAV_SECTIONS.indexOf(section), revealed.current && !reduced ? 'smooth' : 'auto');
    revealed.current = true;
  }, [section, orientation, reduced]);
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const n = rovingIndex(NAV_SECTIONS.indexOf(section), NAV_SECTIONS.length, e.key, orientation);
    const s = n === null ? undefined : NAV_SECTIONS[n];
    if (n === null || !s) return;
    e.preventDefault();
    onSection(s);
    refs.current[n]?.focus();
  };
  return (
    <nav className={`nav nav-${orientation}`} aria-label={t.tabs.aria} data-obstruct={orientation === 'vertical' ? 'left' : undefined}>
      <ul ref={listRef} className="nav-list" onKeyDown={onKey}>
        {NAV_SECTIONS.map((s, i) => (
          <li key={s} className={s === 'sources' ? 'nav-sep' : undefined}>
            <button
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              className="nav-item"
              aria-current={section === s ? 'page' : undefined}
              tabIndex={section === s ? 0 : -1}
              onClick={() => onSection(s)}
            >
              <span className="nav-disc" aria-hidden="true">
                <Icon name={ICONS[s]} />
              </span>
              <span className="nav-label">{t.tabs[s]}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}

interface TabsProps {
  view: MonitorView;
  onView: (v: ViewId) => void;
  /** the view of the selected tab */
  children: ReactNode;
}

/**
 * Monitoring's views as tabs at the head of the panel: climate risks, the Dry Corridor and the source comparison.
 * Arrow keys move and select (automatic activation); the panel below is labelled by the selected tab.
 */
export function MonitorTabs({ view, onView, children }: TabsProps) {
  const t = useT();
  const uid = useId().replace(/:/g, '');
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = rovingIndex(MONITOR_TABS.indexOf(view), MONITOR_TABS.length, e.key, 'horizontal');
    const v = n === null ? undefined : MONITOR_TABS[n];
    if (n === null || !v) return;
    e.preventDefault();
    onView(v);
    refs.current[n]?.focus();
  };
  return (
    <>
      <div className="mtabs" role="tablist" aria-label={t.tabs.monitorAria} onKeyDown={onKey}>
        {MONITOR_TABS.map((v, i) => (
          <button
            key={v}
            ref={(el) => {
              refs.current[i] = el;
            }}
            id={`${uid}-tab-${v}`}
            type="button"
            role="tab"
            className="mtab"
            aria-selected={v === view}
            aria-controls={`${uid}-panel`}
            tabIndex={v === view ? 0 : -1}
            onClick={() => onView(v)}
          >
            {t.tabs[v]}
          </button>
        ))}
      </div>
      <div className="mtabs-panel" role="tabpanel" id={`${uid}-panel`} aria-labelledby={`${uid}-tab-${view}`}>
        {children}
      </div>
    </>
  );
}
