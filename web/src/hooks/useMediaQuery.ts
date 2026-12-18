import { useSyncExternalStore } from 'react';

interface QueryWatch {
  subscribe: (onChange: () => void) => () => void;
  matches: () => boolean;
}

/**
 * One list per query for the whole page: a render then reads a stored answer, where asking the browser again would
 * build a new list each time, and the subscription stays put between renders.
 */
const watches = new Map<string, QueryWatch>();

function watchQuery(query: string): QueryWatch {
  const known = watches.get(query);
  if (known) return known;
  const list = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query) : null;
  const made: QueryWatch = {
    subscribe: (onChange) => {
      list?.addEventListener('change', onChange);
      return () => list?.removeEventListener('change', onChange);
    },
    matches: () => list?.matches ?? false,
  };
  watches.set(query, made);
  return made;
}

/** Live result of a CSS media query (false where matchMedia is unavailable). */
export function useMediaQuery(query: string): boolean {
  const { subscribe, matches } = watchQuery(query);
  return useSyncExternalStore(subscribe, matches, () => false);
}

/**
 * Whether to skip every animation: never. The animations are always on, whatever the system asks (owner decision,
 * ADR-0021). The reduced paths stay in the components, unused, so that a choice can come back without rework.
 */
export function useReducedMotion(): boolean {
  return false;
}

/** Below this width the analysis panel becomes a bottom sheet. */
export const COMPACT_QUERY = '(max-width: 1023px)';
