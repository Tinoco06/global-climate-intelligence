import { describe, expect, it } from 'vitest';
import { clearCenterFraction, exteriorRings, graticule, outsideVeil, paddingFor, signedArea, type Ring } from './geometry';

describe('graticule', () => {
  it('draws whole-degree meridians and parallels inside the box, straight and densified', () => {
    const g = graticule([-93, 10.5, -79.5, 19.5]);
    const meridians = g.features.filter((f) => f.properties.kind === 'meridian').map((f) => f.properties.deg);
    const parallels = g.features.filter((f) => f.properties.kind === 'parallel').map((f) => f.properties.deg);
    expect(meridians[0]).toBe(-93);
    expect(meridians[meridians.length - 1]).toBe(-80);
    expect(parallels).toEqual([11, 12, 13, 14, 15, 16, 17, 18, 19]);
    for (const f of g.features) {
      const c = f.geometry.coordinates;
      expect(c.length).toBeGreaterThan(2);
      for (const [lon, lat] of c) {
        expect(lon).toBeGreaterThanOrEqual(-93);
        expect(lon).toBeLessThanOrEqual(-79.5);
        expect(lat).toBeGreaterThanOrEqual(10.5);
        expect(lat).toBeLessThanOrEqual(19.5);
      }
    }
  });
});

describe('camera padding', () => {
  const map = { left: 0, top: 0, right: 1440, bottom: 900 };

  it('clears the chrome on every side', () => {
    const p = paddingFor(map, [
      { side: 'top', rect: { left: 100, top: 68, right: 520, bottom: 200 } },
      { side: 'left', rect: { left: 12, top: 68, right: 88, bottom: 500 } },
      { side: 'right', rect: { left: 1024, top: 68, right: 1428, bottom: 888 } },
      { side: 'bottom', rect: { left: 12, top: 776, right: 1012, bottom: 888 } },
    ]);
    expect(p).toEqual({ top: 216, left: 104, right: 432, bottom: 140 });
  });

  it('ignores hidden or off-map obstructions', () => {
    const p = paddingFor(map, [
      { side: 'right', rect: { left: 1500, top: 0, right: 1900, bottom: 900 } },
      { side: 'top', rect: { left: 0, top: 0, right: 0, bottom: 0 } },
    ]);
    expect(p).toEqual({ top: 16, bottom: 16, left: 16, right: 16 });
  });

  it('keeps a minimum span of map when the chrome is larger than the screen', () => {
    const small = { left: 0, top: 0, right: 390, bottom: 300 };
    const p = paddingFor(small, [
      { side: 'top', rect: { left: 0, top: 0, right: 390, bottom: 150 } },
      { side: 'bottom', rect: { left: 0, top: 120, right: 390, bottom: 300 } },
    ]);
    expect(300 - p.top - p.bottom).toBeGreaterThanOrEqual(160);
    expect(p.top).toBeGreaterThan(0);
  });
});

describe('clearCenterFraction', () => {
  const map = { left: 0, top: 0, right: 1440, bottom: 900 };

  it('puts the point midway across the span the chrome leaves clear', () => {
    // rail up to 104 px, panel from 1024 px: the clear span is 104–1024, its middle 564
    expect(clearCenterFraction(map, { left: 104, right: 1024 })).toBeCloseTo(564 / 1440, 6);
  });

  it('measures from the map, not the window', () => {
    expect(clearCenterFraction({ left: 100, top: 0, right: 1100, bottom: 900 }, { left: 300, right: 900 })).toBeCloseTo(0.5, 6);
  });

  it('falls back to the middle when the span is missing or degenerate', () => {
    expect(clearCenterFraction(map, null)).toBe(0.5);
    expect(clearCenterFraction(map, { left: 800, right: 700 })).toBe(0.5);
    expect(clearCenterFraction({ left: 0, top: 0, right: 0, bottom: 0 }, { left: 0, right: 10 })).toBe(0.5);
  });

  it('keeps the divider off the very edges', () => {
    expect(clearCenterFraction(map, { left: 0, right: 40 })).toBeGreaterThanOrEqual(0.1);
    expect(clearCenterFraction(map, { left: 1400, right: 1440 })).toBeLessThanOrEqual(0.9);
  });
});

