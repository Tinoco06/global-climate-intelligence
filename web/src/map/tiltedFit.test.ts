import { describe, expect, it } from 'vitest';
import { fitTilted, lngLat, mercator, projectTilted, type Camera, type Mercator, type Viewport } from './tiltedFit';

const VIEW: Viewport = { width: 1200, height: 800, padding: { top: 60, bottom: 140, left: 300, right: 80 }, fov: 36.87 };
const AREA = { left: 300, right: 1120, top: 60, bottom: 660 };

/** A place twice as wide as it is tall, about the shape of Honduras. */
const WIDE: Mercator[] = [
  mercator(-89.4, 12.9),
  mercator(-83.1, 12.9),
  mercator(-83.1, 16.1),
  mercator(-89.4, 16.1),
  mercator(-86.2, 14.5),
];

function screenBox(cam: Camera, points: readonly Mercator[]) {
  const xy = points.map((p) => projectTilted(p, cam, VIEW));
  if (xy.some((p) => p === null)) throw new Error('behind the camera');
  const xs = xy.map((p) => p![0]);
  const ys = xy.map((p) => p![1]);
  return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
}

describe('projectTilted', () => {
  it('puts the camera centre in the middle of the screen', () => {
    const cam: Camera = { center: mercator(-86, 14), zoom: 6, pitch: 55, bearing: -17 };
    const [x, y] = projectTilted(cam.center, cam, VIEW)!;
    expect(x).toBeCloseTo(600, 6);
    expect(y).toBeCloseTo(400, 6);
  });

  it('turns the map by the bearing: with east up, a place east of the centre is above it', () => {
    const cam: Camera = { center: mercator(-86, 14), zoom: 6, pitch: 0, bearing: 90 };
    const [x, y] = projectTilted(mercator(-85, 14), cam, VIEW)!;
    expect(x).toBeCloseTo(600, 3);
    expect(y).toBeLessThan(400);
  });

  it('draws the far side smaller than the near side when the camera leans in', () => {
    const cam: Camera = { center: mercator(-86, 14), zoom: 6, pitch: 55, bearing: 0 };
    const far = screenBox(cam, [mercator(-87, 15), mercator(-85, 15)]);
    const near = screenBox(cam, [mercator(-87, 13), mercator(-85, 13)]);
    expect(far.right - far.left).toBeLessThan(near.right - near.left);
  });

  it('returns null for ground behind the camera', () => {
    const cam: Camera = { center: mercator(-86, 14), zoom: 9, pitch: 60, bearing: 0 };
    expect(projectTilted(mercator(-86, 9), cam, VIEW)).toBeNull();
  });

  it('round-trips positions between longitude/latitude and Web Mercator', () => {
    const [lon, lat] = lngLat(mercator(-86.25, 14.08));
    expect(lon).toBeCloseTo(-86.25, 9);
    expect(lat).toBeCloseTo(14.08, 9);
  });
});

describe('fitTilted', () => {
  for (const tilt of [
    { pitch: 0, bearing: 0 },
    { pitch: 55, bearing: -17 },
    { pitch: 60, bearing: -17 },
  ]) {
    it(`keeps every point inside the free area, as large as it fits (pitch ${tilt.pitch})`, () => {
      const cam = fitTilted(WIDE, tilt, VIEW, 12)!;
      expect(cam.pitch).toBe(tilt.pitch);
      expect(cam.bearing).toBe(tilt.bearing);
      const box = screenBox(cam, WIDE);
      expect(box.left).toBeGreaterThanOrEqual(AREA.left - 0.5);
      expect(box.right).toBeLessThanOrEqual(AREA.right + 0.5);
      expect(box.top).toBeGreaterThanOrEqual(AREA.top - 0.5);
      expect(box.bottom).toBeLessThanOrEqual(AREA.bottom + 0.5);
      // tight: one pair of opposite sides touches the area
      const slackX = box.left - AREA.left + (AREA.right - box.right);
      const slackY = box.top - AREA.top + (AREA.bottom - box.bottom);
      expect(Math.min(slackX, slackY)).toBeLessThan(2);
      // centred in the free area
      expect((box.left + box.right) / 2).toBeCloseTo((AREA.left + AREA.right) / 2, 0);
      expect((box.top + box.bottom) / 2).toBeCloseTo((AREA.top + AREA.bottom) / 2, 0);
    });
  }

  it('frames a place larger once the camera leans in than a flat fit of the same place would', () => {
    const flat = fitTilted(WIDE, { pitch: 0, bearing: -17 }, VIEW, 12)!;
    const tilted = fitTilted(WIDE, { pitch: 55, bearing: -17 }, VIEW, 12)!;
    expect(tilted.zoom).toBeGreaterThan(flat.zoom);
  });

  it('never goes closer than the zoom limit', () => {
    const tiny: Mercator[] = [mercator(-86.001, 14), mercator(-86, 14.001)];
    expect(fitTilted(tiny, { pitch: 55, bearing: 0 }, VIEW, 8.6)!.zoom).toBeLessThanOrEqual(8.6);
  });

  it('gives up without points or without room', () => {
    expect(fitTilted([], { pitch: 55, bearing: 0 }, VIEW, 12)).toBeNull();
    const cramped: Viewport = { ...VIEW, padding: { top: 500, bottom: 500, left: 0, right: 0 } };
    expect(fitTilted(WIDE, { pitch: 55, bearing: 0 }, cramped, 12)).toBeNull();
  });
});
