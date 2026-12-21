import type { Catalog, LoadedPackage, ProductId } from '../types';
import type { Dict } from '../i18n/dict';
import { isPartialYear } from '../domain/yearView';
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
  /** first month of the outlook season the reader chose; the views that show a forecast follow it */
  outlookTarget?: string;
}

export type { OutlookChoice } from '../map/MapStage';

/** Region name from the catalog, or the id when the catalog does not know it. */
export function nameOf(pkg: LoadedPackage, id: string): string {
  return pkg.catalog.regions.find((r) => r.id === id)?.name ?? id;
}

/** Title of a chart of the year shown: "2025", or "2026 (parcial)" when a source has not published the whole year. */
export function yearTitle(catalog: Catalog, t: Dict): string {
  return isPartialYear(catalog) ? t.common.partialYear(catalog.year) : String(catalog.year);
}
