import type { Bbox } from '../domain/scope';

export interface LineFeature {
  type: 'Feature';
  properties: { kind: 'meridian' | 'parallel'; deg: number };
  geometry: { type: 'LineString'; coordinates: [number, number][] };
}

/** A closed ring of [lon, lat] positions, as in GeoJSON. */
export type Ring = readonly (readonly [number, number])[];

/** Shoelace signed area in degrees²: positive when the ring runs counter-clockwise (east right, north up). */
export function signedArea(ring: Ring): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const p = ring[j]!;
    const q = ring[i]!;
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}

/** The outer ring of each polygon of a GeoJSON Polygon or MultiPolygon (inner rings are not needed); else none. */
export function exteriorRings(geometry: unknown): Ring[] {
  if (!geometry || typeof geometry !== 'object') return [];
  const g = geometry as { type?: unknown; coordinates?: unknown };
  if (!Array.isArray(g.coordinates)) return [];
  if (g.type === 'Polygon') {
    const outer = (g.coordinates as Ring[])[0];
    return outer ? [outer] : [];
  }
  if (g.type === 'MultiPolygon') return (g.coordinates as Ring[][]).flatMap((poly) => (poly[0] ? [poly[0]] : []));
  return [];
}

/**
 * A polygon covering the box except the given rings: drawn over the data, it hides whatever a cell or a 1° outlook
 * cell shows beyond Honduras, without clipping any geometry. The outer ring runs counter-clockwise and the holes
 * clockwise, so the renderer reads them as holes whatever their original winding.
 */
export function outsideVeil(
  box: Bbox,
  holes: readonly Ring[],
): { type: 'Feature'; properties: Record<string, never>; geometry: { type: 'Polygon'; coordinates: Ring[] } } {
  const [w, s, e, n] = box;
  const outer: Ring = [
    [w, s],
    [e, s],
    [e, n],
    [w, n],
    [w, s],
  ];
  const cw = holes.map((r) => (signedArea(r) > 0 ? [...r].reverse() : r));
  return { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [outer, ...cw] } };
}

/**
 * Parts of a straight line at `fixed` on one axis (0: a meridian, fixed longitude; 1: a parallel, fixed latitude),
 * running from `from` to `to` along the other axis, that lie outside every ring. Crossings are exact (even-odd rule).
 */
function outsideSpans(rings: readonly Ring[], axis: 0 | 1, fixed: number, from: number, to: number): [number, number][] {
  const other = axis === 0 ? 1 : 0;
  const cuts: number[] = [];
  for (const ring of rings) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const a = ring[j]!;
      const b = ring[i]!;
      if (a[axis] <= fixed !== b[axis] <= fixed) cuts.push(a[other] + ((fixed - a[axis]) / (b[axis] - a[axis])) * (b[other] - a[other]));
    }
  }
  cuts.sort((p, q) => p - q);
  const spans: [number, number][] = [];
  let start = from;
  for (let i = 0; i + 1 < cuts.length; i += 2) {
    const enter = cuts[i]!;
    const exit = cuts[i + 1]!;
    if (enter > start) spans.push([start, Math.min(enter, to)]);
    start = Math.max(start, exit);
  }
  if (start < to) spans.push([start, to]);
  return spans.filter(([a, b]) => b > a);
}

/** Positions every half degree from a to b, both ends included. */
function ticks(a: number, b: number): number[] {
  const out = [a];
  for (let v = a + 0.5; v < b - 1e-9; v += 0.5) out.push(v);
  out.push(b);
  return out;
}

/**
 * Whole-degree graticule over a box: a quiet geographic reference that also shows the scale of the 1° seasonal
 * outlook grid. Lines are densified so they stay straight in Web Mercator. With `holes`, lines stop exactly at
 * those rings, so the graticule can be drawn above the data without crossing Honduras.
 */
export function graticule(box: Bbox, step = 1, holes: readonly Ring[] = []): { type: 'FeatureCollection'; features: LineFeature[] } {
  const [w, s, e, n] = box;
  const features: LineFeature[] = [];
  const add = (kind: 'meridian' | 'parallel', deg: number, from: number, to: number) => {
    const axis = kind === 'meridian' ? 0 : 1;
    for (const [a, b] of outsideSpans(holes, axis, deg, from, to)) {
      const coordinates = ticks(a, b).map((v): [number, number] => (axis === 0 ? [deg, v] : [v, deg]));
      features.push({ type: 'Feature', properties: { kind, deg }, geometry: { type: 'LineString', coordinates } });
    }
  };
  for (let lon = Math.ceil(w / step) * step; lon <= e; lon += step) add('meridian', lon, s, n);
  for (let lat = Math.ceil(s / step) * step; lat <= n; lat += step) add('parallel', lat, w, e);
  return { type: 'FeatureCollection', features };
}

export interface RectLike {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export type Side = 'top' | 'bottom' | 'left' | 'right';

export interface Padding {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/**
 * Camera padding that keeps the subject clear of the floating chrome. Each obstruction is anchored to one side
 * of the map; the padding on that side reaches past the furthest obstruction plus a margin. Obstructions that
 * do not overlap the map, or have no size (hidden), are ignored. The padding never leaves less than `minSpan`
 * pixels of map in either direction.
 */
export function paddingFor(
  map: RectLike,
  obstructions: readonly { side: Side; rect: RectLike }[],
  margin = 16,
  minSpan = 160,
): Padding {
  const pad: Padding = { top: margin, bottom: margin, left: margin, right: margin };
  for (const { side, rect } of obstructions) {
    if (rect.right - rect.left <= 0 || rect.bottom - rect.top <= 0) continue;
    if (rect.right <= map.left || rect.left >= map.right || rect.bottom <= map.top || rect.top >= map.bottom) continue;
    if (side === 'top') pad.top = Math.max(pad.top, rect.bottom - map.top + margin);
    if (side === 'bottom') pad.bottom = Math.max(pad.bottom, map.bottom - rect.top + margin);
    if (side === 'left') pad.left = Math.max(pad.left, rect.right - map.left + margin);
    if (side === 'right') pad.right = Math.max(pad.right, map.right - rect.left + margin);
  }
  const fit = (a: number, b: number, span: number): [number, number] => {
    const room = span - a - b;
    if (room >= minSpan) return [a, b];
    const k = Math.max(0, span - minSpan) / Math.max(1, a + b);
    return [Math.floor(a * k), Math.floor(b * k)];
  };
  [pad.top, pad.bottom] = fit(pad.top, pad.bottom, map.bottom - map.top);
  [pad.left, pad.right] = fit(pad.left, pad.right, map.right - map.left);
  return pad;
}

/**
 * Where to put a vertical divider so it starts in the middle of the map the chrome leaves clear: the midpoint of
 * the clear horizontal span, as a fraction of the map width. Kept within 10–90 % so the handle is never lost at
 * an edge; 0.5 when the span is unknown or degenerate.
 */
export function clearCenterFraction(map: RectLike, clear: { left: number; right: number } | null): number {
  const width = map.right - map.left;
  if (!clear || width <= 0 || clear.right <= clear.left) return 0.5;
  const f = ((clear.left + clear.right) / 2 - map.left) / width;
  return Math.min(0.9, Math.max(0.1, f));
}
