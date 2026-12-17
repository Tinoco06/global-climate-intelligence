/** Pure rules of the workspace: which dates, rows, map mode and camera target follow from the view and selection. */
import type { Catalog, ProductId } from './types';
import { PRODUCT_IDS } from './types';
import type { Selection, ViewId } from './state';
import type { MapMode } from './map/MapStage';
import { corridorRegions } from './domain/scope';
import { inCommonPeriod, lastDate, productDates, snapDate, type SnapResult } from './domain/dates';

/** The map shows the forecast in the outlook view, both sources in the compare view, one source otherwise. */
export function mapModeFor(view: ViewId, hasOutlook: boolean): MapMode {
  if (view === 'outlook' && hasOutlook) return 'outlook';
  if (view === 'compare') return 'compare';
  return 'spi';
}

/** Dates the timeline offers: the common period in the compare view, otherwise the selected source's own dates. */
export function timelineDates(catalog: Catalog, view: ViewId, product: ProductId): string[] {
  return view === 'compare' ? [...catalog.common_period.dates].sort() : productDates(catalog, product);
}

export interface TimelineSource {
  id: string;
  product: ProductId;
  region: string;
}

/** One timeline row per source and region: both sources in the compare view, both case departments in the Dry Corridor. */
export function timelineSources(catalog: Catalog, view: ViewId, sel: Selection): TimelineSource[] {
  if (view === 'compare') return PRODUCT_IDS.map((p) => ({ id: p, product: p, region: sel.region }));
  if (view === 'territory') return corridorRegions(catalog).map((r) => ({ id: r.id, product: sel.product, region: r.id }));
  return [{ id: sel.region, product: sel.product, region: sel.region }];
}

/** First load: the whole country, the finest source (CHIRPS), at its latest date. */
export function initialSelection(catalog: Catalog): Selection {
  return { product: 'spc03', region: 'HN', date: lastDate(productDates(catalog, 'spc03')) ?? '' };
}

/**
 * Selection on entering a view. The compare view needs a date both sources have: the latest common date not after
 * the current one (never a later one).
 */
export function selectionForView(catalog: Catalog, view: ViewId, sel: Selection): Selection {
  if (view !== 'compare' || inCommonPeriod(catalog, sel.date)) return sel;
  return { ...sel, date: snapDate(catalog.common_period.dates, sel.date).date };
}

/** Switching source keeps the date when the new source has it; otherwise the latest earlier date it has. */
export function selectionForProduct(catalog: Catalog, sel: Selection, product: ProductId): { sel: Selection; snap: SnapResult } {
  const snap = snapDate(productDates(catalog, product), sel.date);
  return { sel: { ...sel, product, date: snap.date }, snap };
}

/** Where the camera goes: the corridor departments together in the Dry Corridor view, otherwise the region. */
export function cameraTarget(view: ViewId, region: string): string {
  return view === 'territory' ? 'corridor' : region;
}

/** Choosing a department in the Dry Corridor view keeps the view for its two departments and leaves it for any other. */
export function viewAfterRegion(catalog: Catalog, view: ViewId, regionId: string): ViewId {
  if (view !== 'territory') return view;
  return corridorRegions(catalog).some((r) => r.id === regionId) ? view : 'explore';
}
