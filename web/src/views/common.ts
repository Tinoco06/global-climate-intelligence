import type { LoadedPackage, ProductId } from '../types';
import type { Selection, ViewId } from '../state';

/** What every analysis view receives from the workspace. */
export interface ViewProps {
  pkg: LoadedPackage;
  sel: Selection;
  onDate: (date: string) => void;
  /** select a region (the map flies to it) */
  onRegion: (id: string) => void;
  onProduct: (p: ProductId) => void;
  onView: (v: ViewId) => void;
}

export type { OutlookChoice } from '../map/MapStage';

/** Region name from the catalog, or the id when the catalog does not know it. */
export function nameOf(pkg: LoadedPackage, id: string): string {
  return pkg.catalog.regions.find((r) => r.id === id)?.name ?? id;
}
