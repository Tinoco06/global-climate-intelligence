import type { Catalog, CatalogRegion, StatsFile, StatsRecord, StatsRegion } from '../types';

export interface RegionRecord {
  region: StatsRegion | null;
  /** null when the region is unknown, the date is not in the product, or the record is missing */
  record: StatsRecord | null;
  dateAvailable: boolean;
}

export function recordAt(stats: StatsFile, regionId: string, date: string): RegionRecord {
  const region = stats.regions[regionId] ?? null;
  const idx = stats.dates.indexOf(date);
  if (!region || idx < 0) return { region, record: null, dateAvailable: idx >= 0 };
  return { region, record: region.records[idx] ?? null, dateAvailable: true };
}

export interface SeriesPoint {
  date: string;
  mean: number | null;
}

/** Region mean over every date of the product; missing records stay null (never 0). */
export function meanSeries(stats: StatsFile, regionId: string): SeriesPoint[] {
  const region = stats.regions[regionId];
  return stats.dates.map((date, i) => ({ date, mean: region?.records[i]?.mean ?? null }));
}

export interface RankRow {
  region: CatalogRegion;
  record: StatsRecord | null;
  share: number | null;
  coarse: boolean;
}

/** Departments ranked by share of valid area with SPI <= -1 (descending); regions without a value go last. */
export function rankDepartments(catalog: Catalog, stats: StatsFile, date: string): RankRow[] {
  const rows: RankRow[] = catalog.regions
    .filter((r) => r.level === 'department')
    .map((region) => {
      const { record, region: sr } = recordAt(stats, region.id, date);
      return { region, record, share: record?.share_le_minus1 ?? null, coarse: sr?.coarse ?? false };
    });
  return rows.sort((a, b) => {
    if (a.share === null && b.share === null) return a.region.name.localeCompare(b.region.name, 'es');
    if (a.share === null) return 1;
    if (b.share === null) return -1;
    return b.share - a.share || a.region.name.localeCompare(b.region.name, 'es');
  });
}
