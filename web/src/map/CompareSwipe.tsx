import { useRef, type KeyboardEvent, type PointerEvent } from 'react';
import type { LoadedPackage } from '../types';
import { clampDivider, dividerKey } from '../domain/swipe';
import { productPlain, productTermTagged } from '../domain/products';
import { useI18n } from '../i18n';
import { COMPARE_SIDES } from './types';

interface Props {
  pkg: LoadedPackage;
  divider: number;
  onDivider: (x: number) => void;
}

/**
 * The divider of the side-by-side comparison. The map draws the satellite-and-station estimate (CHIRPS) on its left
 * and the climate reconstruction (ERA5) on its right, with the same camera and date. The two sources are only ever
 * placed side by side, never blended.
 */
export function CompareSwipe({ pkg, divider, onDivider }: Props) {
  const { t, locale } = useI18n();
  const stage = useRef<HTMLDivElement | null>(null);
  const dragging = useRef(false);

  const fromPointer = (e: PointerEvent<HTMLElement>) => {
    const r = stage.current?.getBoundingClientRect();
    if (!r || r.width === 0) return;
    onDivider(clampDivider((e.clientX - r.left) / r.width));
  };
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const next = dividerKey(divider, e.key);
    if (next === null) return;
    e.preventDefault();
    onDivider(next);
  };

  const pct = `${(divider * 100).toFixed(2)}%`;
  const name = (id: 'spc03' | 'spa03') => `${productPlain(id, locale)} (${productTermTagged(pkg.catalog, id)})`;
  const left = name(COMPARE_SIDES.left);
  const right = name(COMPARE_SIDES.right);
  return (
    <div className="swipe" ref={stage}>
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
        aria-valuemin={4}
        aria-valuemax={96}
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
