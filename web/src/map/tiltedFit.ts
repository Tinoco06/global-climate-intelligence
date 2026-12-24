import { TILE_PIXELS } from './geometry';

/**
 * Framing a place in the tilted 3D view. MapLibre's fitBounds frames a place as if the camera looked straight down; once
 * the camera leans in, the far side shrinks, the near side grows and the place ends up small in the middle of the
 * screen. This frames it as the tilted camera actually sees it, with MapLibre's own camera model: the camera sits
 * `0.5 · height / tan(fov / 2)` pixels from the centre of the map, looking at it from `pitch` degrees off vertical.
 */

/** A position in Web Mercator, 0–1 across the world: x eastwards, y southwards. */
export type Mercator = readonly [x: number, y: number];

export interface Viewport {
  width: number;
  height: number;
  /** room taken by the interface on each side, px: the place is framed in what is left */
  padding: { top: number; bottom: number; left: number; right: number };
  /** vertical field of view, degrees */
  fov: number;
}

export interface Tilt {
  pitch: number;
  bearing: number;
}

export interface Camera extends Tilt {
  center: Mercator;
  zoom: number;
}

interface Box {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

const STEPS = 40;
const CENTRING = 8;
const rad = (deg: number) => (deg * Math.PI) / 180;

export function mercator(lon: number, lat: number): Mercator {
  const s = Math.sin(rad(lat));
  return [(lon + 180) / 360, 0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)];
}

export function lngLat([x, y]: Mercator): [lon: number, lat: number] {
  return [x * 360 - 180, (Math.atan(Math.exp((0.5 - y) * 2 * Math.PI)) * 360) / Math.PI - 90];
}

/** Where a point on the ground falls on screen, px from the top-left corner; null when it is behind the camera. */
export function projectTilted(p: Mercator, cam: Camera, view: Viewport): [number, number] | null {
  const size = TILE_PIXELS * 2 ** cam.zoom;
  const dx = (p[0] - cam.center[0]) * size;
  const dy = (p[1] - cam.center[1]) * size;
  // the map turned by the bearing: the camera looks towards the top of the screen
  const b = rad(cam.bearing);
  const x = dx * Math.cos(b) + dy * Math.sin(b);
  const ahead = dx * Math.sin(b) - dy * Math.cos(b);
  const d = distance(view);
  const t = rad(cam.pitch);
  const depth = d + ahead * Math.sin(t);
  if (depth <= d * 0.05) return null;
  return [view.width / 2 + (d * x) / depth, view.height / 2 - (d * ahead * Math.cos(t)) / depth];
}

/** The closest camera, with the given angles, that keeps every point in the free area and centres them in it. */
export function fitTilted(points: readonly Mercator[], tilt: Tilt, view: Viewport, maxZoom: number): Camera | null {
  const area: Box = { left: view.padding.left, right: view.width - view.padding.right, top: view.padding.top, bottom: view.height - view.padding.bottom };
  if (!points.length || area.right - area.left < 1 || area.bottom - area.top < 1) return null;
  const outline = hull(points);
  let center = middle(outline);
  let best: Camera | null = null;
  let lo = 0;
  let hi = maxZoom;
  for (let i = 0; i < STEPS; i++) {
    const zoom = (lo + hi) / 2;
    const cam = centre({ center, zoom, ...tilt }, outline, view, area);
    const box = cam && screenBox(cam, outline, view);
    if (cam && box && inside(box, area)) {
      best = cam;
      center = cam.center;
      lo = zoom;
    } else {
      hi = zoom;
    }
  }
  return best;
}

/**
 * The corners of the smallest convex shape around the points (Andrew's monotone chain). A camera draws straight lines
 * straight, so the rest of the points never reach further on screen than these: a border of thousands of points is
 * framed by a few dozen.
 */
export function hull(points: readonly Mercator[]): Mercator[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const lower = chain(sorted);
  const upper = chain(sorted.reverse());
  // each chain ends where the other starts
  return sorted.length < 2 ? sorted : [...lower.slice(0, -1), ...upper.slice(0, -1)];
}

/** One side of the hull: the points, taken in order, that keep turning the same way. */
function chain(sorted: readonly Mercator[]): Mercator[] {
  const side: Mercator[] = [];
  for (const p of sorted) {
    while (side.length > 1 && turn(side[side.length - 2]!, side[side.length - 1]!, p) <= 0) side.pop();
    side.push(p);
  }
  return side;
}

/** Positive when the way from `a` over `b` to `c` turns left, zero when it goes straight on. */
const turn = (a: Mercator, b: Mercator, c: Mercator) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

const distance = (view: Viewport) => (0.5 * view.height) / Math.tan(rad(view.fov) / 2);

function middle(points: readonly Mercator[]): Mercator {
  const xs = points.map((p) => p[0]);
  const ys = points.map((p) => p[1]);
  return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2];
}

function screenBox(cam: Camera, points: readonly Mercator[], view: Viewport): Box | null {
  const box: Box = { left: Infinity, right: -Infinity, top: Infinity, bottom: -Infinity };
  for (const p of points) {
    const xy = projectTilted(p, cam, view);
    if (!xy) return null;
    box.left = Math.min(box.left, xy[0]);
    box.right = Math.max(box.right, xy[0]);
    box.top = Math.min(box.top, xy[1]);
    box.bottom = Math.max(box.bottom, xy[1]);
  }
  return box;
}

const inside = (box: Box, area: Box) =>
  box.left >= area.left - 0.5 && box.right <= area.right + 0.5 && box.top >= area.top - 0.5 && box.bottom <= area.bottom + 0.5;

/** Move the camera until the points' screen box sits in the middle of the free area. */
function centre(cam: Camera, points: readonly Mercator[], view: Viewport, area: Box): Camera | null {
  let c = cam;
  for (let i = 0; i < CENTRING; i++) {
    const box = screenBox(c, points, view);
    if (!box) return null;
    const dx = (area.left + area.right - box.left - box.right) / 2;
    const dy = (area.top + area.bottom - box.top - box.bottom) / 2;
    if (Math.abs(dx) < 0.05 && Math.abs(dy) < 0.05) break;
    c = { ...c, center: shifted(c, dx, dy) };
  }
  return c;
}

/**
 * Camera centre that moves the picture by (dx, dy) screen px, as seen at the centre of the screen: the camera goes the
 * other way, sideways by dx and forwards by dy / cos(pitch). Repeated, this converges on the off-centre parts too.
 */
function shifted(cam: Camera, dx: number, dy: number): Mercator {
  const size = TILE_PIXELS * 2 ** cam.zoom;
  const b = rad(cam.bearing);
  const side = -dx;
  const ahead = dy / Math.cos(rad(cam.pitch));
  // back from the turned map to east/south
  const east = side * Math.cos(b) + ahead * Math.sin(b);
  const south = side * Math.sin(b) - ahead * Math.cos(b);
  return [cam.center[0] + east / size, cam.center[1] + south / size];
}
