/**
 * Types derived from the GCI data package, produced by the Python engine.
 *
 * Schema 2.x is the multi-year package: ManifestV2, CatalogV2 and LoadedBase below (ADR-0015, amendment 2026-12-19).
 * Manifest, Catalog and LoadedPackage keep the 1.2 shape and describe ONE year: they are what every view receives,
 * produced from the 2.x package by domain/yearView.ts.
 */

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
  /** the calendar year of every date (schema 2.x: one file per product and year) */
  year?: number;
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
  /** the 2.x package this single-year view was cut from, when it was (absent in unit-test fixtures of one year) */
  history?: HistoryInfo;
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
  /** First month of the season ("YYYY-MM"); absent in a 2.0 package, which holds a single season */
  target?: string;
  lead_months?: number;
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
  /** First month of the season ("YYYY-MM"); absent in a 2.0 package (its single season starts at `valid.from`) */
  target?: string;
  lead_months?: number;
  file: string;
  url: string;
  original_sha256: string;
  published: string | null;
  retrieved_utc: string;
}
/** One 3-month season of the outlook: `target` is its first month, `lead_months` the months from the issue month to it. */
export interface OutlookSeason {
  target: string;
  /** null only when a 2.0 package gives no issue month to count from */
  lead_months: number | null;
  valid: { from: string; to: string; label: string };
  /** the sources that forecast this season; a source not listed has no forecast for it */
  sources: OutlookSourceId[];
  /** the package flags this season as one where the El Niño forecasts have little predictability */
  predictability_note?: boolean;
}
/** A reference text with its source, shown as context (not as a score). */
export interface OutlookReferenceNote {
  text: string;
  source: string;
  url: string;
}
export interface OutlookSection {
  status: string;
  note?: string;
  data_class?: string;
  issue?: string;
  /** schema 2.1: every season the package holds, and the one shown first */
  seasons?: OutlookSeason[];
  default_target?: string;
  lead_note?: string;
  predictability_note?: OutlookReferenceNote;
  /** schema 2.0 only (a single season); normalizeSeasons turns it into `seasons` */
  valid?: { from: string; to: string; label: string };
  categories?: Record<Tercile, string>;
  dominant_bins?: number[];
  region_method?: string;
  sources?: OutlookSourceRef[];
  source_meta?: Record<OutlookSourceId, OutlookSourceMeta>;
  pending_sources?: { id: string; name: string; status: string; note: string }[];
}
/** Key of an outlook file: source, variable and the first month of its season (domain/outlook.ts fileKey). */
export type OutlookFileKey = `${OutlookSourceId}_${OutlookVar}_${string}`;
export interface LoadedOutlook {
  /** the seasons of the package, normalized (a 2.0 package becomes one season) */
  seasons: OutlookSeason[];
  default_target: string;
  files: Partial<Record<OutlookFileKey, OutlookFile>>;
  cells: Partial<Record<OutlookSourceId, FeatureCollection<{ cell_id: number }>>>;
}

// ---------------------------------------------------------------- schema 2.x: multi-year package (ADR-0015 amendment)
/** One dekad-complete status of a year: complete = 36 dekads; year_to_date = consecutive up to the last one; incomplete = gaps. */
export type YearStatus = 'complete' | 'year_to_date' | 'incomplete';

export interface ManifestProductV2 {
  coverage_status: string;
  first_date: string;
  last_date: string;
  available_dekads: number;
  expected_dekads: number;
  missing_dates: string[];
}

export interface ManifestV2 {
  schema_version: string;
  package_id: string;
  engine_version: string;
  created_utc: string;
  synthetic: boolean;
  /** ascending */
  years: number[];
  default_year: number;
  products: Record<ProductId, ManifestProductV2>;
  inputs: { product: string; year: number; sha256: string; etag?: string | null }[];
  files: ManifestFile[];
}

export interface YearCoverage {
  year: number;
  available: number;
  expected: number;
  status: YearStatus;
}

export interface CoverageV2 {
  status: string;
  first: string;
  last: string;
  available_dekads: number;
  expected_dekads: number;
  missing_dates: string[];
  years: YearCoverage[];
}

/** Provenance of one year of one product, inline in the catalog. A synthetic package has only { year, synthetic: true }. */
export interface YearSource {
  year: number;
  synthetic?: boolean;
  url?: string;
  filename?: string;
  etag?: string | null;
  last_modified?: string | null;
  retrieved_utc?: string | null;
  file_bytes?: number | null;
  bytes_transferred?: number | null;
  extraction_sha256?: string | null;
  product_version?: unknown;
  software_version?: string | null;
  software_run_time?: string | null;
  update_status?: string | null;
  extraction?: string;
  provider_values_legend?: unknown;
}

export interface CatalogProductV2 extends Omit<CatalogProduct, 'coverage' | 'source'> {
  coverage: CoverageV2;
  sources: YearSource[];
}

export interface CatalogV2 extends Omit<Catalog, 'year' | 'products'> {
  /** ascending */
  years: number[];
  default_year: number;
  products: CatalogProductV2[];
  /** Schema 2.2, optional: the band of the reference years and the count of years at or below the subject year (ADR-0024). Absent in 2.0 and 2.1. */
  compendium?: CompendiumSection;
  /** Schema 2.3, optional: El Niño analog years from the RONI (ADR-0025). Absent in 2.0–2.2. */
  enso?: EnsoSection;
}

