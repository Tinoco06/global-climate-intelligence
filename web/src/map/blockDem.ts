import { addProtocol } from 'maplibre-gl';
import type { Ring } from './geometry';
import type { GroundSampler } from './gl/walls';
import { readTerrainTile, type TerrainIndex } from './terrain';

/**
 * The ground of the 3D view: Honduras raised as a block above a flat table, a scale model of the country (ADR-0023).
 * Each tile is made in the browser from the published elevation tile, checked against its index like every other
 * file, and from the country's outline: inside the outline the elevation plus a base of PLINTH metres, outside it the
 * table at 0 m. Geographic context only: the base means nothing, and no value is ever read from these tiles. The
 * relief shading of the neighbours keeps the true elevation, so around the model their ground reads as a printed map.
 */
export const BLOCK_SCHEME = 'gci-block';
/**
 * Thickness of the model's base, in metres before the exaggeration: the sides of the block. Thick enough to read as a
 * block over the whole country (about ten pixels in the opening view), thin enough that the Bay Islands do not stand
 * on towers when one department fills the view.
 */
export const PLINTH = 2000;

/** Terrarium encoding: elevation = R·256 + G + B/256 − 32768 metres. */
const OFFSET = 32768;
/** Zoom of the tiles the model's sides read the ground from: pixels of about 600 m over Honduras. */
const SIDE_ZOOM = 8;

export interface TileId {
  z: number;
  x: number;
  y: number;
}

/** Longitude and latitude bounds, [west, south, east, north]. */
export type LonLatBox = readonly [number, number, number, number];

/** `z/x/y` as the map asks for it; null for anything else. */
export function parseTileKey(key: string): TileId | null {
  const m = /^(\d{1,2})\/(\d{1,7})\/(\d{1,7})$/.exec(key);
  if (!m) return null;
  const [z, x, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const n = 2 ** z;
  return x < n && y < n ? { z, x, y } : null;
}

const mercatorX = (lon: number): number => (lon + 180) / 360;
const mercatorY = (lat: number): number => {
  const s = Math.sin((lat * Math.PI) / 180);
  return 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI);
};
const latitudeOf = (y: number): number => (Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) * 180) / Math.PI;

/** Position of [lon, lat] in a tile `size` pixels wide, from its top left corner. */
export function tilePixel(p: readonly [number, number], t: TileId, size: number): [number, number] {
  const n = 2 ** t.z;
  return [(mercatorX(p[0]) * n - t.x) * size, (mercatorY(p[1]) * n - t.y) * size];
}

/** The box around every ring. */
export function ringsBox(rings: readonly Ring[]): LonLatBox {
  let [w, s, e, n] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const ring of rings) {
    for (const [lon, lat] of ring) {
      w = Math.min(w, lon);
      e = Math.max(e, lon);
      s = Math.min(s, lat);
      n = Math.max(n, lat);
    }
  }
  return [w, s, e, n];
}

/** Whether a tile can hold part of the outline: its bounds meet the outline's box. */
export function tileMeets(box: LonLatBox, t: TileId): boolean {
  const n = 2 ** t.z;
  const [west, east] = [(t.x / n) * 360 - 180, ((t.x + 1) / n) * 360 - 180];
  const [north, south] = [latitudeOf(t.y / n), latitudeOf((t.y + 1) / n)];
  return west <= box[2] && east >= box[0] && south <= box[3] && north >= box[1];
}

/** Elevation in metres of one terrarium pixel. */
export const decodeTerrarium = (r: number, g: number, b: number): number => r * 256 + g + b / 256 - OFFSET;

/** Elevation in metres of every pixel of terrarium RGBA bytes. */
export function elevationsOf(rgba: Uint8ClampedArray): Float32Array {
  const out = new Float32Array(rgba.length / 4);
  for (let i = 0; i < out.length; i++) out[i] = decodeTerrarium(rgba[i * 4]!, rgba[i * 4 + 1]!, rgba[i * 4 + 2]!);
  return out;
}

/** Bilinear value at a pixel position of a grid read through `at`, whose pixel centres sit on whole numbers. */
export function bilinear(at: (gx: number, gy: number) => number, px: number, py: number): number {
  const [x0, y0] = [Math.floor(px), Math.floor(py)];
  const [fx, fy] = [px - x0, py - y0];
  const top = at(x0, y0) * (1 - fx) + at(x0 + 1, y0) * fx;
  const bottom = at(x0, y0 + 1) * (1 - fx) + at(x0 + 1, y0 + 1) * fx;
  return top * (1 - fy) + bottom * fy;
}

/**
 * The block's pixels, as new RGBA bytes in the terrarium encoding: inside the outline (alpha of `inside` at least half)
 * the elevation of `rgba` (none: 0 m, open sea) plus the base, outside it the table at 0 m.
 */
