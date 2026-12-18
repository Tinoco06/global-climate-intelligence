import { useEffect } from 'react';

/** A point in viewport CSS pixels. */
export interface Point {
  readonly x: number;
  readonly y: number;
}

/** A box in viewport CSS pixels, as getBoundingClientRect gives it. */
export interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** How strongly a control leans towards the pointer. */
export interface MagnetOptions {
  /** share of the pointer's distance from the control's centre, 0–1 */
  readonly pull: number;
  /** the furthest the control moves, CSS px */
  readonly max: number;
}

/** A fifth of the way, never more than 3 px: enough to feel, too little to put a click somewhere else. */
export const MAGNET: MagnetOptions = Object.freeze({ pull: 0.2, max: 3 });

/**
 * Orbs lean; small orbs (close buttons inside cards), disabled ones and those marked data-magnetic="off" stay still.
 * Any other element opts in with data-magnetic="on".
 */
export const MAGNETIC_SELECTOR =
  '.icon-btn:not(.icon-btn-sm):not(:disabled):not([data-magnetic="off"]), [data-magnetic="on"]';

/** Parts of a magnetic group that never lean it: the popovers the map tools open. */
const STILL = '.mappop';

const ZERO: Point = Object.freeze({ x: 0, y: 0 });

/**
 * Cut to 0.01 px towards zero: the length never passes the cap and the two sides stay mirror images. Adding 0 turns a
 * negative zero into zero, so the style never reads "-0px".
 */
const hundredth = (v: number): number => Math.trunc(v * 100) / 100 + 0;

/**
 * How far a control moves towards the pointer: `pull` of the pointer's offset from the control's centre, capped at
 * `max` along the same direction. Pure.
 */
export function magneticOffset(pointer: Point, box: Box, opts: MagnetOptions = MAGNET): Point {
  const dx = pointer.x - (box.left + box.width / 2);
  const dy = pointer.y - (box.top + box.height / 2);
  const dist = Math.hypot(dx, dy);
  if (!(dist > 0) || !(opts.pull > 0) || !(opts.max > 0)) return ZERO;
  const k = Math.min(dist * opts.pull, opts.max) / dist;
  return { x: hundredth(dx * k), y: hundredth(dy * k) };
}

/** The box a control has without the offset already applied to it, so it never chases its own shift. Pure. */
export function unshiftedBox(rect: Box, applied: Point): Box {
  return { left: rect.left - applied.x, top: rect.top - applied.y, width: rect.width, height: rect.height };
}

/** Which control leans, by how much, where the mouse is, and the frame that will move it. */
interface Lean {
  readonly el: HTMLElement | null;
  readonly applied: Point;
  readonly pointer: Point | null;
  readonly frame: number;
}

const REST: Lean = Object.freeze({ el: null, applied: ZERO, pointer: null, frame: 0 });

interface Field {
  move: (e: PointerEvent) => void;
  release: () => void;
}

/** Handlers for one document: lean the magnetic control under a mouse, and let it go when the mouse leaves it. */
function magnetField(selector: string, opts: MagnetOptions): Field {
  let lean: Lean = REST;
  const apply = (): void => {
    const { el, pointer, applied } = lean;
    lean = { ...lean, frame: 0 };
    if (!el || !pointer || !el.isConnected) return;
    const offset = magneticOffset(pointer, unshiftedBox(el.getBoundingClientRect(), applied), opts);
    el.style.setProperty('--mag-x', `${offset.x}px`);
    el.style.setProperty('--mag-y', `${offset.y}px`);
    lean = { ...lean, applied: offset };
  };
  const release = (): void => {
    if (lean.frame) cancelAnimationFrame(lean.frame);
    lean.el?.style.removeProperty('--mag-x');
    lean.el?.style.removeProperty('--mag-y');
    lean = REST;
  };
  const move = (e: PointerEvent): void => {
    if (e.pointerType !== 'mouse') return;
    // over an open popover the control it belongs to stays still: the panel must not slide under the pointer
    const over = e.target instanceof Element && !e.target.closest(STILL) ? e.target : null;
    const target = over ? over.closest<HTMLElement>(selector) : null;
    if (target !== lean.el) {
      release();
      lean = { ...REST, el: target };
    }
    if (!lean.el) return;
    lean = { ...lean, pointer: { x: e.clientX, y: e.clientY } };
    if (!lean.frame) lean = { ...lean, frame: requestAnimationFrame(apply) };
  };
  return { move, release };
}

const NOTHING = (): void => undefined;

/**
 * Lean every magnetic control (MAGNETIC_SELECTOR) a few pixels towards a mouse that is over it, through one
 * delegated listener on the document. Touch and pen never move a control, and a device whose main pointer is coarse
 * gets no listener at all. The offset is written as --mag-x and --mag-y on the control; controls.css turns it into
 * `translate` and springs it back when the mouse leaves. Answers the function that takes it all away again.
 */
export function attachMagneticField(selector: string = MAGNETIC_SELECTOR, opts: MagnetOptions = MAGNET): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return NOTHING;
  if (!window.matchMedia('(hover: hover) and (pointer: fine)').matches) return NOTHING;
  const field = magnetField(selector, opts);
  const leave = (e: PointerEvent): void => {
    if (!e.relatedTarget) field.release();
  };
  document.addEventListener('pointermove', field.move, { passive: true });
  document.addEventListener('pointerout', leave);
  window.addEventListener('blur', field.release);
  return () => {
    document.removeEventListener('pointermove', field.move);
    document.removeEventListener('pointerout', leave);
    window.removeEventListener('blur', field.release);
    field.release();
  };
}

/**
 * attachMagneticField for the life of a component. Call it once, near the root (Workspace), with stable arguments:
 * one listener serves the whole document.
 */
export function useMagneticField(selector: string = MAGNETIC_SELECTOR, opts: MagnetOptions = MAGNET): void {
  useEffect(() => attachMagneticField(selector, opts), [selector, opts]);
}
