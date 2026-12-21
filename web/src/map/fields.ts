import type { LoadedPackage, OutlookSourceId, OutlookVar, ProductId } from '../types';
import { classesFor } from '../domain/cells';
import type { Position } from '../domain/labels';
import { classColors, fileKey, outlookClass } from '../domain/outlook';
import { rampColorAt, type RampStop } from '../domain/spiRamp';
import { buildGrid, cellAt, classLayers, NO_CLASS, NO_VALUE, valueLayers, type CellCenter, type Grid } from './gl/grid';
import type { RenderMode } from './options';

/**
 * What the map can draw, as texture-ready arrays built from the verified package. Nothing is computed here beyond
 * placing each published value and class at its own cell: one array layer per published date.
 */
export interface FieldData {
  id: string;
  grid: Grid;
  /** published display values per date, for the smooth view; null for class-only fields, which are never interpolated */
  values: Float32Array | null;
  /** class per cell and date */
  classes: Uint8Array;
  layers: number;
  /** colour of each class index */
  colors: readonly string[];
}

/** Field id of a seasonal outlook; the two indicator products use their own id. */
export const outlookField = (source: OutlookSourceId, variable: OutlookVar, target: string): string => `outlook:${source}:${variable}:${target}`;

/** Smallest spacing between distinct centres along an axis: the cell size of a regular grid. */
export function latticeStep(cells: readonly CellCenter[]): number {
  let step = Infinity;
  for (const axis of ['lon', 'lat'] as const) {
    const at = [...new Set(cells.map((c) => c[axis]))].sort((a, b) => a - b);
    for (let i = 1; i < at.length; i++) step = Math.min(step, at[i]! - at[i - 1]!);
  }
  if (!Number.isFinite(step)) throw new Error('A grid needs at least two distinct positions');
  return step;
}

export function indicatorFieldData(pkg: LoadedPackage, product: ProductId): FieldData {
  const meta = pkg.catalog.products.find((p) => p.id === product);
  if (!meta) throw new Error(`Unknown product ${product}`);
  const file = pkg.values[product];
  const features = pkg.cells[product].features;
  features.forEach((f, i) => {
    // Rows of values are read by position; a package with another order must not be drawn shifted.
    if (f.properties.cell_id !== i || file.cell_ids[i] !== i) throw new Error(`Cells of ${product} are not in order`);
  });
  const grid = buildGrid(
    features.map((f) => f.properties),
    meta.grid.resolution_deg,
  );
  return {
    id: product,
    grid,
    values: valueLayers(grid, file.values),
    classes: classLayers(
      grid,
      file.dates.map((date) => classesFor(pkg, product, date)),
    ),
    layers: file.dates.length,
    colors: pkg.catalog.legend.classes.map((c) => c.color),
  };
}

export function outlookFieldData(pkg: LoadedPackage, source: OutlookSourceId, variable: OutlookVar, target: string): FieldData | null {
  const cells = pkg.outlook?.files[fileKey(source, variable, target)]?.cells;
  if (!cells?.length) return null;
  const grid = buildGrid(cells, latticeStep(cells));
  return {
    id: outlookField(source, variable, target),
    grid,
    values: null,
    classes: classLayers(grid, [cells.map((c) => outlookClass(c))]),
    layers: 1,
    colors: classColors(variable),
  };
}

/** Every field of a package, built the first time it is asked for and kept. */
export function fieldStore(pkg: LoadedPackage): (id: string) => FieldData | null {
  const built = new Map<string, FieldData | null>();
  const build = (id: string): FieldData | null => {
    if (id === 'spc03' || id === 'spa03') return indicatorFieldData(pkg, id);
    const [kind, source, variable, target] = id.split(':');
    if (kind !== 'outlook') return null;
    return outlookFieldData(pkg, source as OutlookSourceId, variable as OutlookVar, target ?? '');
  };
  return (id) => {
    if (!built.has(id)) built.set(id, build(id));
    return built.get(id) ?? null;
  };
}

/** Colour the map draws at a position on one date: the cell's class, or the ramp at its value. Null without data. */
export function colorAt(field: FieldData, layer: number, [lon, lat]: Position, render: RenderMode, ramp: readonly RampStop[]): string | null {
  const cell = cellAt(field.grid, lon, lat);
  if (cell === null) return null;
  const at = layer * field.grid.nx * field.grid.ny + field.grid.cellToTexel[cell]!;
  if (render === 'smooth' && field.values) {
    const v = field.values[at] ?? NO_VALUE;
    return v === NO_VALUE ? null : rampColorAt(ramp, v);
  }
  const k = field.classes[at] ?? NO_CLASS;
  return k === NO_CLASS ? null : (field.colors[k] ?? null);
}
