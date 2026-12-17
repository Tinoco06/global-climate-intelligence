import { describe, expect, it } from 'vitest';
import { tinyPackage } from '../__fixtures__/tiny';
import { corridorRegions, HONDURAS_BOUNDS, regionBounds, scopeOf, unionBounds } from './scope';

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
