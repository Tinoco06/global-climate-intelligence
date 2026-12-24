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

/** Whether a shape, given by its closed rings, covers any part of the box. */
export function shapeTouches(rings: readonly (readonly (readonly [number, number])[])[], box: MercatorBox): boolean {
  const [left, top] = box;
  let inside = false; // whether the box's own corner is in the shape
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const [a, b] = [ring[i]!, ring[(i + 1) % ring.length]!];
      if (lineTouches(a, b, box)) return true;
      if (a[1] > top !== b[1] > top && left < a[0] + ((top - a[1]) / (b[1] - a[1])) * (b[0] - a[0])) inside = !inside;
    }
  }
  return inside;
}

/** Whether a straight line from `a` to `b` has a point in the box. */
function lineTouches(a: readonly [number, number], b: readonly [number, number], [left, top, right, bottom]: MercatorBox): boolean {
  if (Math.max(a[0], b[0]) < left || Math.min(a[0], b[0]) > right || Math.max(a[1], b[1]) < top || Math.min(a[1], b[1]) > bottom) return false;
  // it passes by when all four corners lie on the same side of it
  const side = (x: number, y: number) => Math.sign((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]));
  return Math.abs(side(left, top) + side(right, top) + side(right, bottom) + side(left, bottom)) < 4;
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