export function raiseBlock(rgba: Uint8ClampedArray | null, inside: Uint8ClampedArray, plinth: number): Uint8ClampedArray<ArrayBuffer> {
  const out = new Uint8ClampedArray(inside.length);
  for (let i = 0; i < inside.length; i += 4) {
    const ground = rgba ? Math.max(0, Math.round(decodeTerrarium(rgba[i]!, rgba[i + 1]!, rgba[i + 2]!))) : 0;
    const v = (inside[i + 3]! >= 128 ? ground + plinth : 0) + OFFSET;
    out[i] = v >> 8;
    out[i + 1] = v & 255;
    out[i + 2] = 0;
    out[i + 3] = 255;
  }
  return out;
}

function canvas2d(size: number): OffscreenCanvasRenderingContext2D {
  const ctx = new OffscreenCanvas(size, size).getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('The 3D ground needs a 2D canvas');
  return ctx;
}

/** The pixels of a PNG, exactly as stored: no colour management, no premultiplied alpha. */
async function pixelsOf(png: ArrayBuffer, size: number): Promise<Uint8ClampedArray> {
  const bitmap = await createImageBitmap(new Blob([png], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const ctx = canvas2d(size);
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return ctx.getImageData(0, 0, size, size).data;
}

/** The outline filled into one tile: alpha 255 inside, 0 outside, softened along the edge. */
function insideOf(rings: readonly Ring[], t: TileId, size: number): Uint8ClampedArray {
  const ctx = canvas2d(size);
  ctx.beginPath();
  for (const ring of rings) {
    ring.forEach((p, i) => {
      const [x, y] = tilePixel(p, t, size);
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
  }
  ctx.fillStyle = '#fff';
  ctx.fill('evenodd');
  return ctx.getImageData(0, 0, size, size).data;
}

async function pngOf(rgba: Uint8ClampedArray<ArrayBuffer>, size: number): Promise<ArrayBuffer> {
  const canvas = new OffscreenCanvas(size, size);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('The 3D ground needs a 2D canvas');
  ctx.putImageData(new ImageData(rgba, size, size), 0, 0);
  return (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer();
}

const isMissing = (e: unknown): boolean => (e as { status?: unknown } | null)?.status === 404;

/** The published tile, or null for open sea (not published). */
const readOrSea = (index: TerrainIndex, key: string, signal?: AbortSignal): Promise<ArrayBuffer | null> =>
  readTerrainTile(index, key, signal).catch((e: unknown) => {
    if (isMissing(e)) return null;
    throw e;
  });

/**
 * The true elevation of the ground anywhere in `box`, read once from the published tiles of one zoom level (open sea:
 * 0 m). The model's sides stand on it: the same ground, plus the same base, as the raised tiles.
 */
export async function groundSampler(index: TerrainIndex, box: LonLatBox, zoom: number = SIDE_ZOOM): Promise<GroundSampler> {
  const z = Math.min(Math.max(zoom, index.minZoom), index.maxZoom);
  const n = 2 ** z;
  const size = index.tileSize;
  const [x0, x1] = [Math.floor(mercatorX(box[0]) * n), Math.floor(mercatorX(box[2]) * n)];
  const [y0, y1] = [Math.floor(mercatorY(box[3]) * n), Math.floor(mercatorY(box[1]) * n)];
  const tiles = new Map<string, Float32Array>();
  const load = async (x: number, y: number): Promise<void> => {
    const png = await readOrSea(index, `${z}/${x}/${y}`);
    if (png) tiles.set(`${x}/${y}`, elevationsOf(await pixelsOf(png, size)));
  };
  const jobs: Promise<void>[] = [];
  for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) jobs.push(load(x, y));
  await Promise.all(jobs);
  const at = (gx: number, gy: number): number => {
    const [tx, ty] = [Math.floor(gx / size), Math.floor(gy / size)];
    return tiles.get(`${tx}/${ty}`)?.[(gy - ty * size) * size + (gx - tx * size)] ?? 0;
  };
  return (x, y) => bilinear(at, x * n * size - 0.5, y * n * size - 0.5);
}

/**
 * Let the map ask for the block's tiles by `gci-block://z/x/y`. Tiles away from the country are the bare table; the
 * others are made from the published tile (open sea, which is not published, counts as 0 m).
 */
export function serveBlock(index: TerrainIndex, rings: readonly Ring[], plinth: number = PLINTH): void {
  const box = ringsBox(rings);
  const size = index.tileSize;
  let table: Promise<ArrayBuffer> | null = null;
  addProtocol(BLOCK_SCHEME, async ({ url }, abort) => {
    const key = url.slice(BLOCK_SCHEME.length + 3);
    const tile = parseTileKey(key);
    if (!tile) throw new Error(`No 3D ground tile ${key}`);
    if (!tileMeets(box, tile)) {
      table ??= pngOf(raiseBlock(null, new Uint8ClampedArray(size * size * 4), plinth), size);
      return { data: (await table).slice(0) }; // the map may hand the buffer to a worker: never the same one twice
    }
    const original = await readOrSea(index, key, abort.signal);
    const rgba = original ? await pixelsOf(original, size) : null;
    return { data: await pngOf(raiseBlock(rgba, insideOf(rings, tile, size), plinth), size) };
  });
}
