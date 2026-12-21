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

type MaybePoint = { x: number; y: number | null };
type Point = { x: number; y: number };

/** Runs of consecutive drawable points: a null value ends a run, and the next value starts a new one. */
function runsOf(points: readonly MaybePoint[]): Point[][] {
  const runs: Point[][] = [];
  let run: Point[] = [];
  for (const p of points) {
    if (p.y === null) {
      if (run.length) runs.push(run);
      run = [];
      continue;
    }
    run = [...run, { x: p.x, y: p.y }];
  }
  if (run.length) runs.push(run);
  return runs;
}

/**
 * The area between a series and a horizontal baseline (the zero line of the indicator), one closed shape per run of
 * values. A missing value is never bridged, and a lone value has no area, exactly as the line draws nothing for it.
 */
export function areaPath(points: readonly MaybePoint[], baseY: number): string {
  const f = (v: number) => v.toFixed(1);
  return runsOf(points)
    .filter((run) => run.length > 1)
    .map((run) => {
      const first = run[0] as Point;
      const last = run[run.length - 1] as Point;
      const top = run.map((p) => `L${f(p.x)},${f(p.y)}`).join('');
      return `M${f(first.x)},${f(baseY)}${top}L${f(last.x)},${f(baseY)}Z`;
    })
    .join('');
}

/**
 * The area between two edges (an upper and a lower value at each x), one closed shape per run of x where both edges
 * have a value. A missing edge breaks the area, and a lone x has none, exactly like the lines.
 */
export function bandPath(xs: readonly number[], upper: readonly (number | null)[], lower: readonly (number | null)[]): string {
  const f = (v: number) => v.toFixed(1);
  const runs: { x: number; hi: number; lo: number }[][] = [];
  let run: { x: number; hi: number; lo: number }[] = [];
  xs.forEach((x, i) => {
    const hi = upper[i] ?? null;
    const lo = lower[i] ?? null;
    if (hi === null || lo === null) {
      if (run.length) runs.push(run);
      run = [];
      return;
    }
    run.push({ x, hi, lo });
  });
  if (run.length) runs.push(run);
  return runs
    .filter((r) => r.length > 1)
    .map((r) => `M${r.map((p) => `${f(p.x)},${f(p.hi)}`).join('L')}L${[...r].reverse().map((p) => `${f(p.x)},${f(p.lo)}`).join('L')}Z`)
    .join('');
}

/**
 * Where zero sits in a vertical gradient drawn from the top of the domain (offset 0) to its bottom (offset 1), clamped
 * to the gradient. The fill under a series fades out at this stop, so it grows with the distance from usual rain.
 */
export function zeroStop([lo, hi]: Domain): number {
  if (hi === lo) return 0.5;
  return Math.min(1, Math.max(0, hi / (hi - lo)));
}

/** A key that changes whenever any value of a series changes; a missing value is never mistaken for zero. */
export function valuesKey(values: readonly (number | null)[]): string {
  return values.map((v) => (v === null ? '_' : String(v))).join('|');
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

/**
 * Vertical positions for names at the ends of lines: names whose ends are within `near` pixels across and closer than
 * `gap` pixels down are pushed apart, top to bottom, in the order of their lines. The input is not changed.
 */
export function spreadLabels<T extends { x: number; y: number }>(labels: readonly T[], gap: number, near: number): T[] {
  const out = labels.map((l) => ({ ...l })).sort((a, b) => a.y - b.y);
  out.forEach((l, i) => {
    for (let j = 0; j < i; j++) {
      const o = out[j] as T;
      if (Math.abs(o.x - l.x) < near && l.y - o.y < gap && l.y >= o.y) l.y = o.y + gap;
    }
  });
  return out;
}
