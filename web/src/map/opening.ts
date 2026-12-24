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

/** As much of the map as waiting for it takes. */
interface RestingMap {
  once: (event: 'idle', run: () => void) => unknown;
  triggerRepaint: () => void;
}

/**
 * Resolves once every one of `parts` has settled and the map has loaded and drawn all that its view needs: what moves
 * after that moves without a hitch. A slow device or network keeps the reader waiting `cap` ms at most.
 */
export async function mapAtRest(map: RestingMap, parts: readonly Promise<unknown>[], cap: number): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<void>((resolve) => {
    timer = setTimeout(resolve, cap);
  });
  const rest = Promise.allSettled(parts).then(
    () =>
      new Promise<void>((resolve) => {
        map.once('idle', resolve);
        map.triggerRepaint(); // a map that is at rest already says so once more
      }),
  );
  await Promise.race([rest, late]);
  clearTimeout(timer);
}
