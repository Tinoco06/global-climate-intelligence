import { describe, expect, it } from 'vitest';
import { LEGEND } from '../__fixtures__/tiny';
import { domainFraction, hexToOklab, oklabToRgb, rampColorAt, rampCss, rampLUT, rampStops, SPI_DOMAIN } from './spiRamp';

const stops = rampStops(LEGEND);
const lightness = (hex: string) => hexToOklab(hex)[0];

describe('rampStops', () => {
  it('anchors every class colour at a value inside its own class', () => {
    expect(stops.map((s) => s.v)).toEqual([-2.5, -1.75, -1.25, -0.4, 0.4, 1.25, 1.75, 2.5]);
    expect(stops.map((s) => s.color)).toEqual([
      '#8c2d04', '#d95f0e', '#fdae6b', '#f2f0e6', '#f2f0e6', '#9ecae1', '#4292c6', '#08519c',
    ]);
  });

  it('rejects a legend that cannot define a ramp', () => {
    expect(() => rampStops({ ...LEGEND, classes: [] })).toThrow();
  });
});

describe('rampColorAt', () => {
  it('returns the exact class colour at each anchor', () => {
    for (const s of stops) expect(rampColorAt(stops, s.v)).toBe(s.color);
  });

  it('is flat neutral around zero and clamps beyond the last anchors', () => {
    expect(rampColorAt(stops, 0)).toBe('#f2f0e6');
    expect(rampColorAt(stops, -9)).toBe('#8c2d04');
    expect(rampColorAt(stops, 9)).toBe('#08519c');
  });

  it('gets steadily darker away from zero on both arms', () => {
    for (const sign of [-1, 1]) {
      let prev = Infinity;
      for (let a = 0.4; a <= 2.5; a += 0.05) {
        const l = lightness(rampColorAt(stops, sign * a));
        expect(l).toBeLessThanOrEqual(prev + 0.004);
        prev = l;
      }
    }
  });

  it('keeps dry values warm and wet values cool (never crosses the midpoint hue)', () => {
    for (let a = 0.8; a <= 3; a += 0.1) {
      expect(hexToOklab(rampColorAt(stops, -a))[2]).toBeGreaterThan(0.02);
      expect(hexToOklab(rampColorAt(stops, a))[2]).toBeLessThan(0);
    }
  });
});

describe('rampLUT', () => {
  it('holds one opaque entry per step, matching the ramp at both ends', () => {
    const lut = rampLUT(stops, SPI_DOMAIN, 64);
    expect(lut).toHaveLength(256);
    expect([...lut.slice(0, 4)]).toEqual([0x8c, 0x2d, 0x04, 255]);
    expect([...lut.slice(-4)]).toEqual([0x08, 0x51, 0x9c, 255]);
  });
});

describe('legend helpers', () => {
  it('places thresholds along the value axis', () => {
    expect(domainFraction(-3)).toBe(0);
    expect(domainFraction(0)).toBe(0.5);
    expect(domainFraction(7)).toBe(1);
    expect(domainFraction(-1.5)).toBe(0.25);
  });

  it('writes a CSS gradient that starts and ends on the end colours', () => {
    const css = rampCss(stops, SPI_DOMAIN, 4);
    expect(css.startsWith('linear-gradient(90deg, #8c2d04 0.00%')).toBe(true);
    expect(css.endsWith('#08519c 100.00%)')).toBe(true);
  });
});

describe('OKLab round trip', () => {
  it('recovers the original colour', () => {
    for (const hex of ['#6a2810', '#d6a058', '#e0dbcf', '#447db6', '#000000', '#ffffff']) {
      const [r, g, b] = oklabToRgb(hexToOklab(hex));
      expect(`#${[r, g, b].map((c) => c.toString(16).padStart(2, '0')).join('')}`).toBe(hex);
    }
  });
});
