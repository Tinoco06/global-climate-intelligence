/**
 * Geometry of the GCI mark (ADR-0022 §1): three open isohyets around (32, 32) that form a "G", a crossbar, and a
 * point for today's value, on a 64-unit grid. The tab icon in public/favicon.svg draws the same paths.
 */

export const MARK_VIEWBOX = '0 0 64 64';

const CENTRE = 32;

export type ArcName = 'outer' | 'mid' | 'inner';

/** The isohyets from the outside in; the innermost is the strongest. */
export const MARK_ARCS: ReadonlyArray<{ readonly name: ArcName; readonly r: number }> = [
  { name: 'outer', r: 26 },
  { name: 'mid', r: 19 },
  { name: 'inner', r: 12 },
];

/** The crossbar of the G, from inside the inner arc towards the opening. */
export const MARK_BAR_PATH = 'M34 32H48';

/** Today's value: the point in the opening of the G. */
export const MARK_DOT = { cx: 53, cy: 32, r: 2.6 } as const;

const num = (v: number): string => String(Number(v.toFixed(2)));

/**
 * SVG path of an arc of radius `r` around the centre, open by ±`openDeg` on the right. It runs the long way round,
 * through the left, from the upper end of the opening to the lower end.
 */
export function arcPath(r: number, openDeg = 40): string {
  const a = (openDeg * Math.PI) / 180;
  const x = num(CENTRE + r * Math.cos(a));
  const dy = r * Math.sin(a);
  return `M${x} ${num(CENTRE - dy)}A${r} ${r} 0 1 0 ${x} ${num(CENTRE + dy)}`;
}
