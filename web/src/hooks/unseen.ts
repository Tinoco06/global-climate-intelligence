/**
 * What nobody sees need not move. A chart scrolled out of the panel's view would still lay out and paint the panel on
 * every frame of its animation, on the thread that also draws the map. While it is out of view (scrolled away, or in a
 * closed panel) it carries this mark, and it takes its new values at once (styles/charts.css, hooks/useCountUp.ts).
 */
const MARK = 'data-unseen';

/** One observer for the whole page, made with the first element. */
let observer: IntersectionObserver | null = null;

function watch(): IntersectionObserver {
  observer ??= new IntersectionObserver((entries) => {
    for (const e of entries) e.target.toggleAttribute(MARK, !e.isIntersecting);
  });
  return observer;
}

/** Keeps the mark of an element up to date for as long as it is on the page; made to be its `ref`. */
export function markUnseen(el: Element | null): (() => void) | undefined {
  if (!el) return undefined;
  const o = watch();
  o.observe(el);
  return () => o.unobserve(el);
}

/** Whether a marked element is out of view. Until the browser has first looked, it counts as seen. */
export const isUnseen = (el: Element | null): boolean => el?.hasAttribute(MARK) ?? false;
