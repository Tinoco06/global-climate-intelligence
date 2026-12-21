import type { ArcName } from './geometry';
import { MARK_TIMING } from './markTiming';

/** One arc's loading turn: a whole turn in `turnMs`, clockwise (1) or anticlockwise (-1). */
export interface ArcTurnSpec {
  readonly turnMs: number;
  readonly dir: 1 | -1;
}

/**
 * The loading turn of each arc (ADR-0022 §2 and §4): the arcs turn at different speeds. brand.css mirrors these
 * values for the loading screen, and a test keeps the two in step.
 */
export const ARC_TURN: Readonly<Record<ArcName, ArcTurnSpec>> = {
  outer: { turnMs: 2200, dir: 1 },
  mid: { turnMs: 1600, dir: -1 },
  inner: { turnMs: 1100, dir: 1 },
};

/** An arc this close to its rest angle, either side, counts as at rest: a jump this small cannot be seen. */
const AT_REST_DEG = 0.5;

/**
 * How far an arc has turned within its current turn, in its own direction, in degrees from 0 up to 360. It reads the
 * arc's computed `rotate` value; a value it cannot read counts as no turn.
 */
export function turnTravelled(rotate: string, dir: 1 | -1): number {
  const match = /(-?\d+(?:\.\d+)?(?:e-?\d+)?)deg$/.exec(rotate.trim());
  if (!match) return 0;
  const deg = dir * Number(match[1]);
  return ((deg % 360) + 360) % 360;
}

/** How a turning arc comes to rest: the time it takes and the start slope of its easing. */
export interface SettlePlan {
  readonly durationMs: number;
  readonly startSlope: number;
}

/**
 * How a turning arc comes to rest when the map is ready. It goes on in its own direction to its rest angle, the end
 * of its current turn, so it never jumps or turns back. It starts at its turning speed and slows evenly to a stop;
 * when that would take longer than MARK_TIMING.settleMs, it takes settleMs and speeds up a little first.
 * It is null when the arc is already at rest.
 */
export function settlePlan(travelledDeg: number, turnMs: number): SettlePlan | null {
  const left = 360 - travelledDeg;
  if (travelledDeg < AT_REST_DEG || left < AT_REST_DEG) return null;
  const speed = 360 / turnMs;
  // slowing evenly from the turning speed to a stop covers `left` in twice the time it takes at that speed
  const evenMs = (2 * left) / speed;
  if (evenMs <= MARK_TIMING.settleMs) return { durationMs: evenMs, startSlope: 2 };
  return { durationMs: MARK_TIMING.settleMs, startSlope: (speed * MARK_TIMING.settleMs) / left };
}

/**
 * The easing of a settle: it starts with the given slope and ends at rest. With x1 = 1/3 and x2 = 2/3 time runs
 * evenly, so a start slope of 2 slows evenly, and any start slope up to 3 never turns back.
 */
export function settleEasing(startSlope: number): string {
  const round = (v: number) => Number(v.toFixed(4));
  return `cubic-bezier(${round(1 / 3)}, ${round(startSlope / 3)}, ${round(2 / 3)}, 1)`;
}
