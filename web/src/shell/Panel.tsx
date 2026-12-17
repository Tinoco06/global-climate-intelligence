import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../components/Icon';
import { useT } from '../i18n';

export type SheetState = 'peek' | 'half' | 'full';

interface PanelProps {
  title: string;
  open: boolean;
  wide: boolean;
  onToggle: () => void;
  /** scroll back to the top when the view changes */
  viewKey: string;
  children: ReactNode;
  footer: ReactNode;
}

/** Desktop analysis panel: floats over the map on the right, collapses to a tab. */
export function SidePanel({ title, open, wide, onToggle, viewKey, children, footer }: PanelProps) {
  const t = useT();
  const body = useRef<HTMLDivElement | null>(null);
  const hideBtn = useRef<HTMLButtonElement | null>(null);
  const showTab = useRef<HTMLButtonElement | null>(null);
  // set only by the reader's own toggle; opening from elsewhere (the skip link) leaves focus where it was sent
  const follow = useRef(false);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [viewKey]);
  useEffect(() => {
    if (!follow.current) return;
    follow.current = false;
    // closing makes the panel inert and would drop focus to the page: it moves to the tab that replaces the panel
    (open ? hideBtn.current : showTab.current)?.focus();
  }, [open]);
  const toggle = () => {
    follow.current = true;
    onToggle();
  };
  return (
    <>
      <aside
        id="panel"
        className={`panel${open ? '' : ' is-closed'}${wide ? ' is-wide' : ''}`}
        aria-label={t.tabs.panelAria}
        data-obstruct={open ? 'right' : undefined}
        inert={!open}
      >
        <header className="panel-head">
          <h2 className="panel-title">{title}</h2>
          <button ref={hideBtn} type="button" className="icon-btn" onClick={toggle} aria-label={t.panel.hide} title={t.panel.hide} aria-controls="panel" aria-expanded={open}>
            <Icon name="chevronRight" />
          </button>
        </header>
        <div className="panel-body" ref={body} tabIndex={-1} id="panel-body">
          {children}
        </div>
        <footer className="panel-foot">{footer}</footer>
      </aside>
      {!open && (
        <button ref={showTab} type="button" className="panel-tab" onClick={toggle} aria-label={t.panel.show} title={t.panel.show} aria-controls="panel" aria-expanded={false} data-avoid="right">
          <Icon name="panelRight" />
          <span>{title}</span>
        </button>
      )}
    </>
  );
}

interface SheetProps {
  state: SheetState;
  onState: (s: SheetState) => void;
  title: string;
  viewKey: string;
  /** always visible: the headline and the sections */
  peek: ReactNode;
  children: ReactNode;
  footer: ReactNode;
}

const NEXT: Record<SheetState, SheetState> = { peek: 'half', half: 'full', full: 'peek' };

/**
 * Compact screens: the panel becomes a bottom sheet over the map. A handle button cycles peek, half and full;
 * dragging the handle moves between the same states. Nothing is lost: the sheet holds the same content as the panel.
 */
export function BottomSheet({ state, onState, title, viewKey, peek, children, footer }: SheetProps) {
  const t = useT();
  const body = useRef<HTMLDivElement | null>(null);
  const drag = useRef<{ y: number; moved: boolean } | null>(null);
  useEffect(() => {
    body.current?.scrollTo({ top: 0 });
  }, [viewKey]);
  const label = state === 'full' ? t.panel.collapse : t.panel.expand;
  return (
    <aside className={`sheet is-${state}`} aria-label={t.tabs.panelAria} data-obstruct="bottom">
      <button
        type="button"
        className="sheet-handle"
        aria-label={`${label}: ${title}`}
        aria-expanded={state !== 'peek'}
        onClick={() => {
          if (!drag.current?.moved) onState(NEXT[state]);
        }}
        onPointerDown={(e) => {
          drag.current = { y: e.clientY, moved: false };
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          if (!d) return;
          const dy = e.clientY - d.y;
          if (Math.abs(dy) < 28) return;
          d.moved = true;
          d.y = e.clientY;
          if (dy < 0) onState(state === 'peek' ? 'half' : 'full');
          else onState(state === 'full' ? 'half' : 'peek');
        }}
        onPointerUp={(e) => {
          e.currentTarget.releasePointerCapture(e.pointerId);
          setTimeout(() => {
            drag.current = null;
          }, 0);
        }}
        onPointerCancel={() => {
          // a cancelled gesture must not leave a drag behind for the next hover to act on
          drag.current = null;
        }}
      >
        <span className="sheet-grip" aria-hidden="true" />
      </button>
      <div className="sheet-peek">{peek}</div>
      <div className="sheet-body" ref={body} id="panel-body" tabIndex={-1} inert={state === 'peek'}>
        {children}
        <footer className="panel-foot">{footer}</footer>
      </div>
    </aside>
  );
}
