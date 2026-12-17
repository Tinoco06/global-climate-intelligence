import type { Legend } from '../types';

/**
 * Continuous colour ramp for the drought indicator (SPI-3), used only by the smooth map view and its legend.
 *
 * The ramp is built from the catalog's class colours, so both views read the same: each bounded class colour sits
 * at the centre of its interval, the near-normal colour holds a plateau around 0, and the open-ended classes sit
 * half a unit beyond their edge. Between anchors the colour is interpolated in OKLab (perceptually even).
 * Interpolation is for display only: classes, thresholds and values come from the engine unchanged.
 */

export interface RampStop {
  /** indicator value (standard deviations) */
  v: number;
  /** #rrggbb */
  color: string;
}

/** Value range covered by the ramp texture; values beyond it take the end colours. */
export const SPI_DOMAIN: readonly [number, number] = [-3, 3];

/** Half-width of the neutral plateau as a fraction of the near-normal class half-width. */
const NEUTRAL_PLATEAU = 0.4;
/** Where an open-ended class (≤ −2, ≥ 2) is anchored, beyond its edge. */
const OPEN_CLASS_OFFSET = 0.5;

type Lab = readonly [number, number, number];

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m || !m[1]) throw new Error(`Invalid colour: ${hex}`);
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

const toLinear = (c: number) => {
  const s = c / 255;
  return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
};
const fromLinear = (c: number) => {
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return Math.round(Math.min(1, Math.max(0, s)) * 255);
};

export function hexToOklab(hex: string): Lab {
  const [r, g, b] = hexToRgb(hex).map(toLinear) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

export function oklabToRgb([L, a, b]: Lab): [number, number, number] {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    fromLinear(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s),
    fromLinear(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s),
    fromLinear(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s),
  ];
}

const toHex = ([r, g, b]: readonly number[]) => `#${[r, g, b].map((c) => (c ?? 0).toString(16).padStart(2, '0')).join('')}`;

/** Anchors of the ramp, sorted by value, derived from the legend classes (see the module comment). */
export function rampStops(legend: Legend): RampStop[] {
  const stops: RampStop[] = [];
  for (const c of legend.classes) {
    if (c.min === null && c.max === null) continue;
    if (c.min === null && c.max !== null) stops.push({ v: c.max - OPEN_CLASS_OFFSET, color: c.color });
    else if (c.max === null && c.min !== null) stops.push({ v: c.min + OPEN_CLASS_OFFSET, color: c.color });
    else if (c.min !== null && c.max !== null) {
      const mid = (c.min + c.max) / 2;
      if (c.min < 0 && c.max > 0) {
        const half = ((c.max - c.min) / 2) * NEUTRAL_PLATEAU;
        stops.push({ v: mid - half, color: c.color }, { v: mid + half, color: c.color });
      } else stops.push({ v: mid, color: c.color });
    }
  }
  stops.sort((p, q) => p.v - q.v);
  if (stops.length < 2) throw new Error('A ramp needs at least two anchored classes');
  return stops;
}

/** Colour of the ramp at value v (clamped to the end anchors), as #rrggbb. */
export function rampColorAt(stops: readonly RampStop[], v: number): string {
  const first = stops[0];
  const last = stops[stops.length - 1];
  if (!first || !last) throw new Error('Empty ramp');
  if (!(v > first.v)) return first.color;
  if (v >= last.v) return last.color;
  for (let i = 1; i < stops.length; i++) {
    const hi = stops[i]!;
    if (v > hi.v) continue;
    const lo = stops[i - 1]!;
    const t = hi.v === lo.v ? 0 : (v - lo.v) / (hi.v - lo.v);
    const a = hexToOklab(lo.color);
    const b = hexToOklab(hi.color);
    return toHex(oklabToRgb([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]));
  }
  return last.color;
}

/** RGBA lookup table over `domain` with n entries (entry i at domain[0] + i·step), for a 1-D ramp texture. */
export function rampLUT(stops: readonly RampStop[], domain: readonly [number, number] = SPI_DOMAIN, n = 256): Uint8Array {
  const out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    const v = domain[0] + ((domain[1] - domain[0]) * i) / (n - 1);
    const [r, g, b] = hexToRgb(rampColorAt(stops, v));
    out.set([r, g, b, 255], i * 4);
  }
  return out;
}

/** CSS gradient of the ramp over `domain`, left to right, for the smooth-view legend. */
export function rampCss(stops: readonly RampStop[], domain: readonly [number, number] = SPI_DOMAIN, steps = 24): string {
  const parts: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const v = domain[0] + ((domain[1] - domain[0]) * i) / steps;
    parts.push(`${rampColorAt(stops, v)} ${((i / steps) * 100).toFixed(2)}%`);
  }
  return `linear-gradient(90deg, ${parts.join(', ')})`;
}

/** Position of value v along `domain`, 0–1 (clamped): where a threshold tick sits on the smooth legend. */
export function domainFraction(v: number, domain: readonly [number, number] = SPI_DOMAIN): number {
  return Math.min(1, Math.max(0, (v - domain[0]) / (domain[1] - domain[0])));
}
