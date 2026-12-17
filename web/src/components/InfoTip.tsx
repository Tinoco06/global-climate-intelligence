import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { glossary, fillGlossary, type GlossaryId } from '../i18n/glossary';
import { es } from '../i18n/es';

interface Props {
  id: GlossaryId;
  /** Values for {placeholders} in the glossary text, e.g. { fecha: '21 oct 2026' }. */
  vars?: Record<string, string>;
}

const MAX_W = 360;
const GAP = 6;
const EDGE = 8;

interface Pos {
  left: number;
  top: number;
  width: number;
}

/**
 * A small "?" button that opens a non-modal popover with the glossary entry: plain title, then what it means,
 * what it tells us, its limits, and the technical term. Opens on click or tap, closes with Escape, a click
 * outside or its close button; focus moves into the popover and returns to the button. The popover is rendered
 * in a portal with fixed, viewport-clamped coordinates so it never overflows horizontally or gets clipped.
 */
export function InfoTip({ id, vars }: Props) {
  const entry = glossary[id];
  const uid = useId();
  const popId = `infotip-${uid.replace(/:/g, '')}`;
  const [open, setOpen] = useState(false);
  const [pos, setPos] = useState<Pos | null>(null);
  const btn = useRef<HTMLButtonElement | null>(null);
  const pop = useRef<HTMLDivElement | null>(null);
  const closeBtn = useRef<HTMLButtonElement | null>(null);

  const close = useCallback((returnFocus: boolean) => {
    setOpen(false);
    setPos(null);
    if (returnFocus) btn.current?.focus();
  }, []);

  const place = useCallback(() => {
    const b = btn.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    const vw = document.documentElement.clientWidth;
    const vh = window.innerHeight;
    const width = Math.min(MAX_W, vw - EDGE * 2);
    const left = Math.max(EDGE, Math.min(r.left + r.width / 2 - width / 2, vw - width - EDGE));
    const h = pop.current?.offsetHeight ?? 0;
    const below = r.bottom + GAP;
    const fitsBelow = below + h <= vh - EDGE;
    const above = r.top - GAP - h;
    const top = fitsBelow || above < EDGE ? Math.max(EDGE, Math.min(below, vh - EDGE - h)) : above;
    setPos({ left, top, width });
  }, []);

  // Position before paint, and again once the popover has a measurable height.
  useLayoutEffect(() => {
    if (open) place();
  }, [open, place]);

  useEffect(() => {
    if (!open) return;
    pop.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        close(true);
      }
    };
    const onDown = (e: Event) => {
      const t = e.target as Node | null;
      if (t && (pop.current?.contains(t) || btn.current?.contains(t))) return;
      close(false);
    };
    const onMove = () => place();
    document.addEventListener('keydown', onKey, true);
    document.addEventListener('pointerdown', onDown, true);
    window.addEventListener('resize', onMove);
    window.addEventListener('scroll', onMove, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onDown, true);
      window.removeEventListener('resize', onMove);
      window.removeEventListener('scroll', onMove, true);
    };
  }, [open, close, place]);

  // The popover is the last thing in tab order from the button's point of view: leaving it closes it.
  const onPopKey = (e: React.KeyboardEvent) => {
    if (e.key !== 'Tab') return;
    const active = document.activeElement;
    if ((e.shiftKey && active === pop.current) || (!e.shiftKey && active === closeBtn.current)) {
      e.preventDefault();
      close(true);
    }
  };

  const title = fillGlossary(entry.plain, vars);
  return (
    <>
      <button
        ref={btn}
        type="button"
        className={open ? 'infotip-btn on' : 'infotip-btn'}
        aria-expanded={open}
        aria-controls={popId}
        aria-haspopup="dialog"
        aria-label={es.infotip.open(title)}
        title={es.infotip.open(title)}
        onClick={() => (open ? close(false) : setOpen(true))}
      >
        <span aria-hidden="true">?</span>
      </button>
      {open &&
        createPortal(
          <div
            ref={pop}
            id={popId}
            role="dialog"
            aria-modal="false"
            aria-labelledby={`${popId}-t`}
            tabIndex={-1}
            className="infotip-pop"
            style={pos ? { left: pos.left, top: pos.top, width: pos.width } : { left: EDGE, top: 0, opacity: 0 }}
            onKeyDown={onPopKey}
          >
            <div className="infotip-head">
              <p id={`${popId}-t`} className="infotip-title">
                {title}
              </p>
              <button
                ref={closeBtn}
                type="button"
                className="btn-close"
                aria-label={es.infotip.closeAria}
                title={es.infotip.close}
                onClick={() => close(true)}
              >
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" />
                </svg>
              </button>
            </div>
            <div className="infotip-part">
              <p className="infotip-h">{es.infotip.means}</p>
              <p>{entry.means}</p>
            </div>
            <div className="infotip-part">
              <p className="infotip-h">{es.infotip.tells}</p>
              <p>{entry.tells}</p>
            </div>
            <div className="infotip-part">
              <p className="infotip-h">{es.infotip.limits}</p>
              <p>{entry.limits}</p>
            </div>
            <p className="infotip-term">
              {es.infotip.term}: {entry.term}
            </p>
            {'source' in entry && entry.source && (
              <p className="infotip-term">
                {es.infotip.source}: {entry.source}
              </p>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
