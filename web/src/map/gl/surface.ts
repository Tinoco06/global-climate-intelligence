import type { Mesh } from './mesh';

/** Left, top, right and bottom in normalised Web Mercator (0–1, y down). */
export type MercatorBox = readonly [left: number, top: number, right: number, bottom: number];

export interface CanonicalTile {
  z: number;
  x: number;
  y: number;
}

/** Where a tile lies in normalised Web Mercator: its top left corner and the length of its side. */
export function tilePlace({ z, x, y }: CanonicalTile, wrap = 0): readonly [x: number, y: number, size: number] {
  const size = 1 / 2 ** z;
  return [x * size + wrap, y * size, size];
}

/** Whether a tile covers part of the box. */
export function tileTouches(tile: CanonicalTile, [left, top, right, bottom]: MercatorBox, wrap = 0): boolean {
  const [x, y, size] = tilePlace(tile, wrap);
  return x < right && x + size > left && y < bottom && y + size > top;
}

/** The smallest box around every position of a mesh. */
export function meshBox({ positions }: Mesh): MercatorBox {
  let [left, top, right, bottom] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < positions.length; i += 2) {
    const [x, y] = [positions[i]!, positions[i + 1]!];
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  return [left, top, right, bottom];
}
