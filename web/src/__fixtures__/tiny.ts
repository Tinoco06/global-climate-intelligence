/** Tiny inline package for unit tests. Not a copy of any real or synthetic generated data. */
import type {
  BoundaryProps,
  Catalog,
  CellProps,
  FeatureCollection,
  LoadedPackage,
  Manifest,
  ProductId,
  StatsFile,
  StatsRecord,
  ValuesFile,
} from '../types';
import { sha256Hex } from '../data/integrity';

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
