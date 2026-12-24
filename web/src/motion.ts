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

/** Ease-in-out cubic: for moves that start and end at rest. */
export function easeInOutCubic(t: number): number {
  return t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2;
}

/** Time constant of things that trail the pointer, ms: short enough to feel attached to it. */
const FOLLOW_MS = 42;

/** Share of the remaining distance that a trailing element covers in `elapsed` ms, whatever the frame rate. */
export function followStep(elapsed: number): number {
  return 1 - Math.exp(-Math.max(0, elapsed) / FOLLOW_MS);
}

/** Durations in ms, mirrored by the CSS motion tokens. */
export const MOTION = {
  /** crossfade between two observation dates on the map */
  layerFade: 240,
  /** one source leaves the map completely, then the other arrives: they are never on screen together */
  sourceOut: 160,
  sourceIn: 320,
  /** from the smooth view to the native grid and back */
  viewChange: 360,
  /** opacity of the data layer */
  opacity: 140,
  /** veil over the departments out of focus */
  focus: 420,
  /** outline of a newly selected department */
  trace: 760,
  /** light and dark themes */
  theme: 260,
  /** camera flight to a department */
  fly: 900,
  /** zoom buttons and tilting into the 3D view */
  zoom: 280,
  tilt: 1100,
  /** first camera move: from a tilted view over Central America down onto Honduras */
  intro: 2600,
  /** the longest that move waits for the map to have everything it shows, so that it runs without a hitch */
  prepare: 4000,
  /** opening: department lines, then the data, each starting this long after the camera */
  introLines: 350,
  introData: 800,
  /** first appearance of the data */
  reveal: 1000,
  /** the data spreading from the centre of the country to its edges, during the first appearance */
  bloom: 1800,
  /** headline numbers */
  count: 650,
} as const;

/** Longest share of a playback step spent fading: every date stands still for most of its time on screen. */
const FADE_SHARE = 0.3;

/** Crossfade between two dates; shorter when dates follow each other quickly. */
export function dateFadeMs(stepMs: number | null): number {
  return stepMs === null ? MOTION.layerFade : Math.min(MOTION.layerFade, Math.round(stepMs * FADE_SHARE));
}
