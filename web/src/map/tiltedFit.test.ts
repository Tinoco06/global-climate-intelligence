import { describe, expect, it } from 'vitest';
import { fitTilted, hull, lngLat, mercator, projectTilted, type Camera, type Mercator, type Viewport } from './tiltedFit';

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

describe('hull', () => {
  /** Repeatable positions around Honduras, in no order. */
  const scatter = (count: number, seed: number): Mercator[] => {
    let s = seed;
    const next = () => (s = (s * 48271) % 2147483647) / 2147483647;
    return Array.from({ length: count }, () => mercator(-89 + 6 * next() * next(), 13 + 3 * next()));
  };

  it('keeps the corners of a shape and nothing inside it or along its sides', () => {
    const square: Mercator[] = [[0, 0], [1, 0], [0.5, 0], [1, 1], [0.4, 0.6], [0, 1], [0, 0.5], [0, 0]];
    expect(hull(square).map((p) => p.join()).sort()).toEqual(['0,0', '0,1', '1,0', '1,1']);
  });

  it('hands back what is too small to have an inside', () => {
    expect(hull([])).toEqual([]);
    expect(hull([[0.2, 0.3]])).toEqual([[0.2, 0.3]]);
    expect(hull([[0.2, 0.3], [0.2, 0.3], [0.4, 0.1]]).length).toBe(2);
  });

  it('covers the same screen as all the points, from any camera that has them in front', () => {
    for (let seed = 1; seed <= 20; seed++) {
      const points = scatter(400, seed);
      const outline = hull(points);
      expect(outline.length).toBeLessThan(60);
      for (const pitch of [0, 35, 60]) {
        const cam: Camera = { center: mercator(-86, 14.5), zoom: 6, pitch, bearing: seed * 18 };
        const [few, all] = [screenBox(cam, outline), screenBox(cam, points)];
        for (const side of ['left', 'right', 'top', 'bottom'] as const) expect(few[side]).toBeCloseTo(all[side], 6);
      }
    }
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
