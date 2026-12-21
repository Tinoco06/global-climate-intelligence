import type { LoadedPackage, ProductId } from '../types';
import { fileKey } from '../domain/outlook';
import { outlookField } from './fields';
import type { FieldView } from './gl/transition';
import { COMPARE_SIDES, productOn, type MapView, type Side } from './types';

/** Texture layer of a product's date; null when the source has no such date, which leaves the map without data. */
function dateView(pkg: LoadedPackage, product: ProductId, date: string): FieldView | null {
  const layer = pkg.values[product].dates.indexOf(date);
  return layer < 0 ? null : { field: product, layer };
}

/** Which field each side of the map draws. The right side is only used by the compare view. */
export function panesFor(pkg: LoadedPackage, view: MapView): Record<Side, FieldView | null> {
  if (view.mode === 'outlook') {
    const { source, variable, target } = view.outlook;
    const known = pkg.outlook?.files[fileKey(source, variable, target)] !== undefined;
    return { left: known ? { field: outlookField(source, variable, target), layer: 0 } : null, right: null };
  }
  if (view.mode === 'compare') {
    return { left: dateView(pkg, COMPARE_SIDES.left, view.date), right: dateView(pkg, COMPARE_SIDES.right, view.date) };
  }
  return { left: dateView(pkg, view.product, view.date), right: null };
}

/** Field whose native cells are under the pointer on a side. */
export function fieldOn(view: MapView, side: Side): string {
  return productOn(view, side) ?? outlookField(view.outlook.source, view.outlook.variable, view.outlook.target);
}
