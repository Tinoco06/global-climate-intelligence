import { addProtocol } from 'maplibre-gl';
import { sha256Hex } from '../data/integrity';
import type { Bbox } from '../domain/scope';
import { parseContourEntry, type ContourEntry } from './contours';

/**
 * Elevation around Honduras, served from GCI's own files: geographic context for the map, never climate data. It is an
 * optional package; without it the map simply has no relief and no 3D view (ADR-0020).
 */

export const DEM_SCHEME = 'gci-dem';
/** Vertical exaggeration of the 3D view, stated in the interface. */
export const EXAGGERATION = 5;
const BASE = '/terrain/';

export interface TerrainInfo {
  /** credit lines of the elevation sources */
  credit: string;
  exaggeration: number;
  /** metres between contour lines and between highlighted ones; null when the package has none */
  contours: { interval: number; major: number } | null;
}

interface TileRecord {
  sha256: string;
  bytes: number;
}

export interface TerrainIndex {
  tileSize: number;
  minZoom: number;
  maxZoom: number;
  bounds: Bbox;
  tiles: ReadonlyMap<string, TileRecord>;
  /** contour lines drawn from the same elevation, when the package has them */
  contours: ContourEntry | null;
  info: TerrainInfo;
}

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object';
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;

function parseTiles(data: unknown): Map<string, TileRecord> {
  if (!isObject(data)) throw new Error('Terrain index without tiles');
  return new Map(
    Object.entries(data).map(([key, t]) => {
      if (!/^\d+\/\d+\/\d+$/.test(key) || !isObject(t) || typeof t.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(t.sha256) || !isCount(t.bytes)) {
        throw new Error(`Terrain index: invalid tile ${key}`);
      }
      return [key, { sha256: t.sha256, bytes: t.bytes }];
    }),
  );
}

/** Read the index of a terrain package. Throws when it is not one this interface understands. */
export function parseTerrainIndex(data: unknown): TerrainIndex {
  if (!isObject(data) || typeof data.schema_version !== 'string' || data.schema_version.split('.')[0] !== '1') {
    throw new Error('Terrain index: unsupported schema');
  }
  const { encoding, tile_size, min_zoom, max_zoom, bounds, sources } = data;
  if (encoding !== 'terrarium' || !isCount(tile_size) || !isCount(min_zoom) || !isCount(max_zoom)) throw new Error('Terrain index: unexpected format');
  if (!Array.isArray(bounds) || bounds.length !== 4 || !bounds.every((v) => Number.isFinite(v))) throw new Error('Terrain index: invalid bounds');
  const credits = Array.isArray(sources) ? sources.flatMap((s) => (isObject(s) && typeof s.credit === 'string' ? [s.credit] : [])) : [];
  if (!credits.length) throw new Error('Terrain index without credits'); // never shown without saying whose data it is
  // optional: an entry this interface does not understand only means no contour lines
  const contours = parseContourEntry(data.contours);
  return {
    tileSize: tile_size,
    minZoom: min_zoom,
    maxZoom: max_zoom,
    bounds: bounds as Bbox,
    tiles: parseTiles(data.tiles),
    contours,
    info: { credit: credits.join('; '), exaggeration: EXAGGERATION, contours: contours && { interval: contours.interval, major: contours.major } },
  };
}

/** The elevation package, or null when this copy of GCI was published without one. */
export async function loadTerrainIndex(fetchFn: typeof fetch = fetch): Promise<TerrainIndex | null> {
  try {
    const res = await fetchFn(`${BASE}index.json`, { cache: 'no-cache' });
    return res.ok ? parseTerrainIndex(await res.json()) : null;
  } catch {
    return null; // optional: the map works without it
  }
}

/** One tile, checked against the index like every other file GCI shows. */
export async function readTerrainTile(index: TerrainIndex, key: string, signal?: AbortSignal, fetchFn: typeof fetch = fetch): Promise<ArrayBuffer> {
  const record = index.tiles.get(key);
  // 404 tells the map to use the tile of a lower zoom: open sea, or detail that was not published
  if (!record) throw Object.assign(new Error(`No terrain tile ${key}`), { status: 404 });
  const res = await fetchFn(`${BASE}${key}.png`, { signal });
  if (!res.ok) throw Object.assign(new Error(`Terrain tile ${key}: HTTP ${res.status}`), { status: res.status });
  const data = await res.arrayBuffer();
  if (data.byteLength !== record.bytes || (await sha256Hex(data)) !== record.sha256) throw new Error(`Terrain tile ${key} does not match its checksum`);
  return data;
}

/** Let the map ask for elevation tiles by `gci-dem://z/x/y`. */
export function serveTerrain(index: TerrainIndex): void {
  addProtocol(DEM_SCHEME, async ({ url }, abort) => ({ data: await readTerrainTile(index, url.slice(DEM_SCHEME.length + 3), abort.signal) }));
}
