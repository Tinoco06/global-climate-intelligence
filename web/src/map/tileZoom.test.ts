import { afterEach, describe, expect, it, vi } from 'vitest';
import { Map as MapLibreMap, type CalculateTileZoomFunction } from 'maplibre-gl';
import { tileZoom } from './tileZoom';

/** MapLibre's own function, with the level of detail it uses where nothing else was asked for. */
function original(): CalculateTileZoomFunction {
  const source: { calculateTileZoom?: CalculateTileZoomFunction } = {};
  const map = { getSource: () => source, _update: () => undefined };
  MapLibreMap.prototype.setSourceTileLodParams.call(map as unknown as MapLibreMap, 9.314, 3, 'any');
  return source.calculateTileZoom!;
}

/** Cameras at several heights and angles over the map, each with tiles near and far. */
const VIEWS = [0, 20, 45, 55, 60, 85].flatMap((pitch) =>
  [0.0004, 0.01, 0.2].map((distance) => {
    const angle = (pitch * Math.PI) / 180;
    return { height: distance * Math.cos(angle), distance };
  }),
);
const TILES = [0, 0.0001, 0.003, 0.02, 0.5];

describe('tileZoom', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('gives every tile the zoom that MapLibre gives it, to the last digit', () => {
    const expected = original();
    for (const { height, distance } of VIEWS) {
      for (const fov of [36.87, 50]) {
        for (const zoom of [5.2, 6.64, 9.6]) {
          for (const far of TILES) expect(tileZoom(zoom, far, height, distance, fov)).toBe(expected(zoom, far, height, distance, fov));
        }
      }
    }
  });

  it('works out what all the tiles of a view have in common only once', () => {
    const pow = vi.spyOn(Math, 'pow');
    tileZoom(7, 0.01, 0.03, 0.05, 36.87);
    const once = pow.mock.calls.length;
    expect(once).toBeGreaterThan(0);
    for (const far of TILES) tileZoom(6, far, 0.03, 0.05, 36.87);
    expect(pow).toHaveBeenCalledTimes(once);
  });
});
