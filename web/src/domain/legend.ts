import type { Legend, LegendClass } from '../types';

/** Does value v fall in class c? Edges follow the catalog's min_inclusive / max_inclusive flags exactly. */
export function inClass(v: number, c: LegendClass): boolean {
  if (c.min !== null) {
    if (c.min_inclusive ? v < c.min : v <= c.min) return false;
  }
  if (c.max !== null) {
    if (c.max_inclusive ? v > c.max : v >= c.max) return false;
  }
  return true;
}

/** Index of the legend class for v, or -1 for null / undefined / NaN (no data). Never treats null as 0. */
export function classIndex(v: number | null | undefined, legend: Legend): number {
  if (v === null || v === undefined || Number.isNaN(v)) return -1;
  for (let i = 0; i < legend.classes.length; i++) {
    const c = legend.classes[i];
    if (c && inClass(v, c)) return i;
  }
  return -1;
}

export function classOf(v: number | null | undefined, legend: Legend): LegendClass | null {
  const i = classIndex(v, legend);
  return i < 0 ? null : (legend.classes[i] ?? null);
}

export function colorOf(v: number | null | undefined, legend: Legend): string {
  return classOf(v, legend)?.color ?? legend.no_data_color;
}
