import type { LabelBox } from '../domain/labels';

export type Size = readonly [width: number, height: number];

export interface Spot {
  x: number;
  y: number;
}

export interface Rect {
  l: number;
  t: number;
  r: number;
  b: number;
}

/** Does a name of this size, centred at `p`, stand whole inside the map and clear of the chrome over it? */
export function fits(p: Spot, [w, h]: Size, [width, height]: Size, avoid: readonly Rect[]): boolean {
  const [l, r, t, b] = [p.x - w / 2, p.x + w / 2, p.y - h / 2, p.y + h / 2];
  if (l < 0 || t < 0 || r > width || b > height) return false;
  return !avoid.some((a) => r > a.l && l < a.r && b > a.t && t < a.b);
}

function touches(p: Spot, [w, h]: Size, o: LabelBox, pad: number): boolean {
  return Math.abs(o.x - p.x) * 2 < o.w + w + pad * 2 && Math.abs(o.y - p.y) * 2 < o.h + h + pad * 2;
}

/**
 * Where a secondary name can stand: the position it already has when that still works, otherwise the first of its
 * positions that is free. Null when none is.
 */
export function findSpot(spots: readonly Spot[], size: Size, frame: Size, avoid: readonly Rect[], placed: readonly LabelBox[], current: number | null, pad = 6): number | null {
  const free = (i: number) => {
    const p = spots[i];
    return p !== undefined && fits(p, size, frame, avoid) && !placed.some((o) => touches(p, size, o, pad));
  };
  if (current !== null && free(current)) return current;
  const i = spots.findIndex((_, k) => free(k));
  return i < 0 ? null : i;
}
