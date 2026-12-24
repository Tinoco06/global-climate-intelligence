import { describe, expect, it } from 'vitest';
import type { Ring } from '../geometry';
import { borderPieces, lookupScale, nearestPieces, PIECE_FLOATS, REACH } from './borders';
import { toMercator } from './walls';

const square: Ring = [[-88, 14], [-86, 14], [-86, 16], [-88, 16], [-88, 14]];
const island: Ring = [[-85, 15], [-84.5, 15], [-84.5, 15.2], [-85, 15]];

/** Distance from a point to a piece, all in the units of the pieces. */
function distance(data: Float32Array, piece: number, x: number, y: number): number {
  const [ax, ay, bx, by] = data.subarray(piece * PIECE_FLOATS) as unknown as [number, number, number, number];
  const [dx, dy] = [bx - ax, by - ay];
  const t = Math.min(1, Math.max(0, ((x - ax) * dx + (y - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(x - ax - t * dx, y - ay - t * dy);
}

describe('borderPieces', () => {
  it('cuts every ring into straight pieces, measured from the corner of the box around them', () => {
    const pieces = borderPieces([square, island])!;
    expect(pieces.count).toBe(7);
    const [left, top] = toMercator([-88, 16]);
    const [right, bottom] = toMercator([-84.5, 14]);
    [left, top, right, bottom].forEach((v, i) => expect(pieces.box[i]).toBeCloseTo(v, 12));
    // the first piece runs along the southern side of the square
    const [ax, ay, bx, by] = pieces.data;
    expect(ax).toBeCloseTo(0, 9);
    expect(ay).toBeCloseTo(bottom - top, 8);
    expect(bx).toBeCloseTo(toMercator([-86, 14])[0] - left, 8);
    expect(by).toBeCloseTo(ay!, 9);
  });

  it('says how far along its own ring each piece is, from 0 to 1 without gaps', () => {
    const { data } = borderPieces([square, island])!;
    const along = (i: number) => [data[i * PIECE_FLOATS + 4]!, data[i * PIECE_FLOATS + 5]!] as const;
    for (const [first, last] of [[0, 3], [4, 6]] as const) {
      expect(along(first)[0]).toBe(0);
      expect(along(last)[1]).toBeCloseTo(1, 6);
      for (let i = first; i < last; i++) expect(along(i + 1)[0]).toBeCloseTo(along(i)[1], 6);
    }
  });

  it('has nothing to draw without a ring', () => {
    expect(borderPieces([])).toBeNull();
    expect(borderPieces([[[-88, 14], [-86, 14]]])).toBeNull();
  });
});

describe('nearestPieces', () => {
  it('names the nearest piece around the borders, and none beyond reach', () => {
    const pieces = borderPieces([square, island])!;
    const scale = 6000;
    const reach = 6;
    const map = nearestPieces(pieces, scale, reach);
    const [left, top, texels] = map.at;
    expect(texels).toBe(scale);
    let near = 0;
    for (let y = 0; y < map.height; y++) {
      for (let x = 0; x < map.width; x++) {
        const [px, py] = [left + (x + 0.5) / scale, top + (y + 0.5) / scale];
        const all = Array.from({ length: pieces.count }, (_, i) => distance(pieces.data, i, px, py) * scale);
        const best = Math.min(...all);
        const named = map.data[y * map.width + x]!;
        if (Math.abs(best - reach) < 1e-3) continue; // right on the edge of the reach either answer will do
        if (best > reach) expect(named).toBe(0);
        else {
          near++;
          expect(all[named - 1]).toBeCloseTo(best, 3);
        }
      }
    }
    expect(near).toBeGreaterThan(500);
  });

  it('leaves room for a line on the outer side of the borders', () => {
    const pieces = borderPieces([square])!;
    const map = nearestPieces(pieces, 5000, 8);
    expect(map.at[0]).toBeCloseTo(-8 / 5000, 12);
    expect(map.width).toBeGreaterThanOrEqual((pieces.box[2] - pieces.box[0]) * 5000 + 16);
  });
});

describe('lookupScale', () => {
  const box = [0.25, 0.45, 0.256, 0.454] as const;

  it('has a texel for every one or two map pixels, and changes only from one whole zoom to the next', () => {
    expect(lookupScale(box, 7)).toBe(512 * 2 ** 7);
    expect(lookupScale(box, 7.9)).toBe(512 * 2 ** 7);
  });

  it('knows the nearest piece as far out as the widest line on slanted ground needs it', () => {
    const pixels = REACH / (lookupScale(box, 8) / (512 * 2 ** 8));
    expect(pixels).toBeGreaterThan(5.5);
  });

  it('stops growing where the map of a large department would get too big', () => {
    expect(lookupScale(box, 11) * (box[2] - box[0])).toBeCloseTo(1024, 6);
  });
});
