/**
 * Sideways reveal for a horizontally scrolling list (the phone's section nav). Only the list scrolls, and only
 * sideways: unlike scrollIntoView, no ancestor moves, so a bottom sheet resting at its peek keeps its place.
 */

/** A list measured along its scroll axis, px. */
export interface InlineView {
  scrollLeft: number;
  /** viewport x where the visible run starts: the list's left edge plus its scroll-padding-left */
  from: number;
  /** viewport x where it ends: the list's right edge less its scroll-padding-right (where the edge fade begins) */
  to: number;
}

/** An item's extent in viewport x, px. */
export interface InlineSpan {
  left: number;
  right: number;
}

/**
 * The scrollLeft that brings `items[index]` into view by the shortest move, or null when it already is in view. The
 * list snaps each item's start to its scroll padding, so the answer is always such a resting point (and the snap never
 * pulls the item back): the item itself at the start when it lies to the left, otherwise the first item whose resting
 * point shows the whole of it.
 */
export function inlineRest(view: InlineView, items: readonly InlineSpan[], index: number): number | null {
  const item = items[index];
  if (!item) return null;
  if (item.left >= view.from - 1 && item.right <= view.to + 1) return null;
  const rest = (s: InlineSpan) => view.scrollLeft + s.left - view.from;
  if (item.left < view.from) return rest(item);
  const need = view.scrollLeft + item.right - view.to;
  return items.slice(0, index + 1).map(rest).find((s) => s >= need) ?? rest(item);
}

/** Measures `list` and scrolls it sideways so that its child `index` is in view; nothing happens when it already is. */
export function revealInline(list: HTMLElement, index: number, behavior: ScrollBehavior): void {
  const box = list.getBoundingClientRect();
  if (box.width === 0) return; // not laid out: hidden, or not on screen yet
  const style = getComputedStyle(list);
  const view: InlineView = {
    scrollLeft: list.scrollLeft,
    from: box.left + (parseFloat(style.scrollPaddingLeft) || 0),
    to: box.right - (parseFloat(style.scrollPaddingRight) || 0),
  };
  const left = inlineRest(view, Array.from(list.children, (el) => el.getBoundingClientRect()), index);
  if (left !== null) list.scrollTo({ left, behavior });
}
