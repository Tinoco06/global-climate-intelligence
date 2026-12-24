import { afterEach, describe, expect, it, vi } from 'vitest';
import { bilinear, blockPixels, decodeTerrarium, elevationsOf, parseTileKey, raiseBlock, ringsBox, tileMeets, tilePixel } from './blockDem';
import type { Ring } from './geometry';
import type { TerrainIndex } from './terrain';

/** One terrarium pixel for a whole number of metres. */
const terrarium = (metres: number): number[] => {
  const v = metres + 32768;
  return [v >> 8, v & 255, 0, 255];
};

describe('parseTileKey', () => {
  it('reads z/x/y inside the zoom level', () => {
    expect(parseTileKey('7/33/58')).toEqual({ z: 7, x: 33, y: 58 });
  });

  it('refuses anything else', () => {
    for (const key of ['7/128/0', '7/0/128', '../7/1/1', '7/1', '7/1/1.png', 'a/b/c']) expect(parseTileKey(key)).toBeNull();
  });
});

describe('tilePixel', () => {
  it('places a point in its tile, from the top left corner', () => {
    expect(tilePixel([-180, 0], { z: 0, x: 0, y: 0 }, 256)).toEqual([0, 128]);
    const [x, y] = tilePixel([0, 0], { z: 1, x: 1, y: 1 }, 256);
    expect(x).toBeCloseTo(0, 9);
    expect(y).toBeCloseTo(0, 9);
  });
});

describe('ringsBox and tileMeets', () => {
  const honduras: Ring = [
    [-89.35, 13.5],
    [-83.15, 15.0],
    [-85.0, 16.5],
    [-89.35, 13.5],
  ];

  it('boxes every ring', () => {
    expect(ringsBox([honduras, [[-83.9, 17.4], [-83.8, 17.4], [-83.8, 17.3], [-83.9, 17.4]]])).toEqual([-89.35, 13.5, -83.15, 17.4]);
  });

  it('tells the tiles that can hold the outline from those that cannot', () => {
    const box = ringsBox([honduras]);
    expect(tileMeets(box, { z: 5, x: 8, y: 14 })).toBe(true); // covers 90°W–78.75°W, 11.2°N–21.9°N
    expect(tileMeets(box, { z: 5, x: 9, y: 14 })).toBe(false); // starts at 78.75°W
    expect(tileMeets(box, { z: 5, x: 8, y: 13 })).toBe(false); // north of 21.9°N
  });
});

describe('raiseBlock', () => {
  it('raises the ground inside the outline by the base and lays the table flat outside', () => {
    const rgba = new Uint8ClampedArray([...terrarium(1500), ...terrarium(800), ...terrarium(-30), ...terrarium(0)]);
    const inside = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0, 0, 0, 0, 200, 0, 0, 0, 100]);
    const out = raiseBlock(rgba, inside, 4000);
    expect(Array.from(elevationsOf(out))).toEqual([5500, 0, 4000, 0]); // below sea level counts as 0 m
    expect(Array.from(out.filter((_, i) => i % 4 === 3))).toEqual([255, 255, 255, 255]);
    expect(Array.from(rgba.slice(0, 4))).toEqual(terrarium(1500)); // the source is left as it was
  });

  it('makes open sea, which is not published, the base alone inside the outline', () => {
    const inside = new Uint8ClampedArray([0, 0, 0, 255, 0, 0, 0, 0]);
    expect(Array.from(elevationsOf(raiseBlock(null, inside, 4000)))).toEqual([4000, 0]);
  });
});

describe('decodeTerrarium and bilinear', () => {
  it('decodes metres, with the fraction in blue', () => {
    expect(decodeTerrarium(128, 0, 0)).toBe(0);
    expect(decodeTerrarium(133, 220, 128)).toBe(1500.5);
  });

  it('interpolates between pixel centres', () => {
    const grid = [
      [0, 100],
      [200, 300],
    ];
    const at = (x: number, y: number) => grid[Math.min(1, Math.max(0, y))]![Math.min(1, Math.max(0, x))]!;
    expect(bilinear(at, 0, 0)).toBe(0);
    expect(bilinear(at, 0.5, 0)).toBe(50);
    expect(bilinear(at, 0.5, 0.5)).toBe(150);
    expect(bilinear(at, 1, 1)).toBe(300);
  });
});

describe('blockPixels', () => {
  /** a square over the middle of Honduras; tile 6/16/29 holds it, 6/0/0 lies far away */
  const country: Ring[] = [[[-87, 14], [-86, 14], [-86, 15], [-87, 15], [-87, 14]]];
  const index = { tileSize: 2, tiles: new Map([['6/16/29', { sha256: '', bytes: 0 }]]) } as unknown as TerrainIndex;

  afterEach(() => vi.unstubAllGlobals());

  it('lays the bare table away from the country, without asking for anything', async () => {
    const fetched = vi.fn();
    vi.stubGlobal('fetch', fetched);
    expect([...elevationsOf(await blockPixels(index, country)('6/0/0'))]).toEqual([0, 0, 0, 0]);
    expect(fetched).not.toHaveBeenCalled();
  });

  it('shares the work on a tile between those who ask, and does not keep one that failed', async () => {
    const fetched = vi.fn(async () => ({ ok: false, status: 500 }));
    vi.stubGlobal('fetch', fetched);
    const pixels = blockPixels(index, country);
    const both = await Promise.allSettled([pixels('6/16/29'), pixels('6/16/29')]);
    expect(both.map((r) => r.status)).toEqual(['rejected', 'rejected']);
    expect(fetched).toHaveBeenCalledTimes(1);
    await expect(pixels('6/16/29')).rejects.toMatchObject({ status: 500 });
    expect(fetched).toHaveBeenCalledTimes(2);
  });

  it('stops the download of a tile nobody waits for any more', async () => {
    const signals: AbortSignal[] = [];
    vi.stubGlobal('fetch', (_: string, { signal }: { signal: AbortSignal }) => {
      signals.push(signal);
      return new Promise((_ok, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
    });
    const abort = new AbortController();
    const tile = blockPixels(index, country)('6/16/29', abort.signal);
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    abort.abort();
    await expect(tile).rejects.toMatchObject({ name: 'AbortError' });
    expect(signals[0]?.aborted).toBe(true);
  });
});
