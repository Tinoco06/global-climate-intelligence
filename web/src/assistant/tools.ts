/**
 * Evidence tools for the grounded assistant (ADR-0016).
 * Pure, typed functions over the loaded and verified data package. They never call a network, never
 * combine CHIRPS and ERA5, and every result carries the evidence it came from.
 */
import type {
  Catalog,
  CatalogProduct,
  CatalogRegion,
  Legend,
  LoadedPackage,
  Limitation,
  ProductId,
  StatsRecord,
} from '../types';
import { PRODUCT_IDS } from '../types';
import { statsPath } from '../data/verified';
import { inCommonPeriod } from '../domain/dates';
import { rankDepartments, recordAt } from '../domain/stats';

export interface Evidence {
  product: ProductId | null;
  region: string | null;
  date: string | null;
  file: string;
  sha256: string;
}

export type ToolErrorCode =
  | 'unknown_product'
  | 'unknown_region'
  | 'date_not_available'
  | 'date_not_in_common_period';

export type ToolResult<T> =
  | { ok: true; tool: ToolName; data: T; evidence: Evidence[] }
  | { ok: false; tool: ToolName; error: { code: ToolErrorCode; message: string }; evidence: Evidence[] };

export type ToolName =
  | 'get_catalog'
  | 'list_regions'
  | 'get_region_stats'
  | 'get_region_timeseries'
  | 'compare_products'
  | 'rank_regions'
  | 'explain_indicator'
  | 'get_limitations';

export const TOOL_NAMES: readonly ToolName[] = [
  'get_catalog',
  'list_regions',
  'get_region_stats',
  'get_region_timeseries',
  'compare_products',
  'rank_regions',
  'explain_indicator',
  'get_limitations',
] as const;

function fileEvidence(
  pkg: LoadedPackage,
  file: string,
  ctx: { product?: ProductId | null; region?: string | null; date?: string | null } = {},
): Evidence {
  const fromManifest = pkg.manifest.files.find((f) => f.path === file)?.sha256;
  return {
    product: ctx.product ?? null,
    region: ctx.region ?? null,
    date: ctx.date ?? null,
    file,
    sha256: pkg.verified[file] ?? fromManifest ?? '',
  };
}

/** The statistics file the tool read: the year's own file of a 2.x package, the single file of a one-year package. */
function statsFile(pkg: LoadedPackage, product: ProductId): string {
  return pkg.history ? statsPath(product, pkg.catalog.year) : `stats/${product}.json`;
}

function fail(tool: ToolName, code: ToolErrorCode, message: string): ToolResult<never> {
  return { ok: false, tool, error: { code, message }, evidence: [] };
}

function findRegion(catalog: Catalog, id: string): CatalogRegion | undefined {
  return catalog.regions.find((r) => r.id === id);
}

function isProduct(id: string): id is ProductId {
  return (PRODUCT_IDS as readonly string[]).includes(id);
}

// ---------------------------------------------------------------- get_catalog

export interface CatalogSummary {
  package_id: string;
  synthetic: boolean;
  year: number;
  data_class_note: string;
  method: Catalog['method'];
  products: {
    id: ProductId;
    title: string;
    first: string;
    last: string;
    available_dekads: number;
    expected_dekads_per_year: number;
    coverage_status: string;
  }[];
  common_period: Catalog['common_period'];
  outlook: Catalog['outlook'];
  legend: Pick<Legend, 'units' | 'interval_convention'>;
}

export function get_catalog(pkg: LoadedPackage): ToolResult<CatalogSummary> {
  const c = pkg.catalog;
  return {
    ok: true,
    tool: 'get_catalog',
    data: {
      package_id: c.package_id,
      synthetic: c.synthetic,
      year: c.year,
      data_class_note: c.data_class_note,
      method: c.method,
      products: c.products.map((p) => ({
        id: p.id,
        title: p.title,
        first: p.coverage.first,
        last: p.coverage.last,
        available_dekads: p.coverage.available_dekads,
        expected_dekads_per_year: p.coverage.expected_dekads_per_year,
        coverage_status: p.coverage.status,
      })),
      common_period: c.common_period,
      outlook: c.outlook,
      legend: { units: c.legend.units, interval_convention: c.legend.interval_convention },
    },
    evidence: [fileEvidence(pkg, 'catalog.json')],
  };
}