// a 2° square "country" and a small island, wound clockwise to check the veil fixes orientation
const SQUARE: Ring = [[-88, 14], [-88, 16], [-86, 16], [-86, 14], [-88, 14]];
const ISLAND: Ring = [[-85.5, 17], [-85.5, 17.4], [-85.1, 17.4], [-85.1, 17], [-85.5, 17]];

describe('exteriorRings', () => {
  it('takes the outer ring of every polygon and ignores holes', () => {
    const hole: Ring = [[-87.5, 14.5], [-86.5, 14.5], [-86.5, 15.5], [-87.5, 15.5], [-87.5, 14.5]];
    expect(exteriorRings({ type: 'Polygon', coordinates: [SQUARE, hole] })).toEqual([SQUARE]);
    expect(exteriorRings({ type: 'MultiPolygon', coordinates: [[SQUARE], [ISLAND]] })).toEqual([SQUARE, ISLAND]);
  });
});

describe('outsideVeil', () => {
  it('covers the box with one hole per ring, outer ring counter-clockwise and holes clockwise', () => {
    const v = outsideVeil([-93, 10.5, -79.5, 19.5], [SQUARE, ISLAND]);
    const [outer, ...holes] = v.geometry.coordinates;
    expect(outer).toEqual([[-93, 10.5], [-79.5, 10.5], [-79.5, 19.5], [-93, 19.5], [-93, 10.5]]);
    expect(signedArea(outer!)).toBeGreaterThan(0);
    expect(holes).toHaveLength(2);
    for (const h of holes) expect(signedArea(h)).toBeLessThan(0);
  });

  it('keeps holes that are already clockwise as they are', () => {
    const cw: Ring = [[-88, 14], [-88, 16], [-86, 16], [-86, 14], [-88, 14]];
    expect(signedArea(cw)).toBeLessThan(0);
    expect(outsideVeil([-93, 10.5, -79.5, 19.5], [cw]).geometry.coordinates[1]).toEqual(cw);
  });
});

describe('graticule outside the country', () => {
  const box: [number, number, number, number] = [-93, 10.5, -79.5, 19.5];

  it('cuts a meridian exactly where it enters and leaves the country', () => {
    const g = graticule(box, 1, [SQUARE]);
    const m87 = g.features.filter((f) => f.properties.kind === 'meridian' && f.properties.deg === -87);
    expect(m87).toHaveLength(2);
    const [a, b] = m87.map((f) => f.geometry.coordinates);
    expect(a![0]).toEqual([-87, 10.5]);
    expect(a![a!.length - 1]).toEqual([-87, 14]);
    expect(b![0]).toEqual([-87, 16]);
    expect(b![b!.length - 1]).toEqual([-87, 19.5]);
  });

  it('cuts a parallel the same way and leaves lines that miss the country whole', () => {
    const g = graticule(box, 1, [SQUARE]);
    const p15 = g.features.filter((f) => f.properties.kind === 'parallel' && f.properties.deg === 15).map((f) => f.geometry.coordinates);
    expect(p15).toHaveLength(2);
    expect(p15[0]![p15[0]!.length - 1]).toEqual([-88, 15]);
    expect(p15[1]![0]).toEqual([-86, 15]);
    expect(g.features.filter((f) => f.properties.kind === 'meridian' && f.properties.deg === -90)).toHaveLength(1);
  });

  it('never draws a vertex inside the country', () => {
    const g = graticule(box, 1, [SQUARE, ISLAND]);
    for (const f of g.features)
      for (const [x, y] of f.geometry.coordinates) expect(x > -88 && x < -86 && y > 14 && y < 16).toBe(false);
  });
});
