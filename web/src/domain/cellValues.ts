import type { LegendClass, LoadedPackage, ProductId } from '../types';

/** Display value of a cell (rounded to 0.001 by the engine); null = no data. */
export function cellValue(pkg: LoadedPackage, product: ProductId, date: string, cellId: number): number | null {
  const v = pkg.values[product];
  const di = v.dates.indexOf(date);
  if (di < 0) return null;
  return v.values[di]?.[cellId] ?? null;
}

/** Legend class of a cell as computed by the engine from the UNROUNDED value; null = no data. */
export function cellClass(pkg: LoadedPackage, product: ProductId, date: string, cellId: number): LegendClass | null {
  const v = pkg.values[product];
  const di = v.dates.indexOf(date);
  const k = di < 0 ? null : (v.classes[di]?.[cellId] ?? null);
  return k === null ? null : (pkg.catalog.legend.classes[k] ?? null);
}

/** Region name from the catalog; the id itself when unknown. */
export function regionName(pkg: LoadedPackage, id: string): string {
  return pkg.catalog.regions.find((r) => r.id === id)?.name ?? id;
}