// --------------------------------------------------------------- list_regions

export function list_regions(pkg: LoadedPackage): ToolResult<{ regions: CatalogRegion[] }> {
  return {
    ok: true,
    tool: 'list_regions',
    data: { regions: pkg.catalog.regions },
    evidence: [fileEvidence(pkg, 'catalog.json')],
  };
}

// ------------------------------------------------------------ get_region_stats

export interface RegionStatsData {
  product: ProductId;
  region: CatalogRegion;
  date: string;
  record: StatsRecord | null;
  coarse: boolean;
  full_cell_equivalents: number;
  method: { id: string; status: string; description: string };
  units: string;
}

export function get_region_stats(
  pkg: LoadedPackage,
  product: string,
  regionId: string,
  date: string,
): ToolResult<RegionStatsData> {
  const tool: ToolName = 'get_region_stats';
  if (!isProduct(product)) return fail(tool, 'unknown_product', `Producto desconocido: ${product}`);
  const region = findRegion(pkg.catalog, regionId);
  if (!region) return fail(tool, 'unknown_region', `Región desconocida: ${regionId}`);
  const stats = pkg.stats[product];
  const rr = recordAt(stats, regionId, date);
  if (!rr.dateAvailable || !rr.region) {
    return fail(tool, 'date_not_available', `El producto ${product} no tiene datos para ${date}.`);
  }
  return {
    ok: true,
    tool,
    data: {
      product,
      region,
      date,
      record: rr.record,
      coarse: rr.region.coarse,
      full_cell_equivalents: rr.region.full_cell_equivalents,
      method: {
        id: pkg.catalog.method.id,
        status: pkg.catalog.method.status,
        description: pkg.catalog.method.description,
      },
      units: pkg.catalog.legend.units,
    },
    evidence: [fileEvidence(pkg, statsFile(pkg, product), { product, region: regionId, date })],
  };
}

// ------------------------------------------------------- get_region_timeseries

export interface TimeseriesData {
  product: ProductId;
  region: CatalogRegion;
  coverage: string;
  points: { date: string; mean: number | null; valid_area_fraction: number | null }[];
}

export function get_region_timeseries(
  pkg: LoadedPackage,
  product: string,
  regionId: string,
): ToolResult<TimeseriesData> {
  const tool: ToolName = 'get_region_timeseries';
  if (!isProduct(product)) return fail(tool, 'unknown_product', `Producto desconocido: ${product}`);
  const region = findRegion(pkg.catalog, regionId);
  const sr = pkg.stats[product].regions[regionId];
  if (!region || !sr) return fail(tool, 'unknown_region', `Región desconocida: ${regionId}`);
  const cat = pkg.catalog.products.find((p) => p.id === product);
  return {
    ok: true,
    tool,
    data: {
      product,
      region,
      coverage: cat ? `${cat.coverage.status}: ${cat.coverage.first} a ${cat.coverage.last}` : 'desconocida',
      points: pkg.stats[product].dates.map((date, i) => ({
        date,
        mean: sr.records[i]?.mean ?? null,
        valid_area_fraction: sr.records[i]?.valid_area_fraction ?? null,
      })),
    },
    evidence: [fileEvidence(pkg, statsFile(pkg, product), { product, region: regionId })],
  };
}

// ----------------------------------------------------------- compare_products

export interface ComparisonSide {
  product: ProductId;
  record: StatsRecord | null;
  coarse: boolean;
  full_cell_equivalents: number;
}

export interface CompareData {
  region: CatalogRegion;
  date: string;
  /** Two separate values. They are never averaged, differenced or merged. */
  spc03: ComparisonSide;
  spa03: ComparisonSide;
  independence_note: string;
}

