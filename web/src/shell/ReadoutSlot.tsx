import { useLayoutEffect, useRef, type ReactElement, type ReactNode } from 'react';

interface Props {
  /** changes whenever the panel opens, closes or changes width: the map's tools move with it */
  layoutKey: string;
  children: ReactNode;
}

/**
 * The readout's place over the map, at the top left (data-obstruct="top": the camera keeps the country below it).
 *
 * The map's view switch (3D / 2D, with the note on the relief) stands at the top right, beside the map tools. Where
 * the band between the rail and the panel is too narrow for both, the readout ends before the switch instead of
 * covering it: the switch's left edge is published as --readout-end (readout.css), measured again whenever the window,
 * the panel, the switch or the layout changes. Without a switch to measure the readout keeps its own width.
 */
export function ReadoutSlot({ layoutKey, children }: Props): ReactElement {
  const slot = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const el = slot.current;
    const app = el?.closest<HTMLElement>('.app');
    const mode = app?.querySelector<HTMLElement>('.mapmode');
    if (!el || !app || !mode) return;
    const measure = () => {
      if (mode.isConnected) el.style.setProperty('--readout-end', `${Math.floor(mode.getBoundingClientRect().left)}px`);
      else el.style.removeProperty('--readout-end');
    };
    const ro = new ResizeObserver(measure);
    for (const watched of [app, mode, app.querySelector<HTMLElement>('.panel')]) if (watched) ro.observe(watched);
    return () => {
      ro.disconnect();
      el.style.removeProperty('--readout-end');
    };
  }, [layoutKey]);
  return (
    <div ref={slot} className="readout-slot" data-obstruct="top">
      {children}
    </div>
  );
}
