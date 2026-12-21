import type { OutlookSourceId, OutlookVar, ProductId } from '../types';

export type MapMode = 'spi' | 'outlook' | 'compare';

export interface CameraRequest {
  /** 'HN', 'corridor' or a department id */
  target: string;
  /** bump to ask for a new camera move; 0 is the opening flight */
  n: number;
}

export interface OutlookChoice {
  source: OutlookSourceId;
  variable: OutlookVar;
  /** first month ("YYYY-MM") of the season shown */
  target: string;
}

/** Everything that decides which data the map shows. */
export interface MapView {
  mode: MapMode;
  product: ProductId;
  date: string;
  outlook: OutlookChoice;
}

/** Side of the compare divider; a map with a single pane only has a left one. */
export type Side = 'left' | 'right';

/** The two sources of the compare view keep fixed sides. */
export const COMPARE_SIDES: Readonly<Record<Side, ProductId>> = { left: 'spc03', right: 'spa03' };

/** Indicator product drawn on a side; null in the outlook view, where the map shows a forecast. */
export function productOn(view: Pick<MapView, 'mode' | 'product'>, side: Side): ProductId | null {
  if (view.mode === 'outlook') return null;
  return view.mode === 'compare' ? COMPARE_SIDES[side] : view.product;
}
