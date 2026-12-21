import { describe, expect, it } from 'vitest';
import { avoidRects, measurePadding, targetPoints } from './camera';
import { lngLat, type Mercator } from './tiltedFit';

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The parts of an element that the camera helpers read. */
interface FakeElement {
  dataset: Record<string, string>;
  getBoundingClientRect: () => Box;
  querySelectorAll: (selector: string) => FakeElement[];
}

function fake(box: Box, dataset: Record<string, string> = {}, children: FakeElement[] = []): FakeElement {
  return {
    dataset,
    getBoundingClientRect: () => box,
    querySelectorAll: (selector) => {
      const attr = /^\[data-([a-z]+)\]$/.exec(selector)?.[1];
      return attr ? children.filter((c) => attr in c.dataset) : [];
    },
  };
}

const asElement = (el: FakeElement | null): HTMLElement | null => el as unknown as HTMLElement | null;

describe('measurePadding', () => {
  const map = fake({ left: 0, top: 0, right: 1000, bottom: 800 });

  it('keeps the camera clear of every element marked data-obstruct, plus a margin', () => {
    const chrome = fake({ left: 0, top: 0, right: 1000, bottom: 800 }, {}, [
      fake({ left: 0, top: 0, right: 1000, bottom: 100 }, { obstruct: 'top' }),
      fake({ left: 0, top: 100, right: 300, bottom: 800 }, { obstruct: 'left' }),
      fake({ left: 900, top: 300, right: 1000, bottom: 400 }, { avoid: '' }),
    ]);
    expect(measurePadding(asElement(map)!, [asElement(chrome)])).toEqual({ top: 120, bottom: 20, left: 320, right: 20 });
  });

  it('ignores missing roots and unknown sides', () => {
    const chrome = fake({ left: 0, top: 0, right: 1000, bottom: 800 }, {}, [
      fake({ left: 0, top: 0, right: 1000, bottom: 300 }, { obstruct: 'middle' }),
    ]);
    expect(measurePadding(asElement(map)!, [null, asElement(chrome)])).toEqual({ top: 20, bottom: 20, left: 20, right: 20 });
  });
});

describe('avoidRects', () => {
  it('returns the data-avoid elements in container pixels', () => {
    const map = fake({ left: 100, top: 50, right: 1100, bottom: 850 });
    const chrome = fake({ left: 0, top: 0, right: 1200, bottom: 900 }, {}, [
      fake({ left: 120, top: 700, right: 400, bottom: 840 }, { avoid: '' }),
      fake({ left: 0, top: 0, right: 1200, bottom: 60 }, { obstruct: 'top' }),
    ]);
    const stage = fake({ left: 100, top: 50, right: 1100, bottom: 850 }, {}, [
      fake({ left: 1000, top: 100, right: 1090, bottom: 300 }, { avoid: 'right' }),
    ]);
    expect(avoidRects(asElement(map)!, [asElement(chrome), null, asElement(stage)])).toEqual([
      { left: 20, top: 650, right: 300, bottom: 790 },
      { left: 900, top: 50, right: 990, bottom: 250 },
    ]);
  });

  it('has nothing to avoid without chrome', () => {
    expect(avoidRects(asElement(fake({ left: 0, top: 0, right: 10, bottom: 10 }))!, [null])).toEqual([]);
  });
});

describe('targetPoints', () => {
  const square = (w: number, s: number, e: number, n: number) => ({
    type: 'Polygon',
    coordinates: [
      [
        [w, s],
        [e, s],
        [e, n],
        [w, n],
        [w, s],
      ],
    ],
  });
  const feature = (id: string, level: string, geometry: unknown) => ({ type: 'Feature', properties: { id, level, name: id }, geometry });
  const boundaries = {
    type: 'FeatureCollection',
    features: [feature('HN', 'country', square(-89, 13, -83, 16)), feature('HN01', 'department', square(-88, 14, -87, 15)), feature('HN02', 'department', square(-86, 13.5, -85, 14))],
  } as unknown as Parameters<typeof targetPoints>[0];
  const lons = (points: readonly Mercator[]) => points.map((p) => Math.round(lngLat(p)[0]));

  it('gives the outline of what the camera frames: the country, a department, or the corridor', () => {
    expect(new Set(lons(targetPoints(boundaries, 'HN', null)))).toEqual(new Set([-89, -83]));
    expect(new Set(lons(targetPoints(boundaries, 'HN01', null)))).toEqual(new Set([-88, -87]));
    expect(new Set(lons(targetPoints(boundaries, 'corridor', ['HN01', 'HN02'])))).toEqual(new Set([-88, -87, -86, -85]));
  });

  it('falls back to the country for an unknown target', () => {
    expect(new Set(lons(targetPoints(boundaries, 'nowhere', null)))).toEqual(new Set([-89, -83]));
  });

  it('thins very long outlines', () => {
    const ring = Array.from({ length: 20001 }, (_, i) => [-89 + (6 * i) / 20000, 13]);
    const long = { type: 'FeatureCollection', features: [feature('HN', 'country', { type: 'Polygon', coordinates: [ring] })] } as unknown as Parameters<
      typeof targetPoints
    >[0];
    const points = targetPoints(long, 'HN', null);
    expect(points.length).toBeLessThanOrEqual(2000);
    expect(points.length).toBeGreaterThan(1000);
  });
});
