import { useEffect, useRef, type RefObject } from 'react';
import { followStep } from '../motion';
import { useReducedMotion } from '../hooks/useMediaQuery';
import type { HoverStore, Point } from './hover';
import type { RectLike } from './geometry';

/** Distance between the pointer and the tooltip, px. */
const GAP = 18;

/** Where a box beside the pointer may stand: inside `clear`, and preferably off the chrome listed in `avoid`. */
export interface TipRoom {
  clear: RectLike;
  avoid: readonly RectLike[];
}

/** Area of a box at (x, y) that `r` covers, px². */
const coveredBy = (x: number, y: number, w: number, h: number, r: RectLike) =>
  Math.max(0, Math.min(x + w, r.right) - Math.max(x, r.left)) * Math.max(0, Math.min(y + h, r.bottom) - Math.max(y, r.top));

/**
 * Top-left corner of a box beside the pointer: to its lower right, or on another side where there is no room or where
 * it would cover the legend or the tools. When every side that fits covers some chrome, the one that covers least.
 */
export function besidePointer(p: Point, width: number, height: number, { clear, avoid }: TipRoom): Point {
  const fits = (s: Point) => s.x >= clear.left && s.y >= clear.top && s.x + width <= clear.right && s.y + height <= clear.bottom;
  const sides = [
    { x: p.x + GAP, y: p.y + GAP },
    { x: p.x - GAP - width, y: p.y + GAP },
    { x: p.x + GAP, y: p.y - GAP - height },
    { x: p.x - GAP - width, y: p.y - GAP - height },
  ];
  let best: Point | null = null;
  let least = Infinity;
  for (const s of sides.filter(fits)) {
    const covered = avoid.reduce((sum, r) => sum + coveredBy(s.x, s.y, width, height, r), 0);
    if (covered === 0) return s;
    if (covered < least) [best, least] = [s, covered];
  }
  if (best) return best;
  const right = p.x + GAP + width <= clear.right;
  const below = p.y + GAP + height <= clear.bottom;
  return {
    x: right ? p.x + GAP : Math.max(clear.left, p.x - GAP - width),
    y: below ? p.y + GAP : Math.max(clear.top, p.y - GAP - height),
  };
}

/**
 * Keeps an element beside the pointer while `open`, trailing it softly; with reduced motion it follows exactly.
 * Positions are written straight to the element: the pointer moves far more often than its content changes. Its size
 * is read when it changes, never while following, so that no frame waits for a layout.
 */
export function useFollow(el: RefObject<HTMLElement | null>, hover: HoverStore, open: boolean, room: () => TipRoom): void {
  const reduced = useReducedMotion();
  const area = useRef(room);
  area.current = room;
  useEffect(() => {
    const box = el.current;
    if (!open || !box) return;
    const clear = area.current();
    let size = { width: box.offsetWidth, height: box.offsetHeight };
    let at: Point | null = null;
    let last = performance.now();
    let frame = 0;
    const step = () => {
      frame = 0;
      const now = performance.now();
      const goal = besidePointer(hover.position(), size.width, size.height, clear);
      const k = at === null || reduced ? 1 : followStep(now - last);
      last = now;
      at = at === null ? goal : { x: at.x + (goal.x - at.x) * k, y: at.y + (goal.y - at.y) * k };
      const there = Math.hypot(goal.x - at.x, goal.y - at.y) < 0.4;
      if (there) at = goal;
      box.style.transform = `translate3d(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px, 0)`;
      if (!there) schedule();
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(step);
    };
    const stop = hover.onMove(() => {
      if (!frame) last = performance.now();
      schedule();
    });
    // called after layout, when reading the size costs nothing
    const resize = new ResizeObserver(() => {
      size = { width: box.offsetWidth, height: box.offsetHeight };
      schedule();
    });
    resize.observe(box);
    step();
    return () => {
      stop();
      resize.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [el, hover, open, reduced]);
}
