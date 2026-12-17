/**
 * Regular lon/lat lattice behind a set of grid cells, for texture upload and for picking.
 *
 * Texel (i, j) is centred at (lon0 + i·res, lat0 + j·res); rows run south to north. Cells are only those the engine
 * published, so the lattice has holes: a hole is "no cell here", and a null value is "no data". Neither becomes 0.
 */

export interface CellCenter {
  lon: number;
  lat: number;
}

export interface Grid {
  res: number;
  lon0: number;
  lat0: number;
  nx: number;
  ny: number;
  /** cell index per texel (row-major, south first); -1 where the engine published no cell */
  texelToCell: Int32Array;
  /** texel per cell index */
  cellToTexel: Int32Array;
}

/** Written to the value texture where there is no value. Far outside any index value; the shader tests for it. */
export const NO_VALUE = -9999;
/** Written to the class texture where there is no class. */
export const NO_CLASS = 255;

/** Centres may carry float noise from the provider's coordinates; more than this (in cells) is not a lattice. */
const SNAP_TOLERANCE = 0.02;
const MAX_TEXELS = 4_000_000;

export function buildGrid(cells: readonly CellCenter[], res: number): Grid {
  if (!(res > 0) || !Number.isFinite(res)) throw new Error(`Invalid grid resolution: ${res}`);
  if (!cells.length) throw new Error('A grid needs at least one cell');
  let w = Infinity, e = -Infinity, s = Infinity, n = -Infinity;
  for (const c of cells) {
    if (!Number.isFinite(c.lon) || !Number.isFinite(c.lat)) throw new Error('Cell with invalid coordinates');
    w = Math.min(w, c.lon);
    e = Math.max(e, c.lon);
    s = Math.min(s, c.lat);
    n = Math.max(n, c.lat);
  }
  const nx = Math.round((e - w) / res) + 1;
  const ny = Math.round((n - s) / res) + 1;
  if (nx * ny > MAX_TEXELS) throw new Error(`Grid too large: ${nx}×${ny}`);
  const texelToCell = new Int32Array(nx * ny).fill(-1);
  const cellToTexel = new Int32Array(cells.length);
  cells.forEach((c, k) => {
    const x = (c.lon - w) / res;
    const y = (c.lat - s) / res;
    const i = Math.round(x);
    const j = Math.round(y);
    if (Math.abs(x - i) > SNAP_TOLERANCE || Math.abs(y - j) > SNAP_TOLERANCE) {
      throw new Error(`Cell ${k} at ${c.lon}, ${c.lat} is not on a ${res}° lattice`);
    }
    const texel = j * nx + i;
    if (texelToCell[texel] !== -1) throw new Error(`Cells ${texelToCell[texel]} and ${k} share one position`);
    texelToCell[texel] = k;
    cellToTexel[k] = texel;
  });
  return { res, lon0: w, lat0: s, nx, ny, texelToCell, cellToTexel };
}

/** Index of the cell that contains a position, or null when no published cell covers it. */
export function cellAt(grid: Grid, lon: number, lat: number): number | null {
  const i = Math.floor((lon - grid.lon0) / grid.res + 0.5);
  const j = Math.floor((lat - grid.lat0) / grid.res + 0.5);
  if (i < 0 || j < 0 || i >= grid.nx || j >= grid.ny) return null;
  const k = grid.texelToCell[j * grid.nx + i] ?? -1;
  return k < 0 ? null : k;
}

/** One texture layer of values per date: rows[date][cell] with null for no data. */
export function valueLayers(grid: Grid, rows: readonly (readonly (number | null)[])[]): Float32Array {
  const size = grid.nx * grid.ny;
  const out = new Float32Array(size * rows.length).fill(NO_VALUE);
  rows.forEach((row, d) => {
    for (let k = 0; k < grid.cellToTexel.length; k++) {
      const v = row[k];
      if (v !== null && v !== undefined && Number.isFinite(v)) out[d * size + grid.cellToTexel[k]!] = v;
    }
  });
  return out;
}

/** One texture layer of engine classes per date: rows[date][cell] with null (or a negative index) for no data. */
export function classLayers(grid: Grid, rows: readonly ArrayLike<number | null>[]): Uint8Array {
  const size = grid.nx * grid.ny;
  const out = new Uint8Array(size * rows.length).fill(NO_CLASS);
  rows.forEach((row, d) => {
    for (let k = 0; k < grid.cellToTexel.length; k++) {
      const c = row[k];
      if (c !== null && c !== undefined && c >= 0 && c < NO_CLASS) out[d * size + grid.cellToTexel[k]!] = c;
    }
  });
  return out;
}

/** GeoJSON outline of one cell, for the pinned cell and the footprint under the pointer. */
export function cellOutline(grid: Grid, cell: number): { type: 'Feature'; properties: { cell: number }; geometry: { type: 'Polygon'; coordinates: [number, number][][] } } | null {
  const texel = grid.cellToTexel[cell];
  if (texel === undefined) return null;
  const i = texel % grid.nx;
  const j = Math.floor(texel / grid.nx);
  const h = grid.res / 2;
  const x = grid.lon0 + i * grid.res;
  const y = grid.lat0 + j * grid.res;
  const ring: [number, number][] = [
    [x - h, y - h],
    [x + h, y - h],
    [x + h, y + h],
    [x - h, y + h],
    [x - h, y - h],
  ];
  return { type: 'Feature', properties: { cell }, geometry: { type: 'Polygon', coordinates: [ring] } };
}
