import { describe, expect, it } from 'vitest';
import { labelPoint, placeLabels, polygonsOf, type PolygonRings } from './labels';

function contains([x, y]: [number, number], ring: [number, number][]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i] as [number, number];
    const [xj, yj] = ring[j] as [number, number];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

describe('labelPoint', () => {
  it('puts the label of a concave U shape inside one of its arms, never in the notch', () => {
    // U shape: the bbox centre (-86, 14.5) lies in the notch, outside the polygon
    const u: PolygonRings = [[[-88, 13], [-84, 13], [-84, 16], [-85, 16], [-85, 14], [-87, 14], [-87, 16], [-88, 16], [-88, 13]]];
    const p = labelPoint([u]);
    expect(contains(p, u[0] as [number, number][])).toBe(true);
  });

  it('uses the largest polygon of a multipolygon (main island, not the islets)', () => {
    const big: PolygonRings = [[[-86.6, 16.25], [-86.2, 16.25], [-86.2, 16.45], [-86.6, 16.45], [-86.6, 16.25]]];
    const islet: PolygonRings = [[[-85.9, 16.4], [-85.88, 16.4], [-85.88, 16.42], [-85.9, 16.42], [-85.9, 16.4]]];
    const [lon] = labelPoint([islet, big]);
    expect(lon).toBeGreaterThan(-86.6);
    expect(lon).toBeLessThan(-86.2);
  });

  it('reads Polygon and MultiPolygon geometries and ignores anything else', () => {
    expect(polygonsOf({ type: 'Polygon', coordinates: [[[0, 0], [1, 0], [1, 1], [0, 0]]] })).toHaveLength(1);
    expect(polygonsOf({ type: 'MultiPolygon', coordinates: [[[[0, 0], [1, 0], [1, 1], [0, 0]]], [[[2, 2], [3, 2], [3, 3], [2, 2]]]] })).toHaveLength(2);
    expect(polygonsOf({ type: 'Point', coordinates: [0, 0] })).toEqual([]);
    expect(polygonsOf(null)).toEqual([]);
  });
});

/** The search as it is defined: every point of every grid, measured against the whole outline. */
function plainSearch(outline: PolygonRings, steps = 24, refinements = 3): [number, number] {
  const [xs, ys] = [outline[0]!.map((p) => p[0]), outline[0]!.map((p) => p[1])];
  const [w, e, s, n] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const k = Math.cos((((s + n) / 2) * Math.PI) / 180);
  const rings = outline.map((r) => r.map(([x, y]) => [x * k, y] as [number, number]));
  const depth = (x: number, y: number): number => {
    let min = Infinity;
    let hits = 0;
    for (const ring of rings) {
      ring.forEach((a, i) => {
        const b = ring[(i + ring.length - 1) % ring.length]!;
        const [dx, dy] = [b[0] - a[0], b[1] - a[1]];
        const t = dx || dy ? Math.min(1, Math.max(0, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy))) : 0;
        min = Math.min(min, Math.hypot(x - a[0] - t * dx, y - a[1] - t * dy));
      });
      if (contains([x, y], ring)) hits++;
    }
    return hits % 2 ? min : -min;
  };
  let [cx, cy, halfW, halfH] = [((w + e) / 2) * k, (s + n) / 2, ((e - w) / 2) * k, (n - s) / 2];
  let best = { x: cx, y: cy, d: depth(cx, cy) };
  for (let r = 0; r <= refinements; r++) {
    for (let i = 0; i <= steps; i++) {
      for (let j = 0; j <= steps; j++) {
        const [x, y] = [cx - halfW + (2 * halfW * i) / steps, cy - halfH + (2 * halfH * j) / steps];
        const d = depth(x, y);
        if (d > best.d) best = { x, y, d };
      }
    }
    [cx, cy, halfW, halfH] = [best.x, best.y, halfW / (steps / 4), halfH / (steps / 4)];
  }
  return [best.x / k, best.y];
}

describe('the search for the label point', () => {
  /** An uneven star: arms and notches of every size, sometimes with a hole. */
  const blob = (seed: number): PolygonRings => {
    let state = seed * 7919 + 1;
    const random = () => (state = (state * 48271) % 2147483647) / 2147483647;
    const ring = (radius: number, points: number): [number, number][] => {
      const r = Array.from({ length: points }, (_, i): [number, number] => {
        const [a, d] = [(i / points) * 2 * Math.PI, radius * (0.35 + 0.65 * random())];
        return [-86 + d * Math.cos(a), 14.5 + d * Math.sin(a)];
      });
      return [...r, r[0]!];
    };
    return seed % 3 ? [ring(1, 12 + seed)] : [ring(1, 12 + seed), ring(0.2, 9)];
  };

  it('finds the very point the plain search finds', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const shape = blob(seed);
      const [found, expected] = [labelPoint([shape]), plainSearch(shape)];
      expect(found[0], `shape ${seed}`).toBeCloseTo(expected[0], 9);
      expect(found[1], `shape ${seed}`).toBeCloseTo(expected[1], 9);
    }
  });
});

describe('placeLabels', () => {
  const box = (id: string, x: number, priority: number, force = false) => ({ id, x, y: 50, w: 60, h: 14, priority, force });

  it('hides the lower-priority label of two that overlap', () => {
    expect([...placeLabels([box('a', 100, 1), box('b', 120, 2)])]).toEqual(['b']);
  });

  it('shows labels that do not overlap', () => {
    expect(placeLabels([box('a', 100, 1), box('b', 300, 2)]).size).toBe(2);
  });

  it('always shows a forced label (the selected department), even over a higher-priority one', () => {
    const shown = placeLabels([box('big', 100, 10), box('selected', 110, 1, true)]);
    expect(shown.has('selected')).toBe(true);
    expect(shown.has('big')).toBe(false);
  });
});
