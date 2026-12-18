import { sha256Hex } from '../data/integrity';

/**
 * Elevation contour lines of the terrain package: drawn by the engine from the same smoothed elevation as the relief.
 * Geographic context for the 3D view, approximate, never climate data (ADR-0020, ADR-0022).
 */

export interface ContourEntry {
  /** file name inside the terrain package */
  file: string;
  sha256: string;
  bytes: number;
  /** metres between two lines, and between two highlighted lines */
  interval: number;
  major: number;
}

export interface ContourLine {
  type: 'Feature';
  properties: { elevation: number; major: boolean };
  geometry: { type: 'LineString'; coordinates: [number, number][] } | { type: 'MultiLineString'; coordinates: [number, number][][] };
}

export interface ContourData {
  type: 'FeatureCollection';
  features: ContourLine[];
}

const BASE = '/terrain/';
const FILE = /^[a-z0-9][a-z0-9._-]*\.json$/;

const isObject = (v: unknown): v is Record<string, unknown> => v !== null && typeof v === 'object';
const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0;
const isStep = (v: unknown): v is number => Number.isInteger(v) && (v as number) > 0;

/** The index entry of the contour lines; null when there is none, or none this interface understands. */
export function parseContourEntry(data: unknown): ContourEntry | null {
  if (!isObject(data)) return null;
  const { file, sha256, bytes, interval_m, major_interval_m } = data;
  if (typeof file !== 'string' || !FILE.test(file) || file.includes('..')) return null;
  if (typeof sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(sha256) || !isCount(bytes)) return null;
  if (!isStep(interval_m) || !isStep(major_interval_m) || major_interval_m % interval_m !== 0) return null;
  return { file, sha256, bytes, interval: interval_m, major: major_interval_m };
}

const isPosition = (v: unknown): v is [number, number] => Array.isArray(v) && v.length >= 2 && Number.isFinite(v[0]) && Number.isFinite(v[1]);
const isLine = (v: unknown): v is [number, number][] => Array.isArray(v) && v.length >= 2 && v.every(isPosition);

function readLine(f: unknown, major: number): ContourLine | null {
  if (!isObject(f) || !isObject(f.properties) || !isObject(f.geometry)) return null;
  const elevation = f.properties.elevation_m;
  const { type, coordinates } = f.geometry;
  if (typeof elevation !== 'number' || !Number.isFinite(elevation)) return null;
  const properties = { elevation, major: elevation % major === 0 };
  if (type === 'LineString' && isLine(coordinates)) return { type: 'Feature', properties, geometry: { type, coordinates: coordinates.map(([x, y]) => [x, y]) } };
  if (type === 'MultiLineString' && Array.isArray(coordinates) && coordinates.every(isLine)) {
    return { type: 'Feature', properties, geometry: { type, coordinates: coordinates.map((l) => l.map(([x, y]) => [x, y] as [number, number])) } };
  }
  return null;
}

/** The contour lines, checked against the index like every other file GCI shows; null when they cannot be shown. */
export async function loadContours(entry: ContourEntry, fetchFn: typeof fetch = fetch): Promise<ContourData | null> {
  try {
    const res = await fetchFn(`${BASE}${entry.file}`);
    if (!res.ok) return null;
    const raw = await res.arrayBuffer();
    if (raw.byteLength !== entry.bytes || (await sha256Hex(raw)) !== entry.sha256) return null;
    const data: unknown = JSON.parse(new TextDecoder().decode(raw));
    if (!isObject(data) || data.type !== 'FeatureCollection' || !Array.isArray(data.features)) return null;
    const features = data.features.map((f) => readLine(f, entry.major));
    return features.every((f): f is ContourLine => f !== null) ? { type: 'FeatureCollection', features } : null;
  } catch {
    return null; // optional: the 3D view simply has no contour lines
  }
}
