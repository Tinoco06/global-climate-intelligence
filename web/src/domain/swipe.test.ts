import { describe, expect, it } from 'vitest';
import { clampDivider, dividerKey, DIVIDER_MAX, DIVIDER_MIN } from './swipe';

describe('comparison divider', () => {
  it('stays inside the map', () => {
    expect(clampDivider(-1)).toBe(DIVIDER_MIN);
    expect(clampDivider(2)).toBe(DIVIDER_MAX);
    expect(clampDivider(Number.NaN)).toBe(0.5);
  });

  it('moves with the keyboard like a slider', () => {
    expect(dividerKey(0.5, 'ArrowRight')).toBeCloseTo(0.52);
    expect(dividerKey(0.5, 'ArrowLeft')).toBeCloseTo(0.48);
    expect(dividerKey(0.5, 'PageUp')).toBeCloseTo(0.6);
    expect(dividerKey(0.5, 'Home')).toBe(DIVIDER_MIN);
    expect(dividerKey(0.5, 'End')).toBe(DIVIDER_MAX);
    expect(dividerKey(0.5, 'Enter')).toBeNull();
  });
});
