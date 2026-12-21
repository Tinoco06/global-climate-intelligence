/** Tiny inline package for unit tests. Not a copy of any real or synthetic generated data. */
import type {
  BoundaryProps,
  Catalog,
  CatalogProductV2,
  CatalogV2,
  CellProps,
  CompendiumFile,
  CompendiumRow,
  EnsoAnalog,
  EnsoFile,
  EnsoSection,
  FeatureCollection,
  LoadedBase,
  LoadedOutlook,
  LoadedPackage,
  Manifest,
  ManifestV2,
  OutlookFile,
  OutlookSection,
  OutlookSeason,
  OutlookSourceId,
  OutlookSourceRef,
  OutlookVar,
  ProductId,
  StatsFile,
  StatsRecord,
  ValuesFile,
  YearData,
  YearSource,
} from '../types';
import { sha256Hex } from '../data/integrity';
import { yearSlots } from '../domain/dates';

export const LEGEND: Catalog['legend'] = {
  units: 'adimensional (desviaciones estándar)',
  interval_convention: 'v ≤ −2 | −2 < v ≤ −1.5 | −1.5 < v ≤ −1 | −1 < v < 1 | 1 ≤ v < 1.5 | 1.5 ≤ v < 2 | v ≥ 2',
  source: 'test',
  groups: { drier: 'Más seco de lo normal', near_normal: 'Cerca de lo normal', wetter: 'Más húmedo de lo normal' },
  classes: [
    { id: 'dry_3', min: null, max: -2, label: '≤ −2', group: 'drier', color: '#8c2d04', min_inclusive: false, max_inclusive: true },
    { id: 'dry_2', min: -2, max: -1.5, label: '−2 a −1.5', group: 'drier', color: '#d95f0e', min_inclusive: false, max_inclusive: true },
    { id: 'dry_1', min: -1.5, max: -1, label: '−1.5 a −1', group: 'drier', color: '#fdae6b', min_inclusive: false, max_inclusive: true },
    { id: 'normal', min: -1, max: 1, label: '−1 a 1', group: 'near_normal', color: '#f2f0e6', min_inclusive: false, max_inclusive: false },
    { id: 'wet_1', min: 1, max: 1.5, label: '1 a 1.5', group: 'wetter', color: '#9ecae1', min_inclusive: true, max_inclusive: false },
    { id: 'wet_2', min: 1.5, max: 2, label: '1.5 a 2', group: 'wetter', color: '#4292c6', min_inclusive: true, max_inclusive: false },
    { id: 'wet_3', min: 2, max: null, label: '≥ 2', group: 'wetter', color: '#08519c', min_inclusive: true, max_inclusive: false },
  ],
  no_data_color: '#b8b8b8',
};

const CHIRPS_DATES = ['2026-01-01', '2026-01-11', '2026-01-21'];
const ERA5_DATES = ['2026-01-01', '2026-01-11', '2026-01-21', '2026-02-01'];

function product(id: ProductId, dates: string[]): Catalog['products'][number] {
  return {
    id,
    short_name: id === 'spc03' ? '[SINTÉTICO] SPI-3 CHIRPS' : '[SINTÉTICO] SPI-3 ERA5',
    title: `Test ${id}`,
    provider: 'Test provider',
    source_dataset: 'Test dataset',
    indicator: 'SPI-3',
    units: 'adimensional',
    data_class: 'historical_indicator',
    grid: { resolution_deg: id === 'spc03' ? 0.05 : 0.25, n_cells_published: 2, sea_mask: id === 'spc03' },
    temporal: { step: 'dekad', dates },
    baseline: { value: '1991-2020', source: 'test' },
    coverage: {
      status: 'partial',
      first: dates[0] as string,
      last: dates[dates.length - 1] as string,
      available_dekads: dates.length,
      expected_dekads_per_year: 36,
    },
    limitations: ['partial_history', 'no_forecast'],
    source: { synthetic: true, note: 'test' },
    licence: null,
  };
}

