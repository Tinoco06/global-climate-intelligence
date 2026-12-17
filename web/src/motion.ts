/** Motion helpers shared by the interface. Every animation is skipped when the reader asks for reduced motion. */

/** Ease-out cubic: fast start, gentle landing. */
export function easeOutCubic(t: number): number {
  const c = Math.min(1, Math.max(0, t));
  return 1 - (1 - c) ** 3;
}

/** Value of a count-up at time `elapsed` (ms) of `duration`, from `from` to `to`. Lands exactly on `to`. */
export function countUpAt(from: number, to: number, elapsed: number, duration: number): number {
  if (duration <= 0 || elapsed >= duration) return to;
  return from + (to - from) * easeOutCubic(elapsed / duration);
}

/** Durations in ms, mirrored by the CSS motion tokens. */
export const MOTION = {
  /** crossfade between two observation dates on the map */
  layerFade: 240,
  /** camera flight to a department */
  fly: 900,
  /** first camera move, from Central America to Honduras */
  intro: 1600,
  /** headline numbers */
  count: 650,
} as const;
