import type { CompendiumFile, CompendiumProductRef, EnsoFile, EnsoSection, Manifest, ManifestV2, ProductId, StatsFile, ValuesFile } from '../types';
import { IntegrityError, verifyAgainstManifest } from './integrity';

export type FetchLike = (url: string, init?: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'arrayBuffer'>>;

export interface LoadOptions {
  base?: string;
  fetchFn?: FetchLike;
  /** Called after each file is fetched AND verified; `total` is the number of files this load will read. */
  onProgress?: (done: number, total: number, path: string) => void;
}

/** The two things every fetch needs: where the package is served from (the app's own origin) and how to fetch. */
export type FetchOpts = Pick<Required<LoadOptions>, 'base' | 'fetchFn'>;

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

/** Fetch a file that is not in the manifest (the manifest itself, the root of trust) and parse it. */
export async function loadRaw<T>(path: string, opts: FetchOpts): Promise<T> {
  return parseJson<T>(await fetchBytes(opts.fetchFn, `${opts.base}${path}`, path), path);
}

/** Fetch one package file, verify it against the manifest, and only then parse it. */
export async function loadVerified<T>(
  manifest: Pick<Manifest | ManifestV2, 'files'>,
  path: string,
  opts: FetchOpts,
): Promise<{ data: T; sha256: string }> {
  // a file the manifest does not list is never requested
  if (!manifest.files.some((f) => f.path === path)) {
    throw new IntegrityError('not_in_manifest', path, `El archivo ${path} no figura en el manifiesto.`);
  }
  const bytes = await fetchBytes(opts.fetchFn, `${opts.base}${path}`, path);
  const sha256 = await verifyAgainstManifest(manifest, path, bytes);
  return { data: parseJson<T>(bytes, path), sha256 };
}

export const statsPath = (p: ProductId, year: number): string => `stats/${p}_${year}.json`;
export const valuesPath = (p: ProductId, year: number): string => `values/${p}_${year}.json`;
export const cellsPath = (p: ProductId): string => `cells/${p}.geojson`;

/** A per-year file of the manifest: stats/<p>_<year>.json or values/<p>_<year>.json. */
export const YEAR_FILE = /^(?:stats|values)\/[a-z0-9]+_(\d{4})\.json$/;

/** A stats file must be this product's, for this year, with every date in it. */
export function checkStatsFile(p: ProductId, year: number, stats: StatsFile): void {
  const sp = statsPath(p, year);
  if (!stats || stats.product !== p || stats.year !== year || !Array.isArray(stats.dates) || !stats.dates.every((d) => d.startsWith(`${year}-`))) {
    throw new IntegrityError('schema', sp, `${sp} no corresponde a ${p} en ${year}.`);
  }
}

/** A values file must be this product's, for this year, consistent with the grid (schema 1.1 classes). */
export function checkValuesFile(p: ProductId, year: number, values: ValuesFile, nCells: number): void {
  const vp = valuesPath(p, year);
  if (!values || values.product !== p || values.year !== year || !Array.isArray(values.dates) || !values.dates.every((d) => d.startsWith(`${year}-`))) {
    throw new IntegrityError('schema', vp, `${vp} no corresponde a ${p} en ${year}.`);
  }
  if (
    !Array.isArray(values.classes) ||
    values.classes.length !== values.values.length ||
    values.classes.some((row, i) => row.length !== (values.values[i]?.length ?? -1))
  ) {
    throw new IntegrityError(
      'schema',
      vp,
      `Faltan las clases por celda calculadas sin redondeo (esquema 1.1) para ${p}. Regenere el paquete con el motor.`,
    );
  }
  if (values.cell_ids.length !== nCells) {
    throw new IntegrityError('schema', vp, `Celdas y valores no coinciden para ${p}.`);
  }
}

/** The year's two files of a product. */
export function checkYearFiles(p: ProductId, year: number, stats: StatsFile, values: ValuesFile, nCells: number): void {
  checkStatsFile(p, year, stats);
  checkValuesFile(p, year, values, nCells);
}

/**
 * A compendium file must be this product's, for the subject year the catalog names, and hold regions of 36 dekads each
 * (one row per dekad of the year, in order). Anything else is a package that does not describe itself.
 */
export function checkCompendiumFile(p: ProductId, ref: Pick<CompendiumProductRef, 'file'>, subjectYear: number | undefined, data: CompendiumFile): void {
  const bad = (why: string) => new IntegrityError('schema', ref.file, `${ref.file} no corresponde a ${p}: ${why}.`);
  if (!data || data.product !== p) throw bad('es de otro producto');
  if (subjectYear !== undefined && data.subject_year !== subjectYear) throw bad(`su año de comparación no es ${subjectYear}`);
  if (!Array.isArray(data.reference_years) || !data.regions || typeof data.regions !== 'object') throw bad('le faltan los años de referencia o las regiones');
  for (const [region, rows] of Object.entries(data.regions)) {
    if (!Array.isArray(rows) || rows.length !== 36 || rows.some((r) => !r || typeof r.dekad !== 'string')) throw bad(`la región ${region} no tiene 36 periodos de 10 días`);
  }
}

/**
 * The ENSO file must describe the same episodes as the catalog (the labels of the analogs, in order) and give every
 * analog a label, a peak and a window of dekads. Anything else is a package that does not describe itself.
 */
export function checkEnsoFile(ref: Pick<EnsoSection, 'file' | 'analogs'>, data: EnsoFile): void {
  const file = ref.file ?? 'enso/roni.json';
  const bad = (why: string) => new IntegrityError('schema', file, `${file}: ${why}.`);
  if (!data || !Array.isArray(data.analogs)) throw bad('le faltan los episodios análogos');
  for (const a of data.analogs) {
    if (!a || typeof a.label !== 'string' || typeof a.peak !== 'number' || !/^\d{4}-\d{2}-\d{2}$/.test(a.window?.from ?? '') || !/^\d{4}-\d{2}-\d{2}$/.test(a.window?.to ?? '')) {
      throw bad('un episodio análogo no tiene etiqueta, pico o ventana');
    }
  }
  if (ref.analogs && data.analogs.map((a) => a.label).join('|') !== ref.analogs.join('|')) throw bad('los episodios no coinciden con los del catálogo');
  const cur = data.current;
  if (cur !== null && cur !== undefined && (typeof cur.label !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(cur.window?.from ?? ''))) throw bad('el episodio en curso no tiene ventana');
}
