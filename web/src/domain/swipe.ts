/** Position of the comparison divider, as a fraction of the map width. */
export const DIVIDER_MIN = 0.04;
export const DIVIDER_MAX = 0.96;

export function clampDivider(x: number): number {
  if (Number.isNaN(x)) return 0.5;
  return Math.min(DIVIDER_MAX, Math.max(DIVIDER_MIN, x));
}

/** Keyboard control of the divider (slider pattern); null for keys it does not handle. */
export function dividerKey(x: number, key: string): number | null {
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return clampDivider(x - 0.02);
    case 'ArrowRight':
    case 'ArrowUp':
      return clampDivider(x + 0.02);
    case 'PageDown':
      return clampDivider(x - 0.1);
    case 'PageUp':
      return clampDivider(x + 0.1);
    case 'Home':
      return DIVIDER_MIN;
    case 'End':
      return DIVIDER_MAX;
    default:
      return null;
  }
}
