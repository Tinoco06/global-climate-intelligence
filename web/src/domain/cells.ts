import type { LoadedPackage, ProductId } from '../types';

/**
 * Engine-computed legend class of every cell for one product and date. The engine classifies the
 * UNROUNDED values (schema 1.1), so the map never classifies the display-rounded numbers. -1 = no data.
 */
export function classesFor(pkg: LoadedPackage, product: ProductId, date: string): Int8Array {
  const vf = pkg.values[product];
  const row = vf.classes[vf.dates.indexOf(date)];
  const out = new Int8Array(vf.cell_ids.length).fill(-1);
  if (row) for (let i = 0; i < out.length; i++) out[i] = row[i] ?? -1;
  return out;
}
