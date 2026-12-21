import type { CatalogRegion } from '../types';

/** Lower case and without accents, so that "cortes" finds "Cortés". */
export const fold = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim();

/** How well a name matches: it starts with the query, one of its words does, or it contains it. Null: no match. */
function rank(name: string, query: string): number | null {
  const n = fold(name);
  if (n.startsWith(query)) return 0;
  if (n.split(/\s+/).some((word) => word.startsWith(query))) return 1;
  return n.includes(query) ? 2 : null;
}

/**
 * Places that match what was typed: the country and its departments, best match first. With nothing typed, the country,
 * then the departments of the Dry Corridor case, then the rest by name.
 */
export function searchRegions(regions: readonly CatalogRegion[], text: string): CatalogRegion[] {
  const query = fold(text);
  return regions
    .flatMap((region) => {
      const match = rank(region.name, query);
      return match === null ? [] : [{ region, match }];
    })
    .sort(
      (a, b) =>
        a.match - b.match ||
        Number(b.region.level === 'country') - Number(a.region.level === 'country') ||
        (query === '' ? Number(b.region.demo) - Number(a.region.demo) : 0) ||
        a.region.name.localeCompare(b.region.name, 'es'),
    )
    .map((r) => r.region);
}

export interface Coordinates {
  lon: number;
  lat: number;
}

const PAIR = /^([+\-−]?\d+(?:\.\d+)?)\s*°?\s*([NSEWO])?[\s,;]+([+\-−]?\d+(?:\.\d+)?)\s*°?\s*([NSEWO])?$/i;
/** Beyond this, a number without a letter cannot be the latitude of a place in Central America. */
const LATITUDE_LIMIT = 45;

/** Decimal coordinates in either order: "14.1, -87.2", "-87.2 14.1" or "14.1 N 87.2 O". Null when the text is not a pair. */
export function parseCoordinates(text: string): Coordinates | null {
  const m = PAIR.exec(text.trim());
  if (!m) return null;
  const signed = (digits: string, letter: string | undefined) => {
    const n = Number(digits.replace('−', '-'));
    return letter && /[SWO]/i.test(letter) ? -Math.abs(n) : n;
  };
  const a = signed(m[1]!, m[2]);
  const b = signed(m[3]!, m[4]);
  const lonFirst = m[2] ? /[EWO]/i.test(m[2]) : m[4] ? /[NS]/i.test(m[4]) : Math.abs(a) > LATITUDE_LIMIT && Math.abs(b) <= LATITUDE_LIMIT;
  const [lat, lon] = lonFirst ? [b, a] : [a, b];
  return Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lon, lat } : null;
}