export const CATALOG: Catalog = {
  schema_version: '1.0.0',
  package_id: 'tiny-test',
  synthetic: true,
  year: 2026,
  data_class_note: 'test',
  method: { id: 'm3', status: 'provisional', decision: 'DEC-05', description: 'test method' },
  legend: LEGEND,
  boundaries: { dataset: 'Natural Earth', version: '5.1.1', scale: '1:10m', licence: 'PD', official: false, note: 'n', sources: [] },
  regions: [
    { id: 'HN', name: 'Honduras', level: 'country', demo: false, area_km2: 1000 },
    { id: 'HN-AT', name: 'Atlántida', level: 'department', demo: false, area_km2: 100 },
    { id: 'HN-CH', name: 'Choluteca', level: 'department', demo: true, area_km2: 200 },
    { id: 'HN-VA', name: 'Valle', level: 'department', demo: true, area_km2: 50 },
  ],
  products: [product('spc03', CHIRPS_DATES), product('spa03', ERA5_DATES)],
  common_period: { dates: CHIRPS_DATES, first: CHIRPS_DATES[0] as string, last: CHIRPS_DATES[2] as string },
  limitations: [
    { id: 'partial_history', text: 'Solo 2026 parcial.' },
    { id: 'no_forecast', text: 'No son pronósticos.' },
    { id: 'products_not_independent', text: 'CHIRPS v3 incorpora información de ERA5.' },
  ],
  display_rounding: 0.001,
  outlook: { status: 'not_available', note: 'n' },
};

function rec(date: string, mean: number | null, share1: number | null, valid = 1): StatsRecord {
  return {
    date,
    mean,
    min: mean === null ? null : mean - 0.3,
    max: mean === null ? null : mean + 0.3,
    share_le_minus1: share1,
    share_le_minus2: share1 === null ? null : share1 / 2,
    class_shares: mean === null ? null : [0, 0, share1 ?? 0, 1 - (share1 ?? 0), 0, 0, 0],
    valid_area_fraction: valid,
    valid_area_km2: valid * 100,
  };
}

function statsFor(id: ProductId, dates: string[], offset: number): StatsFile {
  const row = (mean: number, share: number) => dates.map((d, i) => rec(d, mean + i * 0.1 + offset, share));
  return {
    product: id,
    method: 'm3',
    dates,
    regions: {
      HN: { full_cell_equivalents: 40, n_cells_touched: 50, coarse: false, records: row(-0.5, 0.2) },
      'HN-AT': { full_cell_equivalents: 10, n_cells_touched: 12, coarse: false, records: row(0.4, 0.0) },
      'HN-CH': { full_cell_equivalents: 8, n_cells_touched: 10, coarse: false, records: row(-1.4, 0.9) },
      // Valle: coarse, with a missing record (null) at the second date
      'HN-VA': {
        full_cell_equivalents: 2.1,
        n_cells_touched: 4,
        coarse: true,
        records: dates.map((d, i) => (i === 1 ? null : rec(d, -1.1 + offset, 0.6))),
      },
    },
  };
}

function cells(): FeatureCollection<CellProps> {
  const mk = (id: number, lon: number): FeatureCollection<CellProps>['features'][number] => ({
    type: 'Feature',
    id,
    properties: { cell_id: id, inside_fraction: 1, lon, lat: 14 },
    geometry: { type: 'Polygon', coordinates: [[[lon - 0.1, 13.9], [lon + 0.1, 13.9], [lon + 0.1, 14.1], [lon - 0.1, 14.1], [lon - 0.1, 13.9]]] },
  });
  return { type: 'FeatureCollection', features: [mk(0, -87), mk(1, -86.8)] };
}

function valuesFor(id: ProductId, dates: string[]): ValuesFile {
  return {
    product: id,
    year: 2026,
    dates,
    cell_ids: [0, 1],
    rounding: 0.001,
    values: dates.map((_, i) => [i === 1 ? null : -2, 1.5]),
    // engine classes (from unrounded values): -2 -> dry_3 (0), 1.5 -> wet_2 (5), null -> null
    classes: dates.map((_, i) => [i === 1 ? null : 0, 5]),
  };
}

const BOUNDARIES: FeatureCollection<BoundaryProps> = {
  type: 'FeatureCollection',
  features: [
    { type: 'Feature', id: 0, properties: { id: 'HN', name: 'Honduras', level: 'country', area_km2: 1000, demo: false }, geometry: { type: 'Polygon', coordinates: [[[-88, 13], [-86, 13], [-86, 15], [-88, 15], [-88, 13]]] } },
  ],
};

export type RawFiles = Record<string, string>;

/** JSON text of every file of the tiny package (before checksumming). */
export function rawFiles(): RawFiles {
  return {
    'catalog.json': JSON.stringify(CATALOG),
    'boundaries.geojson': JSON.stringify(BOUNDARIES),
    'cells/spc03.geojson': JSON.stringify(cells()),
    'cells/spa03.geojson': JSON.stringify(cells()),
    'stats/spc03.json': JSON.stringify(statsFor('spc03', CHIRPS_DATES, 0)),
    'stats/spa03.json': JSON.stringify(statsFor('spa03', ERA5_DATES, 0.05)),
    'values/spc03_2026.json': JSON.stringify(valuesFor('spc03', CHIRPS_DATES)),
    'values/spa03_2026.json': JSON.stringify(valuesFor('spa03', ERA5_DATES)),
  };
}

