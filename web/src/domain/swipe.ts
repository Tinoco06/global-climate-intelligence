/** Position of the comparison divider, as a fraction of the map width. */
export const DIVIDER_MIN = 0.04;
export const DIVIDER_MAX = 0.96;

/** The range the divider may take, as fractions of the map width. */
export interface DividerBounds {
  min: number;
  max: number;
}

export const FULL_BOUNDS: DividerBounds = { min: DIVIDER_MIN, max: DIVIDER_MAX };

export function clampDivider(x: number, bounds: DividerBounds = FULL_BOUNDS): number {
  if (Number.isNaN(x)) return (bounds.min + bounds.max) / 2;
  return Math.min(bounds.max, Math.max(bounds.min, x));
}

/**
 * The range that keeps the handle on the part of the map the chrome leaves clear (the navigation on the left, the
 * panel on the right), so it can always be grabbed again. `clearLeft` and `clearRight` are pixels from the map's
 * left edge. Falls back to the full range when the clear span is unknown or degenerate.
 */
export function dividerBounds(width: number, clearLeft: number, clearRight: number): DividerBounds {
  if (!(width > 0) || !(clearRight > clearLeft)) return FULL_BOUNDS;
  const min = Math.max(DIVIDER_MIN, clearLeft / width);
  const max = Math.min(DIVIDER_MAX, clearRight / width);
  return max > min ? { min, max } : FULL_BOUNDS;
}

/** Keyboard control of the divider (slider pattern); null for keys it does not handle. */
export function dividerKey(x: number, key: string, bounds: DividerBounds = FULL_BOUNDS): number | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clampDivider(x - 0.02, bounds);
    case 'ArrowRight':
    case 'ArrowUp':
      return clampDivider(x + 0.02, bounds);
    case 'PageDown':
      return clampDivider(x - 0.1, bounds);
    case 'PageUp':
      return clampDivider(x + 0.1, bounds);
    case 'Home':
      return bounds.min;
    case 'End':
      return bounds.max;
    default:
      return null;
  }
}
