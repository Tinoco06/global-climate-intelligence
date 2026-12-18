import { useEffect, useRef, type KeyboardEvent } from 'react';
import type { ViewId } from '../state';
import { VIEW_IDS } from '../state';
import { Icon, type IconName } from '../components/Icon';
import { useReducedMotion } from '../hooks/useMediaQuery';
import { useT } from '../i18n';
import { revealInline } from './reveal';

const ICONS: Record<ViewId, IconName> = {
  explore: 'explore',
  risks: 'risks',
  territory: 'territory',
  compare: 'compare',
  outlook: 'outlook',
  intelligence: 'intelligence',
  sources: 'sources',
};

interface Props {
  view: ViewId;
  onView: (v: ViewId) => void;
  orientation: 'vertical' | 'horizontal';
}

/** The observatory's sections. Arrow keys move between them; the current one is marked for assistive technology. */
export function Nav({ view, onView, orientation }: Props) {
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
    revealInline(list, VIEW_IDS.indexOf(view), revealed.current && !reduced ? 'smooth' : 'auto');
    revealed.current = true;
  }, [view, orientation, reduced]);
  const onKey = (e: KeyboardEvent<HTMLUListElement>) => {
    const i = VIEW_IDS.indexOf(view);
    const prev = orientation === 'vertical' ? 'ArrowUp' : 'ArrowLeft';
    const next = orientation === 'vertical' ? 'ArrowDown' : 'ArrowRight';
    let n: number;
    if (e.key === next) n = (i + 1) % VIEW_IDS.length;
    else if (e.key === prev) n = (i - 1 + VIEW_IDS.length) % VIEW_IDS.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = VIEW_IDS.length - 1;
    else return;
    e.preventDefault();
    const v = VIEW_IDS[n];
    if (v) {
      onView(v);
      refs.current[n]?.focus();
    }
  };
  return (
    <nav
      className={`nav nav-${orientation}`}
      aria-label={t.tabs.aria}
      data-obstruct={orientation === 'vertical' ? 'left' : undefined}
    >
      <ul ref={listRef} className="nav-list" onKeyDown={onKey}>
        {VIEW_IDS.map((v, i) => (
          <li key={v} className={v === 'sources' ? 'nav-sep' : undefined}>
            <button
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              className="nav-item"
              aria-current={view === v ? 'page' : undefined}
              tabIndex={view === v ? 0 : -1}
              onClick={() => onView(v)}
            >
              <Icon name={ICONS[v]} />
              <span className="nav-label">{t.tabs[v]}</span>
            </button>
          </li>
        ))}
      </ul>
    </nav>
  );
}
