import type { CalculateTileZoomFunction } from 'maplibre-gl';

/** MapLibre's own level of detail: zoom levels between the reader and the horizon, and tiles seen leaning per tile seen from above. */
const ZOOM_LEVELS = 9.314;
const TILE_RATIO = 3;
/** Angle at which MapLibre puts the horizon. */
const HORIZON = 89.25;

const radians = (degrees: number): number => (degrees * Math.PI) / 180;
const zoomOf = (scale: number): number => Math.log(scale) / Math.LN2;

/** Definite integral of cos(x)^p, by the midpoint rule in ten steps. */
function integralOfCosPower(p: number, from: number, to: number): number {
  const steps = 10;
  const dx = (to - from) / steps;
  let sum = 0;
  for (let i = 0; i < steps; i++) sum += dx * Math.pow(Math.cos(from + ((i + 0.5) / steps) * (to - from)), p);
  return sum;
}

/** What the zoom of a tile takes from the camera alone. */
interface View {
  height: number;
  distance: number;
  fov: number;
  /** how fast the zoom falls towards the horizon */
  fall: number;
  /** the least cosine that still counts as the middle of the screen */
  middle: number;
  /** zoom taken off everywhere, so that a leaning camera does not ask for too many tiles */
  less: number;
}

function viewOf(height: number, distance: number, fov: number): View {
  const half = radians(fov / 2);
  const horizon = radians(HORIZON);
  const fall = 2 * ((ZOOM_LEVELS - 1) / zoomOf(Math.cos(radians(HORIZON - fov)) / Math.cos(horizon)) - 1);
  const pitch = Math.acos(height / distance);
  const highest = Math.min(horizon, pitch + half);
  const lowest = Math.min(highest, pitch - half);
  const fromAbove = 2 * integralOfCosPower(fall - 1, 0, half);
  const leaning = integralOfCosPower(fall - 1, lowest, highest);
  return { height, distance, fov, fall, middle: Math.max(0.5, Math.cos(half)), less: zoomOf(Math.max(1, leaning / fromAbove / TILE_RATIO)) / 2 };
}

let view: View | null = null;

/**
 * The zoom that a source loads a tile at, by its distance from the camera: MapLibre 6.22's own formula
 * (createCalculateTileZoomFunction) with the same results. MapLibre works all of it out for every tile of every source
 * in each frame in which the camera moves. Its two integrals are the same for all of them, and are kept here.
 */
export const tileZoom: CalculateTileZoomFunction = (zoom, distance2d, height, distance, fov) => {
  if (!view || view.height !== height || view.distance !== distance || view.fov !== fov) view = viewOf(height, distance, fov);
  const byDistance = zoomOf(distance / Math.hypot(distance2d, height) / view.middle);
  const byAngle = (view.fall * zoomOf(Math.cos(Math.atan(distance2d / height)))) / 2;
  return zoom + byDistance + byAngle - view.less;
};