export async function buildManifest(files: RawFiles): Promise<Manifest> {
  const enc = new TextEncoder();
  const list = await Promise.all(
    Object.entries(files).map(async ([path, text]) => {
      const bytes = enc.encode(text);
      return { path, sha256: await sha256Hex(bytes), bytes: bytes.byteLength };
    }),
  );
  const mp = (dates: string[]) => ({
    coverage_status: 'partial',
    first_date: dates[0] as string,
    last_date: dates[dates.length - 1] as string,
    available_dekads: dates.length,
    expected_dekads_per_year: 36,
  });
  return {
    schema_version: '1.0.0',
    package_id: 'tiny-test',
    engine_version: 't',
    created_utc: '2026-01-01T00:00:00Z',
    synthetic: true,
    year: 2026,
    products: { spc03: mp(CHIRPS_DATES), spa03: mp(ERA5_DATES) },
    inputs: [],
    files: list,
  };
}

export async function tinyPackage(): Promise<LoadedPackage> {
  const files = rawFiles();
  const manifest = await buildManifest(files);
  const verified = Object.fromEntries(manifest.files.map((f) => [f.path, f.sha256]));
  const parse = <T,>(p: string) => JSON.parse(files[p] as string) as T;
  return {
    manifest,
    catalog: CATALOG,
    boundaries: BOUNDARIES,
    cells: { spc03: parse('cells/spc03.geojson'), spa03: parse('cells/spa03.geojson') },
    stats: { spc03: parse('stats/spc03.json'), spa03: parse('stats/spa03.json') },
    values: { spc03: parse('values/spc03_2026.json'), spa03: parse('values/spa03_2026.json') },
    outlook: null,
    context: null,
    verified,
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Schema 2.x (multi-year package, ADR-0015 amendment 2026-12-19). Two years: 2025 complete (36 dekads) and 2026
// year_to_date (CHIRPS to 21 January, ERA5 to 1 February). Invented values for tests; not real or synthetic data.
// ---------------------------------------------------------------------------------------------------------------

export const YEARS_V2: number[] = [2025, 2026];
export const DEFAULT_YEAR_V2 = 2026;

/** Dates each product has in each year. */
export const DATES_V2: Record<ProductId, Record<number, string[]>> = {
  spc03: { 2025: yearSlots(2025), 2026: CHIRPS_DATES },
  spa03: { 2025: yearSlots(2025), 2026: ERA5_DATES },
};
const allDates = (p: ProductId) => YEARS_V2.flatMap((y) => DATES_V2[p][y] as string[]);

function sourceV2(p: ProductId, year: number, last: boolean): YearSource {
  const file = p === 'spc03' ? `spi-chirps_${year}.nc` : `spi-era5_${year}.nc`;
  return {
    year,
    url: `https://example.test/${file}`,
    filename: file,
    etag: `"etag-${p}-${year}"`,
    last_modified: `${year + (last ? 0 : 1)}-01-05T00:00:00Z`,
    retrieved_utc: '2026-12-19T10:00:00Z',
    file_bytes: 1000 + year,
    bytes_transferred: 1000 + year,
    extraction_sha256: `${p}${year}`.padEnd(64, '0'),
    product_version: '1.0',
    software_version: last ? '2.0' : '1.9',
    software_run_time: `${year}-12-31T00:00:00Z`,
    update_status: last ? 'downloaded' : 'unchanged',
    extraction: 'test extraction',
    provider_values_legend: null,
  };
}

function productV2(id: ProductId): CatalogProductV2 {
  const dates = allDates(id);
  const years = YEARS_V2.map((y) => {
    const n = (DATES_V2[id][y] as string[]).length;
    return { year: y, available: n, expected: n, status: n === 36 ? ('complete' as const) : ('year_to_date' as const) };
  });
  const { coverage: _c, source: _s, ...rest } = product(id, dates);
  void _c;
  void _s;
  return {
    ...rest,
    coverage: {
      status: 'complete',
      first: dates[0] as string,
      last: dates[dates.length - 1] as string,
      available_dekads: dates.length,
      expected_dekads: dates.length,
      missing_dates: [],
      years,
    },
    sources: YEARS_V2.map((y) => sourceV2(id, y, y === DEFAULT_YEAR_V2)),
    limitations: ['no_forecast'],
  };
}

const COMMON_V2 = allDates('spc03').filter((d) => allDates('spa03').includes(d));

export const CATALOG_V2: CatalogV2 = (() => {
  const { year: _y, products: _p, common_period: _cp, ...rest } = CATALOG;
  void _y;
  void _p;
  void _cp;
  return {
    ...rest,
    schema_version: '2.0.0',
    package_id: 'tiny-test-2',
    synthetic: false,
    years: YEARS_V2,
    default_year: DEFAULT_YEAR_V2,
    products: [productV2('spc03'), productV2('spa03')],
    common_period: { dates: COMMON_V2, first: COMMON_V2[0] as string, last: COMMON_V2[COMMON_V2.length - 1] as string },
    limitations: [
      { id: 'coverage', text: 'Periodo cubierto: 2025 a 2026.' },
      { id: 'no_forecast', text: 'No son pronósticos.' },
      { id: 'no_cross_year_statistics', text: 'No se calculan estadísticas entre años.' },
    ],
  };
})();

function valuesForYear(id: ProductId, year: number): ValuesFile {
  return { ...valuesFor(id, DATES_V2[id][year] as string[]), year };
}

function statsForYear(id: ProductId, year: number): StatsFile {
  return { ...statsFor(id, DATES_V2[id][year] as string[], id === 'spc03' ? 0 : 0.05), year };
}

/** JSON text of every file of the tiny 2.x package (before checksumming). */
export function rawFilesV2(): RawFiles {
  const out: RawFiles = {
    'catalog.json': JSON.stringify(CATALOG_V2),
    'boundaries.geojson': JSON.stringify(BOUNDARIES),
    'cells/spc03.geojson': JSON.stringify(cells()),
    'cells/spa03.geojson': JSON.stringify(cells()),
  };
  for (const y of YEARS_V2) {
    for (const p of ['spc03', 'spa03'] as const) {
      out[`stats/${p}_${y}.json`] = JSON.stringify(statsForYear(p, y));
      out[`values/${p}_${y}.json`] = JSON.stringify(valuesForYear(p, y));
    }
  }
  return out;
}

export async function buildManifestV2(files: RawFiles): Promise<ManifestV2> {
  const enc = new TextEncoder();
  const list = await Promise.all(
    Object.entries(files).map(async ([path, text]) => {
      const bytes = enc.encode(text);
      return { path, sha256: await sha256Hex(bytes), bytes: bytes.byteLength };
    }),
  );
  const mp = (id: ProductId) => {
    const dates = allDates(id);
    return {
      coverage_status: 'complete',
      first_date: dates[0] as string,
      last_date: dates[dates.length - 1] as string,
      available_dekads: dates.length,
      expected_dekads: dates.length,
      missing_dates: [],
    };
  };
  return {
    schema_version: '2.0.0',
    package_id: 'tiny-test-2',
    engine_version: 't',
    created_utc: '2026-12-19T00:00:00Z',
    synthetic: false,
    years: YEARS_V2,
    default_year: DEFAULT_YEAR_V2,
    products: { spc03: mp('spc03'), spa03: mp('spa03') },
    inputs: YEARS_V2.flatMap((y) => (['spc03', 'spa03'] as const).map((p) => ({ product: p, year: y, sha256: `${p}${y}`.padEnd(64, '0'), etag: `"etag-${p}-${y}"` }))),
    files: list,
  };
}

/** The 2.x package as loaded at start: everything but the other years' files. */
export async function tinyBase(): Promise<LoadedBase> {
  const files = rawFilesV2();
  const manifest = await buildManifestV2(files);
  const parse = <T,>(p: string) => JSON.parse(files[p] as string) as T;
  const verified = Object.fromEntries(manifest.files.filter((f) => !/_\d{4}\.json$/.test(f.path) || /_2026\.json$/.test(f.path)).map((f) => [f.path, f.sha256]));
  return {
    manifest,
    catalog: CATALOG_V2,
    boundaries: BOUNDARIES,
    cells: { spc03: parse('cells/spc03.geojson'), spa03: parse('cells/spa03.geojson') },
    outlook: null,
    context: null,
    verified,
    initial: await tinyYear(DEFAULT_YEAR_V2),
  };
}

/** One year's statistics and values of both products, as the year store hands them out. */
export async function tinyYear(year: number): Promise<YearData> {
  const files = rawFilesV2();
  const manifest = await buildManifestV2(files);
  const parse = <T,>(p: string) => JSON.parse(files[p] as string) as T;
  const sha = (p: string) => manifest.files.find((f) => f.path === p)?.sha256 as string;
  const paths = (['spc03', 'spa03'] as const).flatMap((p) => [`stats/${p}_${year}.json`, `values/${p}_${year}.json`]);
  return {
    year,
    stats: { spc03: parse(`stats/spc03_${year}.json`), spa03: parse(`stats/spa03_${year}.json`) },
    values: { spc03: parse(`values/spc03_${year}.json`), spa03: parse(`values/spa03_${year}.json`) },
    verified: Object.fromEntries(paths.map((p) => [p, sha(p)])),
  };
}

// ---------------------------------------------------------------------------------------------------------------
// Seasonal outlook (schema 2.1: several seasons; schema 2.0: one). Invented probabilities for tests; not a forecast.
// Three seasons: 2027-01 (both sources), 2027-02 (both, flagged for the El Niño predictability note), 2027-03 (NMME only).
// ---------------------------------------------------------------------------------------------------------------

export const OUTLOOK_SEASONS: OutlookSeason[] = [
  { target: '2027-01', lead_months: 1, valid: { from: '2027-01', to: '2027-03', label: 'enero–marzo de 2027' }, sources: ['iri', 'nmme'] },
  { target: '2027-02', lead_months: 2, valid: { from: '2027-02', to: '2027-04', label: 'febrero–abril de 2027' }, sources: ['iri', 'nmme'], predictability_note: true },
  { target: '2027-03', lead_months: 3, valid: { from: '2027-03', to: '2027-05', label: 'marzo–mayo de 2027' }, sources: ['nmme'] },
];

const OUTLOOK_META = (id: string) => ({
  name: `Fuente ${id}`,
  plain: id,
  dataset: `dataset ${id}`,
  method: `método ${id}`,
  calibration: `calibración ${id}`,
  reference: '1991–2020',
  resolution: '1°',
  licence: 'abierta',
  lead_note: `Nota de plazo de ${id} para todos los trimestres.`,
  limitations: [`Limitación de ${id}.`],
});

/** "below" probability of a source's forecast in the tiny files: different for every source, variable and season. */
export function outlookBelow(source: OutlookSourceId, variable: OutlookVar, target: string): number {
  const t = Number(target.slice(5, 7)); // 1, 2, 3
  return (source === 'iri' ? 40 : 50) + (variable === 'temp' ? 0 : 3) + t * 2;
}

export function outlookFile(source: OutlookSourceId, variable: OutlookVar, target: string | null, lead: number | null): OutlookFile {
  const below = outlookBelow(source, variable, target ?? '2027-01');
  const normal = 30;
  const above = 100 - below - normal;
  const probs = { below, normal, above, dominant: 'below' as const };
  return {
    source,
    variable,
    ...(target ? { target } : {}),
    ...(lead !== null ? { lead_months: lead } : {}),
    cells: [{ id: 0, lon: -87, lat: 14, inside_fraction: 1, ...probs }],
    regions: {
      HN: { ...probs, full_cell_equivalents: 4, n_cells: 5, coarse: false, covered_fraction: 1 },
      'HN-AT': { ...probs, full_cell_equivalents: 1, n_cells: 2, coarse: false, covered_fraction: 1 },
    },
  };
}

const olRef = (source: OutlookSourceId, variable: OutlookVar, target: string | null, lead: number | null): OutlookSourceRef => ({
  source,
  variable,
  ...(target ? { target } : {}),
  ...(lead !== null ? { lead_months: lead } : {}),
  file: target ? `outlook/${source}_${variable}_${target}.json` : `outlook/${source}_${variable}.json`,
  url: `https://example.test/${source}/${variable}`,
  original_sha256: `${source}${variable}${target ?? ''}`.replace(/[^a-z0-9]/g, '').padEnd(64, '0'),
  published: '2026-12-15',
  retrieved_utc: '2026-12-17T06:00:00Z',
});

const OL_SECTION_COMMON = {
  status: 'available',
  data_class: 'seasonal_forecast_probabilistic',
  issue: '2026-12',
  categories: { below: 'Por debajo de lo normal', normal: 'Cerca de lo normal', above: 'Por encima de lo normal' },
  dominant_bins: [40, 50, 60, 70],
  region_method: 'Promedio ponderado por área.',
  source_meta: { iri: OUTLOOK_META('iri'), nmme: OUTLOOK_META('nmme') },
};

/** The `catalog.outlook` of a 2.1 package: three seasons and the section texts. */
export function outlookSection21(): OutlookSection {
  const sources: OutlookSourceRef[] = OUTLOOK_SEASONS.flatMap((se) =>
    se.sources.flatMap((src) => (['precip', 'temp'] as const).map((v) => olRef(src, v, se.target, se.lead_months))),
  );
  return {
    ...OL_SECTION_COMMON,
    seasons: OUTLOOK_SEASONS,
    default_target: '2027-01',
    lead_note: 'El plazo es el número de meses entre la emisión y el primer mes del trimestre.',
    predictability_note: { text: 'Nota de contexto sobre la predictibilidad.', source: 'Fuente de contexto, 2023', url: 'https://example.test/predictability' },
    sources,
  };
}

/** The `catalog.outlook` of a 2.0 package: one period (`valid`), refs without a season. */
export function outlookSection20(): OutlookSection {
  return {
    ...OL_SECTION_COMMON,
    valid: { from: '2027-01', to: '2027-03', label: 'enero–marzo de 2027' },
    sources: (['iri', 'nmme'] as const).flatMap((src) => (['precip', 'temp'] as const).map((v) => olRef(src, v, null, null))),
  };
}

/** JSON of every outlook file of a section, by path (what a package serves), plus the two cell grids. */
export function outlookFiles(section: OutlookSection): RawFiles {
  const out: RawFiles = {};
  for (const r of section.sources ?? []) {
    const lead = r.lead_months ?? null;
    out[r.file] = JSON.stringify(outlookFile(r.source, r.variable, r.target ?? null, lead));
  }
  for (const src of ['iri', 'nmme']) {
    out[`outlook/cells_${src}.geojson`] = JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: { cell_id: 0 }, geometry: null }] });
  }
  return out;
}

