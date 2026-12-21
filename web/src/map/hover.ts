import { useSyncExternalStore } from 'react';
import type { Side } from './types';

/** What the pointer is over. */
export interface HoverTarget {
  dept: string;
  /** native grid cell: of the drought indicator, or of the outlook in the outlook view */
  cell: number | null;
  side: Side;
}

export interface Point {
  x: number;
  y: number;
}

const same = (a: HoverTarget | null, b: HoverTarget | null) =>
  a === b || (a !== null && b !== null && a.dept === b.dept && a.cell === b.cell && a.side === b.side);

/**
 * The pointer's position and target, kept outside React: moving the pointer re-renders only what shows it, and only
 * when the cell or the department changes. Position changes go straight to the tooltip's element.
 */
export class HoverStore {
  private target: HoverTarget | null = null;
  private point: Point = { x: 0, y: 0 };
  private readonly watchers = new Set<() => void>();
  private readonly movers = new Set<(p: Point) => void>();

  readonly get = (): HoverTarget | null => this.target;

  position(): Point {
    return this.point;
  }

  set(target: HoverTarget | null, point?: Point): void {
    if (point) {
      this.point = point;
      for (const f of this.movers) f(point);
    }
    if (same(this.target, target)) return;
    this.target = target;
    for (const f of this.watchers) f();
  }

  readonly subscribe = (f: () => void): (() => void) => {
    this.watchers.add(f);
    return () => this.watchers.delete(f);
  };

  onMove(f: (p: Point) => void): () => void {
    this.movers.add(f);
    return () => this.movers.delete(f);
  }
}

export function useHover(store: HoverStore): HoverTarget | null {
  return useSyncExternalStore(store.subscribe, store.get, () => null);
}

/** Only the department under the pointer: moving from cell to cell inside it changes nothing. */
export function useHoverDept(store: HoverStore): string | null {
  const dept = () => store.get()?.dept ?? null;
  return useSyncExternalStore(store.subscribe, dept, () => null);
}
