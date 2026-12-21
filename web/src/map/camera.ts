import type * as maplibregl from 'maplibre-gl';
import type { BoundaryProps, FeatureCollection } from '../types';
import { regionBounds, unionBounds, type Bbox } from '../domain/scope';
import { exteriorRings, paddingFor, type RectLike, type Side } from './geometry';
import { mercator, type Mercator } from './tiltedFit';

const SIDES: readonly Side[] = ['top', 'bottom', 'left', 'right'];
/** Space between the subject and the chrome around it, px. */
const MARGIN = 20;

/** Camera padding measured from the chrome that floats over the map: elements marked data-obstruct in `roots`. */
export function measurePadding(container: HTMLElement, roots: readonly (HTMLElement | null)[]): maplibregl.PaddingOptions {
  const items = roots.flatMap((root) =>
    root
      ? [...root.querySelectorAll<HTMLElement>('[data-obstruct]')].flatMap((el) => {
          const side = el.dataset.obstruct as Side;
          return SIDES.includes(side) ? [{ side, rect: el.getBoundingClientRect() }] : [];
        })
      : [],
  );
  return paddingFor(container.getBoundingClientRect(), items, MARGIN);
}

/** Chrome that the tooltip keeps clear of: elements marked data-avoid in `roots`, in container pixels. */
export function avoidRects(container: HTMLElement, roots: readonly (HTMLElement | null)[]): RectLike[] {
  const box = container.getBoundingClientRect();
  return roots.flatMap((root) =>
    root
      ? [...root.querySelectorAll<HTMLElement>('[data-avoid]')].map((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left - box.left, top: r.top - box.top, right: r.right - box.left, bottom: r.bottom - box.top };
        })
      : [],
  );
}

/** What the camera frames for a target: 'HN', 'corridor' (its departments together) or a department id. */
export function targetBounds(boundaries: FeatureCollection<BoundaryProps>, target: string, corridorIds: readonly string[] | null): Bbox {
  if (target === 'corridor' && corridorIds?.length) return unionBounds(corridorIds.map((id) => regionBounds(boundaries, id)));
  return regionBounds(boundaries, target);
}

export const toLngLatBounds = (b: Bbox): [[number, number], [number, number]] => [
  [b[0], b[1]],
  [b[2], b[3]],
];

/** Most outline points the tilted framing reads: closer than a pixel apart at any framing of Honduras. */
const MAX_POINTS = 2000;

/** Outline of what the camera frames, in Web Mercator: the country, a department, or the corridor's departments. */
export function targetPoints(boundaries: FeatureCollection<BoundaryProps>, target: string, corridorIds: readonly string[] | null): Mercator[] {
  const ids = target === 'corridor' && corridorIds?.length ? corridorIds : [target];
  const pick = boundaries.features.filter((f) => ids.includes(f.properties.id));
  const shapes = pick.length ? pick : boundaries.features.filter((f) => f.properties.level === 'country');
  const vertices = shapes.flatMap((f) => exteriorRings(f.geometry).flat());
  const stride = Math.ceil(vertices.length / MAX_POINTS);
  return vertices.filter((_, i) => i % stride === 0).map(([lon, lat]) => mercator(lon, lat));
}