/** The tiny 2.x package files with an outlook section (2.1 by default, or the older 2.0 shape). */
export function rawFilesWithOutlook(shape: '2.1' | '2.0' = '2.1', mutate?: (s: OutlookSection) => void): RawFiles {
  const section = shape === '2.1' ? outlookSection21() : outlookSection20();
  mutate?.(section);
  const files = rawFilesV2();
  files['catalog.json'] = JSON.stringify({ ...CATALOG_V2, schema_version: shape === '2.1' ? '2.1.0' : '2.0.0', outlook: section });
  return { ...files, ...outlookFiles(section) };
}

/** What the loader hands out for an outlook section (files keyed by source, variable and season). */
export function tinyLoadedOutlook(section: OutlookSection = outlookSection21()): LoadedOutlook {
  const files: LoadedOutlook['files'] = {};
  for (const r of section.sources ?? []) files[`${r.source}_${r.variable}_${r.target as string}`] = outlookFile(r.source, r.variable, r.target as string, r.lead_months ?? null);
  return { seasons: section.seasons ?? [], default_target: section.default_target ?? '', files, cells: {} };
}

/** A one-year package that carries the 2.1 outlook (for views and map code). */
export async function tinyPackageWithOutlook(): Promise<LoadedPackage> {
  const pkg = await tinyPackage();
  const section = outlookSection21();
  return { ...pkg, catalog: { ...pkg.catalog, outlook: section }, outlook: tinyLoadedOutlook(section) };
}

