import type {
  BoundaryProps,
  CatalogV2,
  CellProps,
  ContextProps,
  FeatureCollection,
  LoadedBase,
  LoadedOutlook,
  ManifestV2,
  OutlookFile,
  ProductId,
  StatsFile,
  ValuesFile,
  YearData,
} from '../types';
import { PRODUCT_IDS } from '../types';
import { defaultTarget, fileKey, normalizeSeasons, refTarget } from '../domain/outlook';
import { IntegrityError } from './integrity';
import { YearStore } from './years';
import {
  YEAR_FILE,
  cellsPath,
  checkYearFiles,
  loadRaw,
  loadVerified,
  statsPath,
  valuesPath,
  type LoadOptions,
} from './verified';

export { loadVerified, statsPath, valuesPath, cellsPath } from './verified';
export type { FetchLike, LoadOptions } from './verified';

/** The package schema this interface understands (ADR-0015, amendment 2026-12-19). */
export const SUPPORTED_SCHEMA_MAJOR = '2';

function checkSchema(version: unknown, path: string): void {
  if (typeof version !== 'string') {
    throw new IntegrityError('schema', path, 'El archivo no declara la versión de esquema.');
  }
  const major = version.split('.')[0];
  if (major === '1') {
    throw new IntegrityError(
      'schema',
      path,
      `Este paquete de datos usa el esquema ${version} (un solo año) y esta versión de la interfaz solo entiende el esquema 2.x (varios años). ` +
        `Regenere el paquete con el motor actual. / This data package uses schema ${version} (single year); this interface only reads schema 2.x (multi-year). Rebuild the package with the current engine.`,
    );
  }
  if (major !== SUPPORTED_SCHEMA_MAJOR) {
    throw new IntegrityError(
      'schema',
      path,
      `Versión de esquema no soportada: ${version} (esta interfaz entiende 2.x). / Unsupported schema version: ${version} (this interface reads 2.x).`,
    );
  }
}

function checkManifest(m: ManifestV2): void {
  if (!m || typeof m.schema_version !== 'string' || !Array.isArray(m.files)) {
    throw new IntegrityError('schema', 'manifest.json', 'El manifiesto tiene un formato inesperado.');
  }
  checkSchema(m.schema_version, 'manifest.json');
  const ok =
    Array.isArray(m.years) &&
    m.years.length > 0 &&
    m.years.every((y, i) => Number.isInteger(y) && (i === 0 || y > (m.years[i - 1] as number))) &&
    m.years.includes(m.default_year);
  if (!ok) {
    throw new IntegrityError('schema', 'manifest.json', 'El manifiesto no declara una lista válida de años (ascendente) con un año por defecto.');
  }
}

/** The catalog must describe the same years as the manifest, with a coverage and a source record for each. */
function checkCatalog(c: CatalogV2, m: ManifestV2): void {
  checkSchema(c?.schema_version, 'catalog.json');
  if (c.package_id !== m.package_id) {
    throw new IntegrityError('schema', 'catalog.json', 'catalog.json pertenece a otro paquete que el manifiesto.');
  }
  if (c.default_year !== m.default_year || !Array.isArray(c.years) || c.years.join() !== m.years.join()) {
    throw new IntegrityError('schema', 'catalog.json', 'Los años de catalog.json no coinciden con los del manifiesto.');
  }
  for (const p of c.products ?? []) {
    for (const y of m.years) {
      if (!p.coverage?.years?.some((x) => x.year === y)) {
        throw new IntegrityError('schema', 'catalog.json', `${p.id}: falta la cobertura del año ${y}.`);
      }
      if (!p.sources?.some((x) => x.year === y)) {
        throw new IntegrityError('schema', 'catalog.json', `${p.id}: falta el registro de procedencia del año ${y}.`);
      }
    }
  }
}

/** What loadPackage returns: the package without a year chosen, and the store that brings the other years on demand. */
export interface LoadedMulti {
  base: LoadedBase;
  store: YearStore;
}

