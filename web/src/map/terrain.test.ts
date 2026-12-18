import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { loadTerrainIndex, parseTerrainIndex, readTerrainTile } from './terrain';

// the map library needs a browser; only the registration of the tile scheme uses it
vi.mock('maplibre-gl', () => ({ addProtocol: vi.fn() }));

const TILE = new Uint8Array([1, 2, 3, 4]);
const INDEX = {
  schema_version: '1.0.0',
  encoding: 'terrarium',
  tile_size: 256,
  min_zoom: 5,
  max_zoom: 10,
  bounds: [-97, 6.5, -75.5, 23],
  sources: [{ id: 'srtm', credit: 'SRTM data courtesy of the U.S. Geological Survey' }],
  tiles: { '5/8/14': { sha256: createHash('sha256').update(TILE).digest('hex'), bytes: TILE.length } },
};
const answer = (body: BodyInit | null, init?: ResponseInit) => (async () => new Response(body, init)) as unknown as typeof fetch;

describe('terrain index', () => {
  it('reads the format, the tiles and the credits', () => {
    const index = parseTerrainIndex(INDEX);
    expect([index.minZoom, index.maxZoom, index.tileSize]).toEqual([5, 10, 256]);
    expect(index.tiles.size).toBe(1);
    expect(index.info.credit).toContain('U.S. Geological Survey');
  });

  it('refuses what it does not understand, and elevation without credits', () => {
    for (const change of [{ schema_version: '2.0.0' }, { encoding: 'mapbox' }, { bounds: [1, 2, 3] }, { sources: [] }, { tiles: { '5/8/14': { sha256: 'x', bytes: 1 } } }, { tiles: { '../x': INDEX.tiles['5/8/14'] } }]) {
      expect(() => parseTerrainIndex({ ...INDEX, ...change }), JSON.stringify(change)).toThrow();
    }
  });

  it('reads the contour lines entry when there is one, and goes on without it when it is unreadable', () => {
    expect(parseTerrainIndex(INDEX).contours).toBeNull();
    expect(parseTerrainIndex(INDEX).info.contours).toBeNull();
    const contours = { file: 'contours.json', sha256: 'a'.repeat(64), bytes: 10, interval_m: 250, major_interval_m: 1000 };
    const index = parseTerrainIndex({ ...INDEX, contours });
    expect(index.contours?.file).toBe('contours.json');
    expect(index.info.contours).toEqual({ interval: 250, major: 1000 });
    expect(parseTerrainIndex({ ...INDEX, contours: { ...contours, file: '../x.json' } }).contours).toBeNull();
  });

  it('is optional: a missing or unreadable package means no relief', async () => {
    expect(await loadTerrainIndex(answer(null, { status: 404 }))).toBeNull();
    expect(await loadTerrainIndex(answer('<!doctype html>'))).toBeNull();
    expect(await loadTerrainIndex(answer(JSON.stringify(INDEX)))).not.toBeNull();
  });
});

describe('terrain tiles', () => {
  const index = parseTerrainIndex(INDEX);

  it('serves a listed tile whose checksum matches', async () => {
    expect(new Uint8Array(await readTerrainTile(index, '5/8/14', undefined, answer(TILE)))).toEqual(TILE);
  });

  it('rejects changed bytes, and reports an unlisted tile as missing so a lower zoom is used', async () => {
    await expect(readTerrainTile(index, '5/8/14', undefined, answer(new Uint8Array([1, 2, 3, 5])))).rejects.toThrow(/checksum/);
    await expect(readTerrainTile(index, '9/1/1', undefined, answer(TILE))).rejects.toMatchObject({ status: 404 });
  });
});