// ---------------------------------------------------------------------------------------------------------------
// Schema 2.2: the compendium of the reference years (ADR-0024). Invented numbers for tests, not real or synthetic data.
// Reference years 1991–2025 (35). Subject year 2026 with values on the dates each product has in the tiny package.
// ---------------------------------------------------------------------------------------------------------------

export const COMPENDIUM_REFERENCE_YEARS: number[] = Array.from({ length: 35 }, (_, i) => 1991 + i);
const SUBJECT_YEARS_LE: Record<number, number[]> = {
  0: [], // none of the reference years was at or below
  1: [2009], // exactly one
  2: [2009, 2025], // two, one of which is in the tiny package
};

/** One region's 36 rows: the band is the same everywhere but dekad 5 (no reference year: all null, n = 0). */
function compendiumRows(id: ProductId, n: number): CompendiumRow[] {
  const dates = yearSlots(2026);
  const have = DATES_V2[id][2026] as string[];
  return dates.map((d, s) => {
    const dekad = d.slice(5);
    const i = have.indexOf(d);
    const empty = s === 5;
    const stat = i >= 0 ? (statsForYear(id, 2026).regions.HN?.records[i]?.mean ?? null) : null;
    const years = SUBJECT_YEARS_LE[i] ?? [];
    return {
      dekad,
      n: empty ? 0 : n,
      min: empty ? null : -2,
      q25: empty ? null : -0.6,
      q75: empty ? null : 0.6,
      max: empty ? null : 2,
      subject: i >= 0 && stat !== null ? { date: d, mean: stat, n_le: years.length, years_le: years } : null,
    };
  });
}

