import { describe, expect, it } from 'vitest';
import { countUpAt, dateFadeMs, easeInOutCubic, easeOutCubic, followStep, MOTION } from './motion';

describe('motion helpers', () => {
  it('eases from 0 to 1 and clamps outside the range', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(-1)).toBe(0);
    expect(easeOutCubic(2)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });

  it('counts up monotonically and lands exactly on the target', () => {
    let prev = -Infinity;
    for (let ms = 0; ms <= 700; ms += 50) {
      const v = countUpAt(10, 51, ms, 650);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
    expect(countUpAt(10, 51, 650, 650)).toBe(51);
    expect(countUpAt(10, 51, 5, 0)).toBe(51);
  });
});

describe('easeInOutCubic', () => {
  it('starts and ends at rest, passes the middle at the middle and is symmetric', () => {
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(1)).toBe(1);
    expect(easeInOutCubic(0.5)).toBe(0.5);
    for (const t of [0.1, 0.25, 0.4]) expect(easeInOutCubic(t) + easeInOutCubic(1 - t)).toBeCloseTo(1, 12);
  });

  it('never moves backwards', () => {
    let prev = 0;
    for (let i = 1; i <= 100; i++) {
      const v = easeInOutCubic(i / 100);
      expect(v).toBeGreaterThanOrEqual(prev);
      prev = v;
    }
  });
});

describe('followStep', () => {
  it('covers nothing in no time, and nothing for a clock that runs backwards', () => {
    expect(followStep(0)).toBe(0);
    expect(followStep(-16)).toBe(0);
  });

  it('closes most of the distance within a few frames, never overshooting', () => {
    expect(followStep(16)).toBeGreaterThan(0.25);
    expect(followStep(16)).toBeLessThan(0.5);
    expect(followStep(200)).toBeGreaterThan(0.99);
    expect(followStep(10_000)).toBeLessThanOrEqual(1);
  });

  it('ends in the same place whatever the frame rate', () => {
    const remainingAfter = (frameMs: number, frames: number) => (1 - followStep(frameMs)) ** frames;
    expect(remainingAfter(8, 6)).toBeCloseTo(remainingAfter(16, 3), 12);
    expect(remainingAfter(48, 1)).toBeCloseTo(remainingAfter(16, 3), 12);
  });
});

describe('dateFadeMs', () => {
  it('uses the full crossfade when dates are not playing', () => {
    expect(dateFadeMs(null)).toBe(MOTION.layerFade);
  });

  it('spends at most 30 % of a playback step fading, and never more than the full crossfade', () => {
    expect(dateFadeMs(500)).toBe(150);
    expect(dateFadeMs(100)).toBe(30);
    expect(dateFadeMs(2000)).toBe(MOTION.layerFade);
  });
});
