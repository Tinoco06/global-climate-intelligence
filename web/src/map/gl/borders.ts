import { TILE_PIXELS, type Ring } from '../geometry';
import type { MercatorBox } from './surface';
import { wallRings } from './walls';

/**
 * The borders of departments, prepared for a shader that draws them as lines on any ground: straight pieces, and a map
 * that names the piece nearest to every place around them. The shader measures the exact distance to that piece.
 */

/** Floats per piece: its two ends (x, y, x, y), how far along its ring each end is (0–1), and two unused. */
export const PIECE_FLOATS = 8;

export interface BorderPieces {
  /** the box around them */
  box: MercatorBox;
  /** positions in mercator, measured from the box's left top corner: small numbers, exact in 32 bits */
  data: Float32Array;
  count: number;
}

/** Which piece is nearest at each texel, counted from 1; 0 where none is within reach. */
export interface NearestMap {
  /** left and top of the map from the box's corner, and its texels per mercator unit */
  at: readonly [left: number, top: number, scale: number];
  width: number;
  height: number;
  data: Uint16Array;
}

/** How far from a border the nearest piece is known, in texels: more than half the widest line and its soft edge. */
export const REACH = 6;
/** Longest side of the map of nearest pieces, in texels. */
const MAX_SIDE = 1024;

/** The rings cut into pieces; null when there is no ring to draw. */
export function borderPieces(rings: readonly Ring[]): BorderPieces | null {
  const closed = wallRings(rings);
  if (!closed.length) return null;
  const all = closed.flat();
  const xs = all.map(([x]) => x);
  const ys = all.map(([, y]) => y);
  const box: MercatorBox = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
  const data = new Float32Array(all.length * PIECE_FLOATS);
  let k = 0;
  for (const ring of closed) {
    const next = (i: number) => ring[(i + 1) % ring.length]!;
    const lengths = ring.map(([x, y], i) => Math.hypot(next(i)[0] - x, next(i)[1] - y));
    const total = lengths.reduce((a, b) => a + b, 0);
    let done = 0;
    ring.forEach(([x, y], i) => {
      const [ex, ey] = next(i);
      const from = done / total;
      done += lengths[i]!;
      data.set([x - box[0], y - box[1], ex - box[0], ey - box[1], from, done / total, 0, 0], k);
      k += PIECE_FLOATS;
    });
  }
  return { box, data, count: all.length };
}

/**
 * Texels per mercator unit of the map of nearest pieces at a zoom: one for every one or two map pixels, fewer where it
 * would get too big. The distance itself is exact. Twice as many texels change it by 0.2 pixels in one place of a
 * thousand, and take twice as long to make.
 */
export function lookupScale([left, top, right, bottom]: MercatorBox, zoom: number): number {
  return Math.min(TILE_PIXELS * 2 ** Math.floor(zoom), MAX_SIDE / Math.max(right - left, bottom - top));
}

/** Name the nearest piece at every texel within `reach` of a border. */
export function nearestPieces({ box, data, count }: BorderPieces, scale: number, reach: number = REACH): NearestMap {
  const width = Math.ceil((box[2] - box[0]) * scale) + 2 * reach;
  const height = Math.ceil((box[3] - box[1]) * scale) + 2 * reach;
  const nearest = new Uint16Array(width * height);
  const gaps = new Float32Array(width * height).fill(reach * reach);
  for (let i = 0; i < count; i++) {
    const at = (n: number) => data[i * PIECE_FLOATS + n]! * scale + reach;
    const [ax, ay] = [at(0), at(1)];
    const [dx, dy] = [at(2) - ax, at(3) - ay];
    const square = dx * dx + dy * dy;
    // a long piece is walked in steps, so that a slanting one does not visit the whole box around it
    const steps = Math.max(1, Math.ceil(Math.sqrt(square) / (2 * reach)));
    for (let s = 0; s < steps; s++) {
      const [x0, x1] = [ax + (dx * s) / steps, ax + (dx * (s + 1)) / steps];
      const [y0, y1] = [ay + (dy * s) / steps, ay + (dy * (s + 1)) / steps];
      const right = Math.min(width - 1, Math.floor(Math.max(x0, x1) + reach));
      const bottom = Math.min(height - 1, Math.floor(Math.max(y0, y1) + reach));
      for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - reach)); y <= bottom; y++) {
        for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - reach)); x <= right; x++) {
          const px = x + 0.5 - ax;
          const py = y + 0.5 - ay;
          const t = Math.min(1, Math.max(0, (px * dx + py * dy) / square));
          const gap = (px - t * dx) ** 2 + (py - t * dy) ** 2;
          const k = y * width + x;
          // two departments share a border, piece for piece: the first keeps all of it, whatever the rounding
          if (gap < gaps[k]! - 1e-4) {
            gaps[k] = gap;
            nearest[k] = i + 1;
          }
        }
      }
    }
  }
  return { at: [-reach / scale, -reach / scale, scale], width, height, data: nearest };
}