export function compendiumFile(id: ProductId): CompendiumFile {
  const n = id === 'spc03' ? 35 : 34;
  return {
    product: id,
    variable: 'mean',
    subject_year: 2026,
    reference_years: COMPENDIUM_REFERENCE_YEARS,
    quantiles: [0.25, 0.75],
    quantile_method: 'linear',
    regions: { HN: compendiumRows(id, n), 'HN-CH': compendiumRows(id, n).map((r) => ({ ...r, min: -2.5, max: 2.5 })) },
  };
}

export const COMPENDIUM_NOTE = 'Es historia observada, no un pronóstico. Los dos productos no se mezclan.';

/** The 2.2 catalog: `compendium` available for both products, and the `cross_year_scope` limitation in place of `no_cross_year_statistics`. */
export const CATALOG_V22: CatalogV2 = {
  ...CATALOG_V2,
  schema_version: '2.2.0',
  limitations: [
    ...CATALOG_V2.limitations.filter((l) => l.id !== 'no_cross_year_statistics'),
    { id: 'cross_year_scope', text: 'Entre años solo se calculan la banda y el conteo del compendio.' },
  ],
  compendium: {
    status: 'available',
    variable: 'mean',
    subject_year: 2026,
    min_reference_years: 30,
    products: (['spc03', 'spa03'] as const).map((id) => ({ id, file: `compendium/${id}.json`, reference_years: COMPENDIUM_REFERENCE_YEARS })),
    method: 'Método del compendio.',
    note: COMPENDIUM_NOTE,
  },
};