// ---------------------------------------------------------------- schema 2.2: compendium of the reference years (ADR-0024)
export interface CompendiumProductRef {
  id: ProductId;
  /** path of the compendium file, listed in the manifest */
  file: string;
  /** the complete years the band is made of, ascending */
  reference_years: number[];
}

/** `catalog.compendium`: available (with the files of each product) or not available (with the reason, in Spanish). */
export interface CompendiumSection {
  status: 'available' | 'not_available' | string;
  variable?: string;
  /** the year that is placed against the reference years */
  subject_year?: number;
  min_reference_years?: number;
  products?: CompendiumProductRef[];
  /** Spanish text written by the engine */
  method?: string;
  /** Spanish text written by the engine */
  note?: string;
}

/** The subject year's regional mean at one dekad and the reference years whose mean was at or below it (listed by year). */
export interface CompendiumSubject {
  date: string;
  mean: number;
  n_le: number;
  years_le: number[];
}

/** One dekad ("MM-DD") of one region: the band of the reference years and where the subject year stands. */
export interface CompendiumRow {
  dekad: string;
  /** reference years with a value at this dekad */
  n: number;
  min: number | null;
  q25: number | null;
  q75: number | null;
  max: number | null;
  /** null where the subject year has no value at this dekad */
  subject: CompendiumSubject | null;
}

export interface CompendiumFile {
  product: ProductId;
  variable: string;
  subject_year: number;
  reference_years: number[];
  quantiles: number[];
  quantile_method: string;
  /** 36 rows per region, in dekad order */
  regions: Record<string, CompendiumRow[]>;
}

// ---------------------------------------------------------------- schema 2.3: ENSO analog years (ADR-0025)
/** A RONI season: a three-letter code ("SON") and the calendar year of its central month. */
export interface EnsoSeasonRef {
  season: string;
  year: number;
}

/** The El Niño episode in progress (it has no end yet), with the window of dekads its line is drawn over. */
export interface EnsoCurrent {
  start: EnsoSeasonRef;
  end: EnsoSeasonRef;
  n_seasons: number;
  peak: number;
  peak_season: EnsoSeasonRef;
  open: boolean;
  /** "2026–27" */
  label: string;
  window: { first_year: number; from: string; to: string };
}

/** The rule the engine applied, as published. */
export interface EnsoRule {
  el_nino_min: number;
  min_seasons: number;
  analog_peak_min: number;
  /** Spanish text written by the engine */
  window?: string;
}

/** `catalog.enso`: available (with the file and the texts the section shows) or not available (with the reason, in Spanish). */
export interface EnsoSection {
  status: 'available' | 'not_available' | string;
  /** Spanish text written by the engine (status not_available) */
  note?: string;
  index?: string;
  provider?: string;
  /** path of `enso/roni.json`, listed in the manifest */
  file?: string;
  source?: { url: string; file: string; sha256: string; bytes: number; last_modified: string | null; retrieved_utc: string; last_season: string };
  licence?: { text: string; url: string };
  latest?: { season: string; year: number; anom: number; text: string };
  current?: EnsoCurrent | null;
  /** labels of the episodes that meet the rule ("1991–92"), oldest first */
  analogs?: string[];
  rule?: EnsoRule;
  /** Spanish texts written by the engine */
  data_class_note?: string;
  limitations?: string[];
  cenaos?: { text: string; url: string };
}

/** One episode that meets the analog rule, with the window of dekads the rainfall line is read over. */
export interface EnsoAnalog {
  label: string;
  peak: number;
  peak_season: EnsoSeasonRef;
  start: EnsoSeasonRef;
  end: EnsoSeasonRef;
  window: { from: string; to: string };
}

/** `enso/roni.json`. The section reads only `analogs` and `current` from it; the seasons and episodes are the engine's record. */
export interface EnsoFile {
  index: string;
  provider: string;
  source: NonNullable<EnsoSection['source']>;
  year_convention?: string;
  rule: EnsoRule;
  seasons: { season: string; year: number; anom: number }[];
  episodes: unknown[];
  current: EnsoCurrent | null;
  analogs: EnsoAnalog[];
}

/** Statistics and per-cell values of every product for ONE year, each file verified against the manifest. */
export interface YearData {
  year: number;
  stats: Record<ProductId, StatsFile>;
  values: Record<ProductId, ValuesFile>;
  /** path -> sha256 as verified against the manifest */
  verified: Record<string, string>;
}

/** What is loaded at start: everything that does not depend on the year, plus the default year. */
export interface LoadedBase {
  manifest: ManifestV2;
  catalog: CatalogV2;
  boundaries: FeatureCollection<BoundaryProps>;
  cells: Record<ProductId, FeatureCollection<CellProps>>;
  outlook: LoadedOutlook | null;
  context: FeatureCollection<ContextProps> | null;
  /** path -> sha256 of the files loaded at start */
  verified: Record<string, string>;
  /** the default year's statistics and values */
  initial: YearData;
}

/** The complete 2.x description kept next to a one-year view: used where the whole record is shown (Sources). */
export interface HistoryInfo {
  manifest: ManifestV2;
  catalog: CatalogV2;
}
