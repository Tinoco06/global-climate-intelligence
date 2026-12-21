/** What the reader can change about the map's appearance. None of it changes a value, a class or a statistic. */

/**
 * How the drought indicator is drawn:
 *  - smooth: values interpolated between neighbouring cells, continuous colours (presentation only);
 *  - native: every cell as published, in the class the engine gave it, with no smoothing.
 */
export type RenderMode = 'smooth' | 'native';

export type { Interp } from './gl/sample';
import type { Interp } from './gl/sample';

export interface MapOptions {
  /** opacity of the data layer, 0.35–1 */
  opacity: number;
  labels: boolean;
  graticule: boolean;
  render: RenderMode;
  /** interpolation of the smooth mode */
  interp: Interp;
  /** terrain shading, drawn only when the terrain package is available */
  relief: boolean;
  /**
   * the 3D terrain view (tilted, relief raised) rather than the flat 2D scientific view; drawn only with the terrain
   * package, over one map, on a device that keeps up. Both views show the same data.
   */
  view3d: boolean;
}

export const MIN_OPACITY = 0.35;

export const DEFAULT_MAP_OPTIONS: MapOptions = {
  opacity: 1,
  labels: true,
  graticule: false,
  render: 'smooth',
  interp: 'bilinear',
  relief: true,
  view3d: true,
};

export const MAP_OPTIONS_KEY = 'gci.map.v1';

/** Options kept between visits, the view included: the map opens in 3D unless the reader chose the flat view. */
export function parseMapOptions(raw: string | null): MapOptions {
  if (!raw) return DEFAULT_MAP_OPTIONS;
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return DEFAULT_MAP_OPTIONS;
  }
  if (data === null || typeof data !== 'object') return DEFAULT_MAP_OPTIONS;
  const o = data as Record<string, unknown>;
  const d = DEFAULT_MAP_OPTIONS;
  const flag = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback);
  return {
    opacity: typeof o.opacity === 'number' && Number.isFinite(o.opacity) ? Math.min(1, Math.max(MIN_OPACITY, o.opacity)) : d.opacity,
    labels: flag(o.labels, d.labels),
    graticule: flag(o.graticule, d.graticule),
    render: o.render === 'smooth' || o.render === 'native' ? o.render : d.render,
    interp: o.interp === 'bilinear' || o.interp === 'bicubic' ? o.interp : d.interp,
    relief: flag(o.relief, d.relief),
    view3d: flag(o.view3d, d.view3d),
  };
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** Storage can be missing or blocked; the map then simply opens with the defaults. */
export function readMapOptions(store: Store | null | undefined): MapOptions {
  try {
    return parseMapOptions(store?.getItem(MAP_OPTIONS_KEY) ?? null);
  } catch {
    return DEFAULT_MAP_OPTIONS;
  }
}

export function writeMapOptions(store: Store | null | undefined, options: MapOptions): void {
  try {
    store?.setItem(MAP_OPTIONS_KEY, JSON.stringify(options));
  } catch {
    // Not remembered: the options still apply to this visit.
  }
}