/** The tiny 2.x package files with a compendium (catalog 2.2 and one compendium file per product). */
export function rawFilesWithCompendium(): RawFiles {
  const files = rawFilesV2();
  files['catalog.json'] = JSON.stringify(CATALOG_V22);
  for (const id of ['spc03', 'spa03'] as const) files[`compendium/${id}.json`] = JSON.stringify(compendiumFile(id));
  return files;
}

/** The tiny base with the 2.2 catalog. */
export async function tinyBaseWithCompendium(): Promise<LoadedBase> {
  return { ...(await tinyBase()), catalog: CATALOG_V22 };
}

// ---------------------------------------------------------------------------------------------------------------
// Schema 2.3: ENSO analog years (ADR-0025). Invented numbers and texts for tests: not RONI data, not rainfall, not a
// forecast. The episode labels and the dates of the windows only imitate the shape of the real file.
// ---------------------------------------------------------------------------------------------------------------

/** The years the ENSO fixture has statistics for: two analog years per episode, and the two years of the tiny package. */
export const ENSO_YEARS: number[] = [1991, 1992, 1997, 1998, 2009, 2010, 2015, 2016, 2025, 2026];
/** The last dekad each product has in 2026 in the ENSO fixture (the current episode's line stops there). */
export const ENSO_LAST_DATE: Record<ProductId, string> = { spc03: '2026-10-21', spa03: '2026-12-01' };
export const ENSO_NOTE = 'Texto de prueba: la sección no está disponible en este paquete.';
export const ENSO_DATA_CLASS = 'Texto de prueba sobre la clase de datos. No es un pronóstico.';
export const ENSO_LIMITS: string[] = ['Límite de prueba uno.', 'Límite de prueba dos.'];
export const ENSO_CENAOS = { text: 'Texto de prueba sobre CENAOS, el servicio nacional.', url: 'https://example.test/cenaos/' };
export const ENSO_LICENCE = { text: 'Texto de licencia de prueba.', url: 'https://example.test/aviso/' };

/** The regional mean the ENSO fixture gives HN in a year, product and dekad slot (invented, distinct for every year). */
export function ensoMean(product: ProductId, year: number, slot: number): number {
  return Math.round(((((year % 17) - 8) / 8 + slot / 100 + (product === 'spa03' ? 0.05 : 0)) as number) * 1000) / 1000;
}

/** A statistics file of the ENSO fixture: every dekad of the year, except 2026, which stops at the product's last date. */
export function ensoStats(product: ProductId, year: number): StatsFile {
  const dates = yearSlots(year).filter((d) => year !== 2026 || d <= ENSO_LAST_DATE[product]);
  const record = (d: string, i: number) => rec(d, ensoMean(product, year, i), 0.2);
  return {
    product,
    year,
    method: 'm3',
    dates,
    regions: {
      HN: { full_cell_equivalents: 40, n_cells_touched: 50, coarse: false, records: dates.map(record) },
      'HN-CH': { full_cell_equivalents: 8, n_cells_touched: 10, coarse: false, records: dates.map((d, i) => rec(d, ensoMean(product, year, i) - 1, 0.9)) },
    },
  };
}

