import { describe, expect, it } from 'vitest';
import type { CatalogRegion } from '../types';
import { parseCoordinates, searchRegions } from './search';

const region = (id: string, name: string, extra: Partial<CatalogRegion> = {}): CatalogRegion => ({ id, name, level: 'department', demo: false, area_km2: 1, ...extra });
const REGIONS = [
  region('HN', 'Honduras', { level: 'country' }),
  region('HN-AT', 'Atlántida'),
  region('HN-CH', 'Choluteca', { demo: true }),
  region('HN-CR', 'Cortés'),
  region('HN-FM', 'Francisco Morazán'),
  region('HN-LP', 'La Paz'),
  region('HN-VA', 'Valle', { demo: true }),
];
const names = (text: string) => searchRegions(REGIONS, text).map((r) => r.name);

describe('place search', () => {
  it('offers the country, the case departments and then the rest when nothing is typed', () => {
    expect(names('')).toEqual(['Honduras', 'Choluteca', 'Valle', 'Atlántida', 'Cortés', 'Francisco Morazán', 'La Paz']);
  });

  it('ignores accents and case, and puts names that start with the text first', () => {
    expect(names('cortes')).toEqual(['Cortés']);
    expect(names('ATL')).toEqual(['Atlántida']);
    expect(names('mor')).toEqual(['Francisco Morazán']);
    expect(names('a')[0]).toBe('Atlántida');
  });

  it('finds nothing for a place GCI does not cover', () => {
    expect(names('managua')).toEqual([]);
  });
});

describe('coordinates', () => {
  it('reads both orders, and letters in Spanish and English', () => {
    const teg = { lat: 14.1, lon: -87.2 };
    for (const text of ['14.1, -87.2', '-87.2, 14.1', '14.1 -87.2', '14.1N 87.2W', '14.1° N, 87.2° O', '87.2 O; 14.1 N', '14.1, −87.2']) {
      expect(parseCoordinates(text), text).toEqual(teg);
    }
  });

  it('rejects text, single numbers and impossible positions', () => {
    for (const text of ['', 'Valle', '14.1', '14.1, 200', '95 N, 10 E', '14.1, -87.2, 3']) expect(parseCoordinates(text), text).toBeNull();
  });
});