export async function loadPackage(options: LoadOptions = {}): Promise<LoadedMulti> {
  const opts = {
    base: options.base ?? '/data/',
    fetchFn: options.fetchFn ?? ((url: string, init?: RequestInit) => fetch(url, init)),
  };
  // 1. Manifest first. It is the root of trust for every other file.
  const manifest = await loadRaw<ManifestV2>('manifest.json', opts);
  checkManifest(manifest);
  const year = manifest.default_year;

  const verified: Record<string, string> = {};
  // only the default year's files are read at start: the others come on demand (data/years.ts)
  const total = manifest.files.filter((f) => {
    const m = YEAR_FILE.exec(f.path);
    return !m || Number(m[1]) === year;
  }).length;
  const get = async <T,>(path: string): Promise<T> => {
    const { data, sha256 } = await loadVerified<T>(manifest, path, opts);
    verified[path] = sha256;
    options.onProgress?.(Object.keys(verified).length, total, path);
    return data;
  };

  // 2. Everything else in parallel; any mismatch rejects the whole load (nothing is displayed).
  const perProduct = async (p: ProductId) => {
    const [cells, stats, values] = await Promise.all([
      get<FeatureCollection<CellProps>>(cellsPath(p)),
      get<StatsFile>(statsPath(p, year)),
      get<ValuesFile>(valuesPath(p, year)),
    ]);
    return { p, cells, stats, values };
  };
  const [catalog, boundaries, ...products] = await Promise.all([
    get<CatalogV2>('catalog.json'),
    get<FeatureCollection<BoundaryProps>>('boundaries.geojson'),
    ...PRODUCT_IDS.map(perProduct),
  ]);
  checkCatalog(catalog, manifest);

  const cells = {} as LoadedBase['cells'];
  const initial: YearData = { year, stats: {} as YearData['stats'], values: {} as YearData['values'], verified: {} };
  for (const { p, cells: c, stats, values } of products) {
    checkYearFiles(p, year, stats, values, c.features.length);
    cells[p] = c;
    initial.stats[p] = stats;
    initial.values[p] = values;
    initial.verified[statsPath(p, year)] = verified[statsPath(p, year)] as string;
    initial.verified[valuesPath(p, year)] = verified[valuesPath(p, year)] as string;
  }
  const out: LoadedBase = { manifest, catalog, boundaries, cells, outlook: null, context: null, verified, initial };

  // Neighbouring countries (optional): geometry for the map only, verified like everything else.
  if (catalog.context?.file) {
    const ctx = await get<FeatureCollection<ContextProps>>(catalog.context.file);
    if (!Array.isArray(ctx?.features) || ctx.features.some((f) => f.properties?.level !== 'context')) {
      throw new IntegrityError('schema', catalog.context.file, 'El archivo de contexto contiene algo distinto de países vecinos.');
    }
    out.context = ctx;
  }
  // 3. Seasonal outlooks (optional section). Same verification; a mismatch rejects the whole package.
  if (catalog.outlook?.status === 'available' && catalog.outlook.sources?.length) {
    const refs = catalog.outlook.sources;
    const seasons = normalizeSeasons(catalog.outlook);
    if (seasons.length === 0) {
      throw new IntegrityError('schema', 'catalog.json', 'La perspectiva estacional no declara ningún trimestre.');
    }
    const ol: LoadedOutlook = { seasons, default_target: defaultTarget(seasons, catalog.outlook.default_target), files: {}, cells: {} };
    const files = await Promise.all(refs.map((r) => get<OutlookFile>(r.file)));
    refs.forEach((r, i) => {
      const f = files[i];
      const target = refTarget(r, seasons);
      if (!f || f.source !== r.source || f.variable !== r.variable) {
        throw new IntegrityError('schema', r.file, `El archivo de perspectiva no corresponde a ${r.source}/${r.variable}.`);
      }
      if (!target || !seasons.some((x) => x.target === target) || (f.target !== undefined && f.target !== target)) {
        throw new IntegrityError('schema', r.file, `El archivo de perspectiva no corresponde al trimestre ${target ?? '(sin trimestre)'}.`);
      }
      ol.files[fileKey(r.source, r.variable, target)] = f;
    });
    const srcs = [...new Set(refs.map((r) => r.source))];
    const geos = await Promise.all(srcs.map((s) => get<FeatureCollection<{ cell_id: number }>>(`outlook/cells_${s}.geojson`)));
    srcs.forEach((s, i) => {
      const g = geos[i];
      if (g) ol.cells[s] = g;
    });
    out.outlook = ol;
  }

  const store = new YearStore(manifest, {
    ...opts,
    cellCounts: Object.fromEntries(PRODUCT_IDS.map((p) => [p, cells[p].features.length])) as Record<ProductId, number>,
  });
  for (const p of PRODUCT_IDS) {
    store.seed({
      product: p,
      year,
      stats: initial.stats[p],
      values: initial.values[p],
      verified: { [statsPath(p, year)]: initial.verified[statsPath(p, year)] as string, [valuesPath(p, year)]: initial.verified[valuesPath(p, year)] as string },
    });
  }
  return { base: out, store };
}