const ENSO_SEASON = { season: 'SON', year: 2026 };
const ENSO_SOURCE = {
  url: 'https://example.test/RONI.ascii.txt',
  file: 'RONI_test.ascii.txt',
  sha256: 'a'.repeat(64),
  bytes: 100,
  last_modified: 'Thu, 03 Dec 2026 19:31:55 GMT',
  retrieved_utc: '2026-12-20T04:12:51Z',
  last_season: 'SON 2026',
};
const ENSO_RULE = { el_nino_min: 0.5, min_seasons: 5, analog_peak_min: 1.5, window: 'julio antes del pico a junio después (36 dekads)' };
const ENSO_CURRENT: NonNullable<EnsoSection['current']> = {
  start: { season: 'MJJ', year: 2026 },
  end: ENSO_SEASON,
  n_seasons: 5,
  peak: 2.15,
  peak_season: ENSO_SEASON,
  open: true,
  label: '2026–27',
  window: { first_year: 2026, from: '2026-07-01', to: '2027-06-21' },
};
/** The four episodes of the fixture, oldest first, each with the window of the July–June dekads. */
export const ENSO_ANALOGS: EnsoAnalog[] = [
  { label: '1991–92', peak: 2.12, peak_season: { season: 'DJF', year: 1992 }, start: { season: 'AMJ', year: 1991 }, end: { season: 'JJA', year: 1992 }, window: { from: '1991-07-01', to: '1992-06-21' } },
  { label: '1997–98', peak: 2.28, peak_season: { season: 'NDJ', year: 1997 }, start: { season: 'AMJ', year: 1997 }, end: { season: 'MAM', year: 1998 }, window: { from: '1997-07-01', to: '1998-06-21' } },
  { label: '2009–10', peak: 1.5, peak_season: { season: 'NDJ', year: 2009 }, start: { season: 'ASO', year: 2009 }, end: { season: 'FMA', year: 2010 }, window: { from: '2009-07-01', to: '2010-06-21' } },
  { label: '2015–16', peak: 2.25, peak_season: { season: 'NDJ', year: 2015 }, start: { season: 'FMA', year: 2015 }, end: { season: 'MAM', year: 2016 }, window: { from: '2015-07-01', to: '2016-06-21' } },
];

/** `catalog.enso` of the fixture; the parts can be replaced for a test. */
export function ensoSection(over: Partial<EnsoSection> = {}): EnsoSection {
  return {
    status: 'available',
    index: 'RONI',
    provider: 'NOAA Climate Prediction Center (CPC)',
    file: 'enso/roni.json',
    source: ENSO_SOURCE,
    licence: ENSO_LICENCE,
    latest: { ...ENSO_SEASON, anom: 2.15, text: 'septiembre–noviembre de 2026' },
    current: ENSO_CURRENT,
    analogs: ENSO_ANALOGS.map((a) => a.label),
    rule: ENSO_RULE,
    data_class_note: ENSO_DATA_CLASS,
    limitations: ENSO_LIMITS,
    cenaos: ENSO_CENAOS,
    ...over,
  };
}

/** `enso/roni.json` of the fixture (the seasons and episodes are not read by the interface, so they are short). */
export function ensoFile(over: Partial<EnsoFile> = {}): EnsoFile {
  return {
    index: 'RONI',
    provider: 'NOAA Climate Prediction Center (CPC)',
    source: ENSO_SOURCE,
    rule: ENSO_RULE,
    seasons: [{ ...ENSO_SEASON, anom: 2.15 }],
    episodes: [],
    current: ENSO_CURRENT,
    analogs: ENSO_ANALOGS,
    ...over,
  };
}

/** The 2.3 catalog: the 2.2 one (with the compendium) plus `enso`, with the years of the ENSO fixture and the last dekads of 2026 it has. */
export function catalogV23(enso: EnsoSection | undefined = ensoSection()): CatalogV2 {
  return {
    ...CATALOG_V22,
    schema_version: '2.3.0',
    years: ENSO_YEARS,
    products: CATALOG_V22.products.map((p) => ({ ...p, coverage: { ...p.coverage, last: ENSO_LAST_DATE[p.id] } })),
    ...(enso ? { enso } : {}),
  };
}

/** The tiny 2.x package files with the compendium and the ENSO file. */
export function rawFilesWithEnso(): RawFiles {
  const files = rawFilesWithCompendium();
  files['catalog.json'] = JSON.stringify(catalogV23());
  files['enso/roni.json'] = JSON.stringify(ensoFile());
  return files;
}

/** The tiny base with the 2.3 catalog. */
export async function tinyBaseWithEnso(enso: EnsoSection | undefined = ensoSection()): Promise<LoadedBase> {
  return { ...(await tinyBase()), catalog: catalogV23(enso) };
}
