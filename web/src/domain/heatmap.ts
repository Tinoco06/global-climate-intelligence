import type { Catalog, CatalogRegion, StatsFile } from '../types';
import { classIndex } from './legend';

export interface HeatRow {
  region: CatalogRegion;
  /** area-weighted regional mean per date (from the engine); null = no record or no valid cell */
  means: (number | null)[];
  /** legend class of that mean, -1 = no data */
  classes: number[];
}

export interface Heatmap {
  dates: string[];
  rows: HeatRow[];
}

/**
 * Department × date matrix of the regional means already computed by the engine, classed with the catalog legend.
 * Rows follow `order` (region ids); regions not in it are appended by name. Nothing is interpolated.
 */
export function departmentHeatmap(catalog: Catalog, stats: StatsFile, order: readonly string[] = []): Heatmap {
  const depts = catalog.regions.filter((r) => r.level === 'department');
  const rank = new Map(order.map((id, i) => [id, i] as const));
  const sorted = [...depts].sort((a, b) => {
    const ra = rank.get(a.id);
    const rb = rank.get(b.id);
    if (ra !== undefined && rb !== undefined) return ra - rb;
    if (ra !== undefined) return -1;
    if (rb !== undefined) return 1;
    return a.name.localeCompare(b.name, 'es');
  });
  const rows = sorted.map((region) => {
    const recs = stats.regions[region.id]?.records ?? [];
    const means = stats.dates.map((_, i) => recs[i]?.mean ?? null);
    return { region, means, classes: means.map((m) => classIndex(m, catalog.legend)) };
  });
  return { dates: [...stats.dates], rows };
}
