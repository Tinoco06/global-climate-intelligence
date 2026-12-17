/** Types derived from the GCI data package (schema_version 1.x), produced by the Python engine. */

export type ProductId = 'spc03' | 'spa03';
export const PRODUCT_IDS: readonly ProductId[] = ['spc03', 'spa03'] as const;

export interface ManifestFile {
  path: string;
  sha256: string;
  bytes: number;
}

export interface ManifestProduct {
  coverage_status: string;
  first_date: string;
  last_date: string;
  available_dekads: number;
  expected_dekads_per_year: number;
}

export interface Manifest {
  schema_version: string;
  package_id: string;
  engine_version: string;
  created_utc: string;
  synthetic: boolean;
  year: number;
  products: Record<ProductId, ManifestProduct>;
  inputs: { product: string; sha256: string }[];
  files: ManifestFile[];
}

export interface LegendClass {
  id: string;
  min: number | null;
  max: number | null;
  label: string;
  group: string;
  color: string;
  min_inclusive: boolean;
  max_inclusive: boolean;
}

export interface Legend {
  units: string;
  interval_convention: string;
  source: string;
  groups: Record<string, string>;
  classes: LegendClass[];
  no_data_color: string;
}

export interface CatalogRegion {
  id: string;
  name: string;
  level: 'country' | 'department';
  demo: boolean;
  area_km2: number;
}

export interface ProductSource {
  synthetic: boolean;
  note?: string;
  url?: string;
  filename?: string;
  etag?: string | null;
  last_modified?: string | null;
  retrieved_utc?: string | null;
  file_bytes?: number | null;
  bytes_transferred?: number | null;
  product_version?: unknown;
  extraction?: string;
  provider_values_legend?: unknown;
}

export interface ProductLicence {
  id?: string;
  name?: string;
  attribution?: string;
  modification_notice?: string;
  terms_note?: string;
  file_licence?: unknown;
  citation_statement?: unknown;
}

export interface CatalogProduct {
  id: ProductId;
  short_name: string;
  title: string;
  provider: string;
  source_dataset: string;
  indicator: string;
  units: string;
  data_class: string;
  grid: { resolution_deg: number; n_cells_published: number; sea_mask: boolean };
  temporal: { step: string; dates: string[] };
  baseline: { value: string; source: string };
  coverage: {
    status: string;
    first: string;
    last: string;
    available_dekads: number;
    expected_dekads_per_year: number;
  };
  limitations: string[];
  source: ProductSource;
  licence: ProductLicence | null;
}

export interface Limitation {
  id: string;
  text: string;
}

export interface Catalog {
  schema_version: string;
  package_id: string;
  synthetic: boolean;
  year: number;
  data_class_note: string;
  method: { id: string; status: string; decision: string; description: string };
  legend: Legend;
  boundaries: {
    dataset: string;
    version: string;
    scale: string;
    licence: string;
    official: boolean;
    note: string;
    sources: { file: string; url: string; sha256: string }[];
  };
  regions: CatalogRegion[];
  /** Neighbouring countries drawn as map context only (schema 1.2, optional; ADR-0018). */
  context?: ContextSection;
  products: CatalogProduct[];
  common_period: { dates: string[]; first: string; last: string };
  limitations: Limitation[];
  display_rounding: number;
  outlook: OutlookSection;
}

/** One statistics record for a region and date. Numeric fields are null when no valid cell exists. */
export interface StatsRecord {
  date: string;
  mean: number | null;
  min: number | null;
  max: number | null;
  share_le_minus1: number | null;
  share_le_minus2: number | null;
  class_shares: number[] | null;
  valid_area_fraction: number;
  valid_area_km2: number;
}

export interface StatsRegion {
  full_cell_equivalents: number;
  n_cells_touched: number;
  coarse: boolean;
  /** Aligned with StatsFile.dates; null = missing record (never 0). */
  records: (StatsRecord | null)[];
}

export interface StatsFile {
  product: ProductId;
  method: string;
  dates: string[];
  regions: Record<string, StatsRegion>;
}

