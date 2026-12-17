import type { Grid } from './grid';
import { NO_VALUE } from './grid';

/**
 * Reference implementation of the smooth view's interpolation, in plain TypeScript. The shader does the same
 * arithmetic on the GPU; this version exists so the rules can be tested:
 *  - a position is drawn only when its own (native) cell has a value: gaps are never filled from neighbours;
 *  - missing neighbours are left out and the remaining weights are renormalised;
 *  - bicubic results are limited to the range of the four nearest values, so no new extremes appear.
 */

export type Interp = 'bilinear' | 'bicubic';

/** Catmull-Rom weights for the four samples around a fraction t in [0, 1). */
export function cubicWeights(t: number): [number, number, number, number] {
  return [
    ((-0.5 * t + 1) * t - 0.5) * t,
    (1.5 * t - 2.5) * t * t + 1,
    ((-1.5 * t + 2) * t + 0.5) * t,
    (0.5 * t - 0.5) * t * t,
  ];
}

function fetch(grid: Grid, layer: Float32Array, i: number, j: number): number | null {
  if (i < 0 || j < 0 || i >= grid.nx || j >= grid.ny) return null;
  const v = layer[j * grid.nx + i];
  return v === undefined || v <= NO_VALUE + 1 ? null : v;
}

/** Interpolated display value at a position; null where the native cell has no value. `layer` is one date. */
export function sampleAt(grid: Grid, layer: Float32Array, lon: number, lat: number, interp: Interp = 'bilinear'): number | null {
  const gx = (lon - grid.lon0) / grid.res;
  const gy = (lat - grid.lat0) / grid.res;
  if (fetch(grid, layer, Math.floor(gx + 0.5), Math.floor(gy + 0.5)) === null) return null;
  const i = Math.floor(gx);
  const j = Math.floor(gy);
  const fx = gx - i;
  const fy = gy - j;

  let sum = 0;
  let weight = 0;
  let lo = Infinity;
  let hi = -Infinity;
  let complete = true;
  for (let b = 0; b < 2; b++) {
    for (let a = 0; a < 2; a++) {
      const v = fetch(grid, layer, i + a, j + b);
      if (v === null) {
        complete = false;
        continue;
      }
      const w = (a ? fx : 1 - fx) * (b ? fy : 1 - fy);
      sum += v * w;
      weight += w;
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
  }
  if (weight < 1e-5) return null;
  const linear = sum / weight;
  if (interp === 'bilinear' || !complete) return linear;

  const wx = cubicWeights(fx);
  const wy = cubicWeights(fy);
  let cubic = 0;
  for (let b = 0; b < 4; b++) {
    for (let a = 0; a < 4; a++) {
      const v = fetch(grid, layer, i + a - 1, j + b - 1);
      if (v === null) return linear; // an incomplete 4×4 neighbourhood falls back to bilinear
      cubic += v * wx[a]! * wy[b]!;
    }
  }
  return Math.min(hi, Math.max(lo, cubic));
}