export function compare_products(pkg: LoadedPackage, regionId: string, date: string): ToolResult<CompareData> {
  const tool: ToolName = 'compare_products';
  const region = findRegion(pkg.catalog, regionId);
  if (!region) return fail(tool, 'unknown_region', `Región desconocida: ${regionId}`);
  if (!inCommonPeriod(pkg.catalog, date)) {
    return fail(tool, 'date_not_in_common_period', `${date} está fuera del periodo común de ambos productos.`);
  }
  const side = (p: ProductId): ComparisonSide => {
    const rr = recordAt(pkg.stats[p], regionId, date);
    return {
      product: p,
      record: rr.record,
      coarse: rr.region?.coarse ?? false,
      full_cell_equivalents: rr.region?.full_cell_equivalents ?? 0,
    };
  };
  const note = pkg.catalog.limitations.find((l) => l.id === 'products_not_independent')?.text ?? '';
  return {
    ok: true,
    tool,
    data: { region, date, spc03: side('spc03'), spa03: side('spa03'), independence_note: note },
    evidence: PRODUCT_IDS.map((p) => fileEvidence(pkg, statsFile(pkg, p), { product: p, region: regionId, date })),
  };
}

// ---------------------------------------------------------------- rank_regions

export interface RankData {
  product: ProductId;
  date: string;
  criterion: string;
  rows: { rank: number; region: CatalogRegion; share_le_minus1: number | null; coarse: boolean }[];
}

export function rank_regions(pkg: LoadedPackage, product: string, date: string): ToolResult<RankData> {
  const tool: ToolName = 'rank_regions';
  if (!isProduct(product)) return fail(tool, 'unknown_product', `Producto desconocido: ${product}`);
  if (!pkg.stats[product].dates.includes(date)) {
    return fail(tool, 'date_not_available', `El producto ${product} no tiene datos para ${date}.`);
  }
  const rows = rankDepartments(pkg.catalog, pkg.stats[product], date).map((r, i) => ({
    rank: i + 1,
    region: r.region,
    share_le_minus1: r.share,
    coarse: r.coarse,
  }));
  return {
    ok: true,
    tool,
    data: { product, date, criterion: 'Fracción del área válida con SPI-3 ≤ −1 (departamentos)', rows },
    evidence: [fileEvidence(pkg, statsFile(pkg, product), { product, date })],
  };
}

// ------------------------------------------------------------ explain_indicator

export interface IndicatorData {
  product: CatalogProduct;
  limitation_texts: Limitation[];
  legend_classes: Legend['classes'];
  method: Catalog['method'];
}

export function explain_indicator(pkg: LoadedPackage, product: string): ToolResult<IndicatorData> {
  const tool: ToolName = 'explain_indicator';
  if (!isProduct(product)) return fail(tool, 'unknown_product', `Producto desconocido: ${product}`);
  const p = pkg.catalog.products.find((x) => x.id === product);
  if (!p) return fail(tool, 'unknown_product', `Producto desconocido: ${product}`);
  return {
    ok: true,
    tool,
    data: {
      product: p,
      limitation_texts: pkg.catalog.limitations.filter((l) => p.limitations.includes(l.id)),
      legend_classes: pkg.catalog.legend.classes,
      method: pkg.catalog.method,
    },
    evidence: [fileEvidence(pkg, 'catalog.json', { product })],
  };
}

// -------------------------------------------------------------- get_limitations

export function get_limitations(pkg: LoadedPackage): ToolResult<{ limitations: Limitation[] }> {
  return {
    ok: true,
    tool: 'get_limitations',
    data: { limitations: pkg.catalog.limitations },
    evidence: [fileEvidence(pkg, 'catalog.json')],
  };
}

// -------------------------------------------------------------------- dispatcher

export interface ToolCall {
  tool: ToolName;
  product?: string;
  region?: string;
  date?: string;
}

export type AnyToolResult = ToolResult<unknown>;

export function runTool(pkg: LoadedPackage, call: ToolCall): AnyToolResult {
  const product = call.product ?? '';
  const region = call.region ?? '';
  const date = call.date ?? '';
  switch (call.tool) {
    case 'get_catalog':
      return get_catalog(pkg);
    case 'list_regions':
      return list_regions(pkg);
    case 'get_region_stats':
      return get_region_stats(pkg, product, region, date);
    case 'get_region_timeseries':
      return get_region_timeseries(pkg, product, region);
    case 'compare_products':
      return compare_products(pkg, region, date);
    case 'rank_regions':
      return rank_regions(pkg, product, date);
    case 'explain_indicator':
      return explain_indicator(pkg, product);
    case 'get_limitations':
      return get_limitations(pkg);
  }
}
