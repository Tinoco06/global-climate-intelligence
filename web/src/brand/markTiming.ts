/**
 * Timing and state rules of the GCI mark (ADR-0022 §2-4). brand.css mirrors the draw, flight and pulse values;
 * a test keeps the two in step.
 */

export const MARK_TIMING = {
  /** The loading screen draws the mark in this time. */
  drawMs: 1400,
  /** The longest the workspace may wait for the drawing after the loading screen appears. */
  maxHoldMs: 1500,
  /** The mark's flight from the loading screen to the top bar. */
  flightMs: 600,
  /** How long the mark stays alive in the bar before it rests (WCAG 2.2.2: at most 5 s of automatic motion). */
  aliveMs: 5000,
  /** One pulse after a change of source or date. */
  pulseMs: 1200,
  /** The longest the arcs take to come to rest in the top bar once the map is ready. */
  settleMs: 1200,
} as const;

export type MarkState = 'alive' | 'rest' | 'busy' | 'pulse';

/** Alternates on every change, so that the stylesheet restarts the pulse animation. */
export type PulseToken = 'a' | 'b' | null;

/**
 * How long the loading screen still waits, once the package is ready, so that the drawing can end. It is zero when
 * the time the loading screen appeared is unknown, and never more than the drawing or the cap.
 */
export function holdBeforeReady(shownAtMs: number | null, readyAtMs: number): number {
  if (shownAtMs === null) return 0;
  const cap = Math.min(MARK_TIMING.drawMs, MARK_TIMING.maxHoldMs);
  const left = MARK_TIMING.drawMs - (readyAtMs - shownAtMs);
  return Math.min(cap, Math.max(0, left));
}

/** The bar mark's state: preparing the map beats a pulse, a pulse beats the first seconds of life, then it rests. */
export function barMarkState(o: { elapsedMs: number; busy: boolean; pulsing: boolean }): MarkState {
  if (o.busy) return 'busy';
  if (o.pulsing) return 'pulse';
  return o.elapsedMs < MARK_TIMING.aliveMs ? 'alive' : 'rest';
}

/** Whether the map is being prepared, from the map stage's `data-map` attribute. No stage means not busy. */
export function isMapBusy(dataMap: string | null | undefined): boolean {
  return dataMap === 'loading';
}

/**
 * The next pulse token. It alternates only when the key changes from one defined value to another, so the first
 * value never pulses and every later change restarts the pulse.
 */
export function nextPulseToken(prevKey: string | undefined, key: string | undefined, token: PulseToken): PulseToken {
  if (prevKey === undefined || key === undefined || prevKey === key) return token;
  return token === 'a' ? 'b' : 'a';
}
