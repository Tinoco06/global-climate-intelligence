import { describe, expect, it } from 'vitest';
import { tinyPackage } from '../__fixtures__/tiny';
import { readFileSync } from 'node:fs';
import { corridorRegions, HONDURAS_BOUNDS, MAP_MAX_BOUNDS, regionBounds, scopeOf, unionBounds } from './scope';

describe('scope', () => {
  it('derives the scope from the view and the region', () => {
    expect(scopeOf('explore', 'HN')).toBe('national');
    expect(scopeOf('risks', 'HN-CH')).toBe('department');
    expect(scopeOf('territory', 'HN')).toBe('corridor');
  });

  it('takes the Dry Corridor departments from the engine demo flag only', async () => {
    const pkg = await tinyPackage();
    expect(corridorRegions(pkg.catalog).map((r) => r.id)).toEqual(['HN-CH', 'HN-VA']);
  });
});

describe('bounds', () => {
  it('frames Honduras for the country and for an unknown id', async () => {
    const pkg = await tinyPackage();
    expect(regionBounds(pkg.boundaries, 'HN')).toEqual(HONDURAS_BOUNDS);
    expect(regionBounds(pkg.boundaries, 'HN-XX')).toEqual(HONDURAS_BOUNDS);
  });

  it('joins boxes', () => {
    expect(unionBounds([[-88, 13, -87, 14], [-87.5, 12.5, -86, 13.5]])).toEqual([-88, 12.5, -86, 14]);
    expect(unionBounds([])).toEqual(HONDURAS_BOUNDS);
  });
});

describe('map extent', () => {
  it('leaves room around Honduras on every side, so narrow screens can frame the whole country', () => {
    const [w, s, e, n] = MAP_MAX_BOUNDS;
    const [hw, hs, he, hn] = HONDURAS_BOUNDS;
    for (const margin of [hw - w, hs - s, e - he, n - hn]) expect(margin).toBeGreaterThanOrEqual(6);
  });

  it("matches the engine's context window, so the neighbouring countries fill the whole map", () => {
    const config = readFileSync(new URL('../../../engine/src/gci_engine/config.py', import.meta.url), 'utf-8');
    const box = /^CONTEXT_BBOX = \(([^)]*)\)/m.exec(config)?.[1]?.split(',').map(Number);
    expect(box).toEqual(MAP_MAX_BOUNDS);
  });
});
