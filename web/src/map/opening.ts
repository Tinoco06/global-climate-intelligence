import { HONDURAS_BOUNDS, type Bbox } from '../domain/scope';
import { REVEAL_FEATHER_DEG } from './gl/shaders';

/** Centre of a box (Honduras by default): where the opening shows the data first. */
export function openingCenter(box: Bbox = HONDURAS_BOUNDS): [number, number] {
  const [w, s, e, n] = box;
  return [(w + e) / 2, (s + n) / 2];
}

/** Radius in degrees of the opening disc once it shows the whole box, its soft edge included. */
export function openingRadius(box: Bbox = HONDURAS_BOUNDS): number {
  const [w, s, e, n] = box;
  return Math.hypot((e - w) / 2, (n - s) / 2) + REVEAL_FEATHER_DEG;
}
