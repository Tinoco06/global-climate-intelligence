/**
 * The year view: the 2.x multi-year package cut down to ONE year, in the shape the interface has always read
 * (a 1.2 LoadedPackage). Explorar, Riesgos, Corredor Seco, Comparar fuentes, the timeline, the charts and the
 * assistant receive one year and stay as they are (design 2026-12-17 §4.2). Pure: nothing of the input is changed,
 * nothing is computed between years, and a year is never filled in where the package has a gap.
 */
import type {
  Catalog,
  CatalogProduct,
  CatalogProductV2,
  LoadedBase,
  LoadedPackage,
  Manifest,
  ManifestV2,
  ProductId,
  ProductSource,
  YearCoverage,
  YearData,
  YearSource,
} from '../types';

/** Dekads in a calendar year (days 1, 11 and 21 of each month). */
export const DEKADS_PER_YEAR = 36;

const inYear = (year: number) => (d: string) => d.startsWith(`${year}-`);

function coverageOf(p: CatalogProductV2, year: number): YearCoverage {
  const c = p.coverage.years.find((y) => y.year === year);
  if (!c) throw new Error(`${p.id}: el catálogo no tiene la cobertura del año ${year}.`);
  return c;
}

/** The year's source record under the field names the views have always read. */
function sourceOf(p: CatalogProductV2, year: number): ProductSource {
  const s: YearSource | undefined = p.sources.find((x) => x.year === year);
  if (!s) throw new Error(`${p.id}: el catálogo no tiene la procedencia del año ${year}.`);
  const out: ProductSource = { synthetic: s.synthetic === true };
  if (s.url !== undefined) out.url = s.url;
  if (s.filename !== undefined) out.filename = s.filename;
  if (s.etag !== undefined) out.etag = s.etag;
  if (s.last_modified !== undefined) out.last_modified = s.last_modified;
  if (s.retrieved_utc !== undefined) out.retrieved_utc = s.retrieved_utc;
  if (s.file_bytes !== undefined) out.file_bytes = s.file_bytes;
  if (s.bytes_transferred !== undefined) out.bytes_transferred = s.bytes_transferred;
  if (s.product_version !== undefined) out.product_version = s.product_version;
  if (s.extraction !== undefined) out.extraction = s.extraction;
  if (s.provider_values_legend !== undefined) out.provider_values_legend = s.provider_values_legend;
  return out;
}

function productOfYear(p: CatalogProductV2, year: number): CatalogProduct {
  const dates = p.temporal.dates.filter(inYear(year));
  const yc = coverageOf(p, year);
  const { coverage: _coverage, sources: _sources, ...rest } = p;
  void _coverage;
  void _sources;
  return {
    ...rest,
    temporal: { ...p.temporal, dates },
    coverage: {
      // partial only when this year is not complete
      status: yc.status === 'complete' ? 'complete' : 'partial',
      first: dates[0] ?? '',
      last: dates[dates.length - 1] ?? '',
      available_dekads: dates.length,
      expected_dekads_per_year: DEKADS_PER_YEAR,
    },
    source: sourceOf(p, year),
  };
}

function manifestOfYear(m: ManifestV2, year: number, products: CatalogProduct[]): Manifest {
  const byId = new Map(products.map((p) => [p.id, p]));
  const prod = (id: ProductId) => {
    const p = byId.get(id);
    return {
      coverage_status: p?.coverage.status ?? 'partial',
      first_date: p?.coverage.first ?? '',
      last_date: p?.coverage.last ?? '',
      available_dekads: p?.coverage.available_dekads ?? 0,
      expected_dekads_per_year: DEKADS_PER_YEAR,
    };
  };
  return {
    schema_version: m.schema_version,
    package_id: m.package_id,
    engine_version: m.engine_version,
    created_utc: m.created_utc,
    synthetic: m.synthetic,
    year,
    products: { spc03: prod('spc03'), spa03: prod('spa03') },
    inputs: m.inputs.filter((i) => i.year === year).map((i) => ({ product: i.product, sha256: i.sha256 })),
    // every file of the package: the assistant's evidence looks files up here
    files: m.files,
  };
}

export function yearView(base: LoadedBase, data: YearData): LoadedPackage {
  const { catalog: c, manifest: m } = base;
  const year = data.year;
  if (!c.years.includes(year)) throw new Error(`El año ${year} no está en el catálogo.`);
  const products = c.products.map((p) => productOfYear(p, year));
  const { years: _years, default_year: _default, products: _products, common_period: cp, ...rest } = c;
  void _years;
  void _default;
  void _products;
  const dates = cp.dates.filter(inYear(year));
  const catalog: Catalog = {
    ...rest,
    year,
    products,
    common_period: { dates, first: dates[0] ?? '', last: dates[dates.length - 1] ?? '' },
  };
  return {
    history: { manifest: m, catalog: c },
    manifest: manifestOfYear(m, year, products),
    catalog,
    boundaries: base.boundaries,
    cells: base.cells,
    stats: data.stats,
    values: data.values,
    outlook: base.outlook,
    context: base.context,
    verified: { ...base.verified, ...data.verified },
  };
}

/** True when the year shown is not a complete one for at least one source (the chart titles then say "(parcial)"). */
export function isPartialYear(catalog: Pick<Catalog, 'products'>): boolean {
  return catalog.products.some((p) => p.coverage.status !== 'complete');
}

