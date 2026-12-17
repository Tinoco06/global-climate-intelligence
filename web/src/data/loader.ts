import type {
  LoadedOutlook,
  OutlookFile,
  BoundaryProps,
  Catalog,
  CellProps,
  ContextProps,
  FeatureCollection,
  LoadedPackage,
  Manifest,
  ProductId,
  StatsFile,
  ValuesFile,
} from '../types';
import { PRODUCT_IDS } from '../types';
import { IntegrityError, verifyAgainstManifest } from './integrity';

export type FetchLike = (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'arrayBuffer'>>;

export interface LoadOptions {
  base?: string;
  fetchFn?: FetchLike;
  /** Called after each file is fetched AND verified; `total` is the number of files in the manifest. */
  onProgress?: (done: number, total: number, path: string) => void;
}

async function fetchBytes(fetchFn: FetchLike, url: string, path: string): Promise<ArrayBuffer> {
  let res;
  try {
    res = await fetchFn(url, { cache: 'no-cache' });
  } catch (e) {
    throw new IntegrityError('fetch', path, `No se pudo descargar ${path}: ${(e as Error).message}`);
  }
  if (!res.ok) throw new IntegrityError('fetch', path, `No se pudo descargar ${path} (HTTP ${res.status}).`);
  return res.arrayBuffer();
}

function parseJson<T>(bytes: ArrayBuffer, path: string): T {
  try {
    return JSON.parse(new TextDecoder('utf-8').decode(bytes)) as T;
  } catch {
    throw new IntegrityError('parse', path, `El archivo ${path} no es JSON válido.`);
  }
}

/** Fetch one package file, verify it against the manifest, and only then parse it. */
export async function loadVerified<T>(
  manifest: Manifest,
  path: string,
  opts: Pick<Required<LoadOptions>, 'base' | 'fetchFn'>,
): Promise<{ data: T; sha256: string }> {
  const bytes = await fetchBytes(opts.fetchFn, `${opts.base}${path}`, path);
  const sha256 = await verifyAgainstManifest(manifest, path, bytes);
  return { data: parseJson<T>(bytes, path), sha256 };
}

function checkManifest(m: Manifest): void {
  if (!m || typeof m.schema_version !== 'string' || !Array.isArray(m.files)) {
    throw new IntegrityError('schema', 'manifest.json', 'El manifiesto tiene un formato inesperado.');
  }
  if (m.schema_version.split('.')[0] !== '1') {
    throw new IntegrityError(
      'schema',
      'manifest.json',
      `Versión de esquema no soportada: ${m.schema_version} (esta interfaz entiende 1.x).`,
    );
  }
}

export async function loadPackage(options: LoadOptions = {}): Promise<LoadedPackage> {
  const opts = {
    base: options.base ?? '/data/',
    fetchFn: options.fetchFn ?? ((url: string, init?: RequestInit) => fetch(url, init)),
  };
  // 1. Manifest first. It is the root of trust for every other file.
  const manifestBytes = await fetchBytes(opts.fetchFn, `${opts.base}manifest.json`, 'manifest.json');
  const manifest = parseJson<Manifest>(manifestBytes, 'manifest.json');
  checkManifest(manifest);

  const verified: Record<string, string> = {};
  const total = manifest.files.length;
  const get = async <T,>(path: string): Promise<T> => {
    const { data, sha256 } = await loadVerified<T>(manifest, path, opts);
    verified[path] = sha256;
    options.onProgress?.(Object.keys(verified).length, total, path);
    return data;
  };

  // 2. Everything else in parallel; any mismatch rejects the whole load (nothing is displayed).
  const perProduct = async (p: ProductId) => {
    const [cells, stats, values] = await Promise.all([
      get<FeatureCollection<CellProps>>(`cells/${p}.geojson`),
      get<StatsFile>(`stats/${p}.json`),
      get<ValuesFile>(`values/${p}_${manifest.year}.json`),
    ]);
    return { p, cells, stats, values };
  };
  const [catalog, boundaries, ...products] = await Promise.all([
    get<Catalog>('catalog.json'),
    get<FeatureCollection<BoundaryProps>>('boundaries.geojson'),
    ...PRODUCT_IDS.map(perProduct),
  ]);

  if (catalog.package_id !== manifest.package_id) {
    throw new IntegrityError('schema', 'catalog.json', 'catalog.json pertenece a otro paquete que el manifiesto.');
  }
  const out: LoadedPackage = {
    manifest,
    catalog,
    boundaries,
    cells: {} as LoadedPackage['cells'],
    stats: {} as LoadedPackage['stats'],
    values: {} as LoadedPackage['values'],
    outlook: null,
    context: null,
    verified,
  };
  // Neighbouring countries (schema 1.2, optional): geometry for the map only, verified like everything else.
  if (catalog.context?.file) {
    const ctx = await get<FeatureCollection<ContextProps>>(catalog.context.file);
    if (!Array.isArray(ctx?.features) || ctx.features.some((f) => f.properties?.level !== 'context')) {
      throw new IntegrityError('schema', catalog.context.file, 'El archivo de contexto contiene algo distinto de países vecinos.');
    }
    out.context = ctx;
  }
  // 3. Seasonal outlooks (optional section). Same verification; a mismatch rejects the whole package.
  if (catalog.outlook?.status === 'available' && catalog.outlook.sources?.length) {
    const ol: LoadedOutlook = { files: {}, cells: {} };
    const refs = catalog.outlook.sources;
    const files = await Promise.all(refs.map((r) => get<OutlookFile>(r.file)));
    refs.forEach((r, i) => {
      const f = files[i];
      if (!f || f.source !== r.source || f.variable !== r.variable) {
        throw new IntegrityError('schema', r.file, `El archivo de perspectiva no corresponde a ${r.source}/${r.variable}.`);
      }
      ol.files[`${r.source}_${r.variable}`] = f;
    });
    const srcs = [...new Set(refs.map((r) => r.source))];
    const geos = await Promise.all(srcs.map((s) => get<FeatureCollection<{ cell_id: number }>>(`outlook/cells_${s}.geojson`)));
    srcs.forEach((s, i) => {
      const g = geos[i];
      if (g) ol.cells[s] = g;
    });
    out.outlook = ol;
  }
  for (const { p, cells, stats, values } of products) {
    if (
      !Array.isArray(values.classes) ||
      values.classes.length !== values.values.length ||
      values.classes.some((row, i) => row.length !== (values.values[i]?.length ?? -1))
    ) {
      throw new IntegrityError(
        'schema',
        `values/${p}_${manifest.year}.json`,
        `Faltan las clases por celda calculadas sin redondeo (esquema 1.1) para ${p}. Regenere el paquete con el motor.`,
      );
    }
    if (values.cell_ids.length !== cells.features.length) {
      throw new IntegrityError('schema', `values/${p}_${manifest.year}.json`, `Celdas y valores no coinciden para ${p}.`);
    }
    out.cells[p] = cells;
    out.stats[p] = stats;
    out.values[p] = values;
  }
  return out;
}

export function packagePath(kind: 'stats' | 'cells', p: ProductId): string {
  return kind === 'stats' ? `stats/${p}.json` : `cells/${p}.geojson`;
}
export function valuesPath(manifest: Manifest, p: ProductId): string {
  return `values/${p}_${manifest.year}.json`;
}
