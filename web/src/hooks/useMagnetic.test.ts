import { describe, expect, it } from 'vitest';
import { attachMagneticField, MAGNET, MAGNETIC_SELECTOR, magneticOffset, unshiftedBox } from './useMagnetic';

const box = { left: 100, top: 200, width: 40, height: 40 };
const centre = { x: 120, y: 220 };

describe('magneticOffset', () => {
  it('stays still with the pointer on the centre', () => {
    expect(magneticOffset(centre, box, { pull: 0.2, max: 4 })).toEqual({ x: 0, y: 0 });
  });

  it('leans a share of the way towards the pointer', () => {
    expect(magneticOffset({ x: 130, y: 220 }, box, { pull: 0.2, max: 4 })).toEqual({ x: 2, y: 0 });
    expect(magneticOffset({ x: 120, y: 205 }, box, { pull: 0.2, max: 4 })).toEqual({ x: 0, y: -3 });
  });

  it('never goes further than the cap, and keeps the direction of the pointer', () => {
    const o = magneticOffset({ x: 150, y: 260 }, box, { pull: 1, max: 5 });
    expect(Math.hypot(o.x, o.y)).toBeCloseTo(5, 6);
    expect(o).toEqual({ x: 3, y: 4 });
  });

  it('is symmetric about the centre', () => {
    const a = magneticOffset({ x: 128, y: 214 }, box, MAGNET);
    const b = magneticOffset({ x: 112, y: 226 }, box, MAGNET);
    expect(b).toEqual({ x: -a.x, y: -a.y });
  });

  it('rounds to a hundredth of a pixel', () => {
    const o = magneticOffset({ x: 121, y: 220 }, box, { pull: 1 / 3, max: 4 });
    expect(o).toEqual({ x: 0.33, y: 0 });
  });

  it('does nothing for a pull or a cap of zero or less, or a pointer that is not a number', () => {
    expect(magneticOffset({ x: 140, y: 220 }, box, { pull: 0, max: 4 })).toEqual({ x: 0, y: 0 });
    expect(magneticOffset({ x: 140, y: 220 }, box, { pull: 0.2, max: 0 })).toEqual({ x: 0, y: 0 });
    expect(magneticOffset({ x: 140, y: 220 }, box, { pull: -0.2, max: 4 })).toEqual({ x: 0, y: 0 });
    expect(magneticOffset({ x: Number.NaN, y: 220 }, box, MAGNET)).toEqual({ x: 0, y: 0 });
  });

  it('never answers negative zero, which would write "-0px"', () => {
    const o = magneticOffset({ x: 120, y: 219.99 }, box, { pull: 0.2, max: 4 });
    expect(Object.is(o.x, -0)).toBe(false);
    expect(Object.is(o.y, -0)).toBe(false);
  });

  it('moves only a few pixels with the default settings', () => {
    const far = magneticOffset({ x: 1000, y: -1000 }, box, MAGNET);
    expect(Math.hypot(far.x, far.y)).toBeLessThanOrEqual(MAGNET.max + 1e-9);
    expect(MAGNET.max).toBeLessThanOrEqual(4);
  });
});

describe('unshiftedBox', () => {
  it('takes back the offset already applied, so the control does not chase its own shift', () => {
    expect(unshiftedBox({ left: 103, top: 198, width: 40, height: 40 }, { x: 3, y: -2 })).toEqual(box);
  });
});

describe('attachMagneticField', () => {
  it('attaches nothing without a window (server, tests) and still answers a detach that can be called', () => {
    const detach = attachMagneticField();
    expect(typeof detach).toBe('function');
    expect(() => detach()).not.toThrow();
  });
});

describe('MAGNETIC_SELECTOR', () => {
  it('takes the orbs, leaves small, disabled and opted-out ones still, and lets any element opt in', () => {
    expect(MAGNETIC_SELECTOR).toContain('.icon-btn');
    expect(MAGNETIC_SELECTOR).toContain(':not(.icon-btn-sm)');
    expect(MAGNETIC_SELECTOR).toContain(':not(:disabled)');
    expect(MAGNETIC_SELECTOR).toContain(':not([data-magnetic="off"])');
    expect(MAGNETIC_SELECTOR).toContain('[data-magnetic="on"]');
  });
});
