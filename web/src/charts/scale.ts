/** Small, explicit scale helpers for the hand-written SVG charts (ADR-0014: no chart library). */

export type Domain = [number, number];

/** Linear map from a domain to a pixel range; clamps nothing, so callers see out-of-range values. */
export function linear(domain: Domain, range: Domain): (v: number) => number {
  const [d0, d1] = domain;
  const [r0, r1] = range;
  const k = d1 === d0 ? 0 : (r1 - r0) / (d1 - d0);
  return (v) => r0 + (v - d0) * k;
}

/** Y domain of the drought indicator: contains every series and the class thresholds, never narrower than ±3. */
export function spiDomain(...series: readonly (readonly (number | null)[])[]): Domain {
  let lo = -3;
  let hi = 3;
  for (const s of series) {
    for (const v of s) {
      if (v === null || Number.isNaN(v)) continue;
      lo = Math.min(lo, Math.floor(v));
      hi = Math.max(hi, Math.ceil(v));
    }
  }
  return [lo, hi];
}

/** Ticks for the drought indicator: the class edges inside the domain, plus whole numbers beyond ±3. */
export function spiTicks([lo, hi]: Domain): number[] {
  const ticks = [-3, -2, -1, 0, 1, 2, 3].filter((v) => v >= lo && v <= hi);
  for (let v = Math.ceil(lo); v <= Math.floor(hi); v++) if (v < -3 || v > 3) ticks.push(v);
  return ticks.sort((a, b) => a - b);
}

/** Line path through points; a null value breaks the line (missing data is never bridged). */
export function linePath(points: readonly { x: number; y: number | null }[]): string {
  let d = '';
  let open = false;
  for (const p of points) {
    if (p.y === null) {
      open = false;
      continue;
    }
    d += `${open ? 'L' : 'M'}${p.x.toFixed(1)},${p.y.toFixed(1)}`;
    open = true;
  }
  return d;
}

/** Index of the point nearest to x (by horizontal distance), or -1 without points. */
export function nearestIndex(xs: readonly number[], x: number): number {
  let best = -1;
  let dist = Infinity;
  xs.forEach((v, i) => {
    const d = Math.abs(v - x);
    if (d < dist) {
      dist = d;
      best = i;
    }
  });
  return best;
}
