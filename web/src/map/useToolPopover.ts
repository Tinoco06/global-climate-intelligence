import { useLayoutEffect, type RefObject } from 'react';

/** Space between a tool group and its popover, and the least margin kept to the window's edge, px. */
const GAP = 8;
const EDGE = 8;

const supported = (el: HTMLElement): boolean => typeof el.showPopover === 'function';

/**
 * Shows the popover of a map tool in the top layer, where no other instrument floating over the map (legend, readout,
 * panel) can cover it, and keeps it to the left of its tool group, inside the window. The element keeps its place in
 * the document, so the tab order and the press-outside test (useDismiss) do not change. Without the popover API the
 * stylesheet shows it in place, beside the group.
 */
export function useToolPopover(pop: RefObject<HTMLElement | null>, anchor: RefObject<HTMLElement | null>, open: boolean): void {
  useLayoutEffect(() => {
    const el = pop.current;
    if (!open || !el || !supported(el)) return;
    if (!el.matches(':popover-open')) el.showPopover();
    const place = () => {
      const at = anchor.current?.getBoundingClientRect();
      if (!at) return;
      const { width, height } = el.getBoundingClientRect();
      el.style.left = `${Math.max(EDGE, at.left - GAP - width)}px`;
      el.style.top = `${Math.max(EDGE, Math.min(at.top, window.innerHeight - EDGE - height))}px`;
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
