import { describe, expect, it } from 'vitest';
import { clampDivider, dividerBounds, dividerKey, DIVIDER_MAX, DIVIDER_MIN, FULL_BOUNDS } from './swipe';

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

  it('keeps the handle on the part of the map the chrome leaves clear', () => {
    // 1440 px map, navigation up to 120 px, panel from 996 px
    const b = dividerBounds(1440, 120, 996);
    expect(b.min).toBeCloseTo(120 / 1440, 6);
    expect(b.max).toBeCloseTo(996 / 1440, 6);
    expect(clampDivider(0.02, b)).toBe(b.min);
    expect(clampDivider(0.9, b)).toBe(b.max);
    expect(clampDivider(Number.NaN, b)).toBeCloseTo((b.min + b.max) / 2, 6);
    expect(dividerKey(0.5, 'Home', b)).toBe(b.min);
    expect(dividerKey(0.5, 'End', b)).toBe(b.max);
    expect(dividerKey(b.max, 'PageUp', b)).toBe(b.max);
  });

  it('never widens past the map edges and falls back when the clear span is unknown', () => {
    const b = dividerBounds(1000, 0, 1000);
    expect(b).toEqual(FULL_BOUNDS);
    expect(dividerBounds(0, 0, 10)).toEqual(FULL_BOUNDS);
    expect(dividerBounds(1000, 700, 600)).toEqual(FULL_BOUNDS);
  });
});
