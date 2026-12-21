import { useEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent, type RefObject } from 'react';
import type { LoadedPackage } from '../types';
import { clampDivider, dividerBounds, dividerKey, FULL_BOUNDS, type DividerBounds } from '../domain/swipe';
import { productPlain, productTermTagged } from '../domain/products';
import { useI18n } from '../i18n';
import { COMPARE_SIDES } from './types';
import type { RectLike } from './geometry';

interface Props {
  pkg: LoadedPackage;
  divider: number;
  onDivider: (x: number) => void;
  /** the part of the map no panel covers, in map pixels (MapEngine.clearArea) */
  room: () => RectLike;
  /** element holding the floating chrome, marked with data-obstruct="top|bottom|left|right" */
  chromeRoot: RefObject<HTMLElement | null>;
}

/** Extra room between the handle's centre and the clear area's edge (the clear area already keeps 20 px). */
const HANDLE_ROOM = 8;

interface Placement {
  bounds: DividerBounds;
  /** vertical middle of the clear part of the map, in pixels from its top; null until measured */
  mid: number | null;
}

const samePlacement = (a: Placement, b: Placement) =>
  a.mid === b.mid && a.bounds.min === b.bounds.min && a.bounds.max === b.bounds.max;

/**
 * The divider of the side-by-side comparison. The map draws the satellite-and-station estimate (CHIRPS) on its left
 * and the climate reconstruction (ERA5) on its right, with the same camera and date. The two sources are only ever
 * placed side by side, never blended.
 */
export function CompareSwipe({ pkg, divider, onDivider, room, chromeRoot }: Props) {
  const { t, locale } = useI18n();
  const stage = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);
  const roomRef = useRef(room);
  roomRef.current = room;

  // The handle sits in the part of the map the chrome leaves clear: half-way down it, and never under the
  // navigation, the panel or the bottom sheet, where it could not be grabbed again.
  const [place, setPlace] = useState<Placement>({ bounds: FULL_BOUNDS, mid: null });
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const roots = [chromeRoot.current, el.parentElement].filter((r): r is HTMLElement => r !== null);
    let frame = 0;
    const observed = new Set<Element>();
    const ro = new ResizeObserver(() => schedule());
    const measure = () => {
      frame = 0;
      const w = el.clientWidth;
      const h = el.clientHeight;
      if (w === 0 || h === 0) return;
      for (const root of roots) {
        for (const c of root.querySelectorAll('[data-obstruct]')) {
          if (!observed.has(c)) {
            observed.add(c);
            ro.observe(c);
          }
        }
      }
      const a = roomRef.current();
      const next: Placement = {
        bounds: dividerBounds(w, a.left + HANDLE_ROOM, a.right - HANDLE_ROOM),
        mid: Math.round((a.top + a.bottom) / 2),
      };
      setPlace((prev) => (samePlacement(prev, next) ? prev : next));
    };
    function schedule() {
      if (!frame) frame = requestAnimationFrame(measure);
    }
    ro.observe(el);
    // chrome that opens, closes or slides (panel, bottom sheet) changes what is clear
    const mo = new MutationObserver(schedule);
    for (const root of roots) {
      mo.observe(root, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-obstruct'] });
      root.addEventListener('transitionend', schedule);
    }
    window.addEventListener('resize', schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      mo.disconnect();
      for (const root of roots) root.removeEventListener('transitionend', schedule);
      window.removeEventListener('resize', schedule);
    };
  }, [chromeRoot]);

  // a layout change (panel opened, sheet raised) can leave the divider under the chrome: bring it back
  useEffect(() => {
    const next = clampDivider(divider, place.bounds);
    if (next !== divider) onDivider(next);
  }, [divider, place.bounds, onDivider]);

  const fromPointer = (e: PointerEvent<HTMLElement>) => {
    const r = stage.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    onDivider(clampDivider((e.clientX - r.left) / r.width, place.bounds));
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = dividerKey(divider, e.key, place.bounds);
    if (next === null) return;
    e.preventDefault();
    onDivider(next);
  };

  const pct = `${(divider * 100).toFixed(2)}%`;
  const name = (id: 'spc03' | 'spa03') => `${productPlain(id, locale)} (${productTermTagged(pkg.catalog, id)})`;
  const left = name(COMPARE_SIDES.left);
  const right = name(COMPARE_SIDES.right);
  return (
    <div className="swipe" ref={stage} style={place.mid === null ? undefined : ({ '--swipe-y': `${place.mid}px` } as CSSProperties)}>
      <div className="swipe-line" style={{ left: pct }} aria-hidden="true" />
      <div className="swipe-tags" style={{ left: pct }} aria-hidden="true">
        <span className="swipe-tag swipe-tag-left" data-avoid="">{left}</span>
        <span className="swipe-tag swipe-tag-right" data-avoid="">{right}</span>
      </div>
      <button
        type="button"
        className="swipe-handle"
        style={{ left: pct }}
        role="slider"
        aria-label={t.map.divider}
        aria-valuemin={Math.round(place.bounds.min * 100)}
        aria-valuemax={Math.round(place.bounds.max * 100)}
        aria-valuenow={Math.round(divider * 100)}
        aria-valuetext={t.map.dividerText(left, right, `${Math.round(divider * 100)} %`)}
        onKeyDown={onKey}
        onPointerDown={(e) => {
          dragging.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
        }}
        onPointerMove={(e) => {
          if (dragging.current) fromPointer(e);
        }}
        onPointerUp={(e) => {
          dragging.current = false;
          e.currentTarget.releasePointerCapture(e.pointerId);
        }}
        onPointerCancel={() => {
          dragging.current = false;
        }}
      >
        <svg viewBox="0 0 24 24" className="icon" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">
          <path d="m9 7-5 5 5 5M15 7l5 5-5 5" />
        </svg>
      </button>
    </div>
  );
}
