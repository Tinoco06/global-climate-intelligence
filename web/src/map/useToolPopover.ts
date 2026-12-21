import { useLayoutEffect, type RefObject } from 'react';

/** Space between a tool group and its popover, and the least margin kept to the window's edge, px. */
const GAP = 8;
const EDGE = 8;

/** A position in the window, CSS px. */
export interface Spot {
  readonly left: number;
  readonly top: number;
}

/** A size, CSS px. */
export interface Size {
  readonly width: number;
  readonly height: number;
}

const supported = (el: HTMLElement): boolean => typeof el.showPopover === 'function';

/**
 * Where a popover goes: left of its orb, GAP away and level with it, lifted when it would run past the bottom of the
 * window and never across its left or top edge. Pure.
 */
export function placeBeside(orb: Spot, size: Size, windowHeight: number): Spot {
  return {
    left: Math.max(EDGE, orb.left - GAP - size.width),
    top: Math.max(EDGE, Math.min(orb.top, windowHeight - EDGE - size.height)),
  };
}

/**
 * Where an element is laid out, without its own transform: a press shrinks an orb and the mouse makes it lean, but the
 * popover belongs to the orb's place, not to its momentary shape.
 */
function layoutSpot(el: HTMLElement): Spot {
  const parent = el.offsetParent;
  if (!(parent instanceof HTMLElement)) return el.getBoundingClientRect();
  const box = parent.getBoundingClientRect();
  return { left: box.left + parent.clientLeft + el.offsetLeft, top: box.top + parent.clientTop + el.offsetTop };
}

/**
 * Shows the popover of a map tool in the top layer, where no other instrument floating over the map (legend, readout,
 * panel) can cover it, and keeps it to the left of its tool group, inside the window. The element keeps its place in
 * the document, so the tab order and the press-outside test (useDismiss) do not change. Without the popover API the
 * stylesheet shows it in place, beside the group.
 *
 * Sizes are layout sizes (offsetWidth), never the box on screen: the popover unfolds from a smaller scale, and placing
 * it by its first frame would leave it overlapping its orb once it has grown.
 */
export function useToolPopover(pop: RefObject<HTMLElement | null>, anchor: RefObject<HTMLElement | null>, open: boolean): void {
  useLayoutEffect(() => {
    const el = pop.current;
    if (!open || !el || !supported(el)) return;
    if (!el.matches(':popover-open')) el.showPopover();
    const place = () => {
      const orb = anchor.current;
      if (!orb) return;
      const at = placeBeside(layoutSpot(orb), { width: el.offsetWidth, height: el.offsetHeight }, window.innerHeight);
      el.style.left = `${at.left}px`;
      el.style.top = `${at.top}px`;
    };
    place();
    // the list of the search grows and shrinks as the user types: the popover stays inside the window
    const resize = new ResizeObserver(place);
    resize.observe(el);
    window.addEventListener('resize', place);
    return () => {
      resize.disconnect();
      window.removeEventListener('resize', place);
      if (el.isConnected && el.matches(':popover-open')) el.hidePopover();
    };
  }, [pop, anchor, open]);
}