export interface ValuesFile {
  product: ProductId;
  year: number;
  dates: string[];
  cell_ids: number[];
  rounding: number;
  /** values[dateIndex][cellIndex], rounded for display; null = no data. */
  values: (number | null)[][];
  /** Legend class index per cell, computed by the engine from the UNROUNDED value (schema 1.1); null = no data. */
  classes: (number | null)[][];
  classes_from?: string;
}

export interface CellProps {
  cell_id: number;
  inside_fraction: number;
  lon: number;
  lat: number;
}

export interface GeoFeature<P> {
  type: 'Feature';
  id?: number | string;
  properties: P;
  geometry: unknown;
}

export interface FeatureCollection<P> {
  type: 'FeatureCollection';
  features: GeoFeature<P>[];
}

export interface BoundaryProps {
  id: string;
  name: string;
  level: string;
  area_km2: number;
  demo: boolean;
}

/** A neighbouring country: geometry for geographic context only, never analysed (ADR-0018). */
export interface ContextProps {
  id: string;
  name: string;
  level: 'context';
}

export interface ContextSection {
  dataset: string;
  version: string;
  scale: string;
  licence: string;
  official: boolean;
  purpose: string;
  file: string;
  countries: { id: string; name: string }[];
}

/** Where a loaded file came from; used as evidence by the assistant tools. */
export interface FileRef {
  file: string;
  sha256: string;
}

export interface LoadedPackage {
  manifest: Manifest;
  catalog: Catalog;
  boundaries: FeatureCollection<BoundaryProps>;
  cells: Record<ProductId, FeatureCollection<CellProps>>;
  stats: Record<ProductId, StatsFile>;
  values: Record<ProductId, ValuesFile>;
  /** Seasonal outlooks, when the package has them (verified like every other file). */
  outlook: LoadedOutlook | null;
  /** Neighbouring countries for the map, when the package has them (schema 1.2). */
  context: FeatureCollection<ContextProps> | null;
  /** path -> sha256 as verified against the manifest */
  verified: Record<string, string>;
}

// ---------------------------------------------------------------- seasonal outlooks (package 1.1, optional)
export type OutlookSourceId = 'iri' | 'nmme';
export const OUTLOOK_SOURCES: readonly OutlookSourceId[] = ['iri', 'nmme'] as const;
export type OutlookVar = 'precip' | 'temp';
export type Tercile = 'below' | 'normal' | 'above';
export const TERCILES: readonly Tercile[] = ['below', 'normal', 'above'] as const;

export interface TercileProbs {
  below: number | null;
  normal: number | null;
  above: number | null;
  dominant: Tercile | null;
}
export interface OutlookCell extends TercileProbs {
  id: number;
  lon: number;
  lat: number;
  inside_fraction: number;
}
export interface OutlookRegion extends TercileProbs {
  full_cell_equivalents: number;
  n_cells: number;
  coarse: boolean;
  covered_fraction: number;
}
export interface OutlookFile {
  source: OutlookSourceId;
  variable: OutlookVar;
  cells: OutlookCell[];
  regions: Record<string, OutlookRegion>;
}
export interface OutlookSourceMeta {
  name: string;
  plain: string;
  dataset: string;
  method: string;
  calibration: string;
  reference: string;
  resolution: string;
  licence: string;
  lead_note: string;
  limitations: string[];
}
export interface OutlookSourceRef {
  source: OutlookSourceId;
  variable: OutlookVar;
  file: string;
  url: string;
  original_sha256: string;
  published: string | null;
  retrieved_utc: string;
}
export interface OutlookSection {
  status: string;
  note?: string;
  data_class?: string;
  issue?: string;
  valid?: { from: string; to: string; label: string };
  categories?: Record<Tercile, string>;
  dominant_bins?: number[];
  region_method?: string;
  sources?: OutlookSourceRef[];
  source_meta?: Record<OutlookSourceId, OutlookSourceMeta>;
  pending_sources?: { id: string; name: string; status: string; note: string }[];
}
export interface LoadedOutlook {
  files: Partial<Record<`${OutlookSourceId}_${OutlookVar}`, OutlookFile>>;
  cells: Partial<Record<OutlookSourceId, FeatureCollection<{ cell_id: number }>>>;
}
