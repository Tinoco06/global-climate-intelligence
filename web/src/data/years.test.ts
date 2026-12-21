import { describe, expect, it } from 'vitest';
import { buildManifestV2, compendiumFile, ensoFile, ensoSection, rawFilesV2, rawFilesWithCompendium, rawFilesWithEnso } from '../__fixtures__/tiny';
import { fakeFetch } from '../__fixtures__/fetch';
import type { FetchLike } from './verified';
import { IntegrityError } from './integrity';
import { YearStore, loadStatsProgressively } from './years';
import type { ManifestV2 } from '../types';

const CELLS = { spc03: 2, spa03: 2 };

async function setup(opts: { files?: Record<string, string>; maxYears?: number; manifest?: (m: ManifestV2) => ManifestV2; wrap?: (f: FetchLike) => FetchLike } = {}) {
  const files = opts.files ?? rawFilesV2();
  const manifest = await buildManifestV2(rawFilesV2());
  const m = opts.manifest ? opts.manifest(manifest) : manifest;
  const calls: string[] = [];
  const base = fakeFetch(files, JSON.stringify(m), calls);
  const store = new YearStore(m, { base: '/data/', fetchFn: opts.wrap ? opts.wrap(base) : base, cellCounts: CELLS, ...(opts.maxYears ? { maxYears: opts.maxYears } : {}) });
  return { store, calls, files, manifest: m };
}

describe('YearStore', () => {
  it('returns the verified stats and values of a year', async () => {
    const { store, calls } = await setup();
    const e = await store.get('spc03', 2025);
    expect(e.year).toBe(2025);
    expect(e.stats.year).toBe(2025);
    expect(e.stats.dates).toHaveLength(36);
    expect(e.values.dates).toHaveLength(36);
    expect(Object.keys(e.verified).sort()).toEqual(['stats/spc03_2025.json', 'values/spc03_2025.json']);
    expect(calls.sort()).toEqual(['stats/spc03_2025.json', 'values/spc03_2025.json']);
  });

  it('checks size and SHA-256 BEFORE parsing: a tampered file is never parsed', async () => {
    const files = rawFilesV2();
    const original = files['stats/spc03_2025.json'] as string;
    // same size, different content; and not even valid JSON, so parsing first would raise a "parse" error
    const tampered = '#'.repeat(original.length);
    const { store } = await setup({ files: { ...files, 'stats/spc03_2025.json': tampered } });
    const err = await store.get('spc03', 2025).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(IntegrityError);
    expect(err).toMatchObject({ kind: 'checksum', path: 'stats/spc03_2025.json' });
  });

  it('rejects a file of another size', async () => {
    const files = rawFilesV2();
    const { store } = await setup({ files: { ...files, 'values/spa03_2025.json': '{}' } });
    await expect(store.get('spa03', 2025)).rejects.toMatchObject({ kind: 'size', path: 'values/spa03_2025.json' });
  });

  it('rejects a year that is not in the package, without any request', async () => {
    const { store, calls } = await setup();
    await expect(store.get('spc03', 1999)).rejects.toMatchObject({ name: 'IntegrityError', kind: 'schema' });
    await expect(store.get('spc03', 1999)).rejects.toThrow(/1999/);
    expect(calls).toEqual([]);
  });

  it('rejects a year listed in the manifest years whose files the manifest does not list', async () => {
    const { store } = await setup({ manifest: (m) => ({ ...m, years: [2024, 2025, 2026], files: m.files }) });
    await expect(store.get('spc03', 2024)).rejects.toMatchObject({ kind: 'not_in_manifest' });
  });

  it('rejects a verified file that belongs to another year', async () => {
    const files = rawFilesV2();
    const manifest = await buildManifestV2({ ...files, 'stats/spc03_2025.json': files['stats/spc03_2026.json'] as string });
    const { store } = await setup({ files: { ...files, 'stats/spc03_2025.json': files['stats/spc03_2026.json'] as string }, manifest: () => manifest });
    await expect(store.get('spc03', 2025)).rejects.toMatchObject({ kind: 'schema', path: 'stats/spc03_2025.json' });
  });

  it('does not repeat a request already in flight, nor one already answered', async () => {
    const { store, calls } = await setup();
    const [a, b, c] = await Promise.all([store.get('spc03', 2025), store.get('spc03', 2025), store.getYear(2025)]);
    expect(a).toBe(b);
    expect(c.stats.spc03).toBe(a.stats);
    await store.get('spc03', 2025);
    expect(calls.filter((p) => p === 'stats/spc03_2025.json')).toHaveLength(1);
    expect(calls.filter((p) => p === 'values/spc03_2025.json')).toHaveLength(1);
  });

  it('forgets a failed request so that it can be retried', async () => {
    let fail = true;
    const { store, calls } = await setup({
      wrap: (f) => async (url, init) => {
        if (fail && url.endsWith('stats/spc03_2025.json')) return { ok: false, status: 503, arrayBuffer: async () => new ArrayBuffer(0) };
        return f(url, init);
      },
    });
    await expect(store.get('spc03', 2025)).rejects.toMatchObject({ kind: 'fetch' });
    fail = false;
    await expect(store.get('spc03', 2025)).resolves.toMatchObject({ year: 2025 });
    expect(calls.length).toBeGreaterThan(0);
  });

  it('keeps at most 8 years per product, dropping the least recently used', async () => {
    // a package of ten years, built from the 2025 files
    const files = rawFilesV2();
    const years = Array.from({ length: 10 }, (_, i) => 2016 + i); // 2016..2025
    const many: Record<string, string> = { ...files };
    for (const y of years) {
      for (const p of ['spc03', 'spa03'] as const) {
        many[`stats/${p}_${y}.json`] = (files[`stats/${p}_2025.json`] as string).replace(/"year":2025/, `"year":${y}`).replace(/2025-/g, `${y}-`);
        many[`values/${p}_${y}.json`] = (files[`values/${p}_2025.json`] as string).replace(/"year":2025/, `"year":${y}`).replace(/2025-/g, `${y}-`);
      }
    }
    const manifest = { ...(await buildManifestV2(many)), years };
    const { store } = await setup({ files: many, manifest: () => manifest });
    expect(store.heldYears('spc03')).toEqual([]);
    for (const y of years.slice(0, 8)) await store.get('spc03', y);
    expect(store.heldYears('spc03')).toEqual(years.slice(0, 8));
    await store.get('spc03', years[0]!); // use the oldest again: it becomes the newest
    await store.get('spc03', years[8]!);
    expect(store.heldYears('spc03')).toHaveLength(8);
    expect(store.heldYears('spc03')).not.toContain(years[1]); // the least recently used went
    expect(store.heldYears('spc03')).toContain(years[0]);
    expect(store.heldYears('spc03')).toContain(years[8]);
    await store.get('spc03', years[9]!);
    expect(store.heldYears('spc03')).toHaveLength(8);
    // each product has its own list
    expect(store.heldYears('spa03')).toEqual([]);
  });

  it('a year that was dropped is fetched again, and verified again (its statistics stay: they were verified once)', async () => {
    const { store, calls } = await setup({ maxYears: 1 });
    await store.get('spc03', 2025);
    await store.get('spc03', 2026); // drops 2025
    await store.get('spc03', 2025);
    expect(calls.filter((p) => p === 'values/spc03_2025.json')).toHaveLength(2);
    expect(calls.filter((p) => p === 'stats/spc03_2025.json')).toHaveLength(1);
  });

  it('accepts a seeded year without requests', async () => {
    const { store, calls } = await setup();
    const e = await store.get('spc03', 2026);
    const { store: other, calls: otherCalls } = await setup();
    other.seed(e);
    expect(await other.get('spc03', 2026)).toBe(e);
    expect(otherCalls).toEqual([]);
    expect(calls.length).toBe(2);
  });

  it('getYear returns both products and their verified paths', async () => {
    const { store } = await setup();
    const y = await store.getYear(2026);
    expect(y.year).toBe(2026);
    expect(y.stats.spa03.dates).toHaveLength(4);
    expect(Object.keys(y.verified).sort()).toEqual(['stats/spa03_2026.json', 'stats/spc03_2026.json', 'values/spa03_2026.json', 'values/spc03_2026.json']);
  });
});

describe('YearStore.getStats (statistics only, for the history matrix)', () => {
  it('fetches only the stats file of the year, never the values file', async () => {
    const { store, calls } = await setup();
    const s = await store.getStats('spc03', 2025);
    expect(s.year).toBe(2025);
    expect(s.dates).toHaveLength(36);
    expect(calls).toEqual(['stats/spc03_2025.json']);
  });

  it('checks size and SHA-256 BEFORE parsing', async () => {
    const files = rawFilesV2();
    const original = files['stats/spa03_2025.json'] as string;
    const { store } = await setup({ files: { ...files, 'stats/spa03_2025.json': '#'.repeat(original.length) } });
    await expect(store.getStats('spa03', 2025)).rejects.toMatchObject({ name: 'IntegrityError', kind: 'checksum', path: 'stats/spa03_2025.json' });
    const { store: other } = await setup({ files: { ...files, 'stats/spa03_2025.json': '{}' } });
    await expect(other.getStats('spa03', 2025)).rejects.toMatchObject({ kind: 'size' });
  });

  it('rejects a year that is not in the package, without any request', async () => {
    const { store, calls } = await setup();
    await expect(store.getStats('spc03', 1990)).rejects.toMatchObject({ kind: 'schema' });
    expect(calls).toEqual([]);
  });

  it('rejects a stats file of another year', async () => {
    const files = rawFilesV2();
    const swapped = { ...files, 'stats/spc03_2025.json': files['stats/spc03_2026.json'] as string };
    const manifest = await buildManifestV2(swapped);
    const { store } = await setup({ files: swapped, manifest: () => manifest });
    await expect(store.getStats('spc03', 2025)).rejects.toMatchObject({ kind: 'schema', path: 'stats/spc03_2025.json' });
  });

  it('does not repeat a request in flight or already answered', async () => {
    const { store, calls } = await setup();
    const [a, b] = await Promise.all([store.getStats('spc03', 2025), store.getStats('spc03', 2025)]);
    expect(a).toBe(b);
    await store.getStats('spc03', 2025);
    expect(calls).toEqual(['stats/spc03_2025.json']);
  });

  it('shares the file with the full year: neither path downloads the stats twice', async () => {
    const { store, calls } = await setup();
    await store.getStats('spc03', 2025);
    await store.get('spc03', 2025);
    expect(calls.filter((p) => p === 'stats/spc03_2025.json')).toHaveLength(1);
    expect(calls.filter((p) => p === 'values/spc03_2025.json')).toHaveLength(1);
    // and the other way round, with both in flight at once
    const { store: s2, calls: c2 } = await setup();
    await Promise.all([s2.get('spa03', 2026), s2.getStats('spa03', 2026)]);
    expect(c2.filter((p) => p === 'stats/spa03_2026.json')).toHaveLength(1);
  });

  it('keeps its own per-product cache, apart from the 8-year LRU of full years', async () => {
    const { store } = await setup({ maxYears: 1 });
    await store.get('spc03', 2025);
    await store.get('spc03', 2026); // drops the full 2025
    expect(store.heldYears('spc03')).toEqual([2026]);
    expect(store.hasStats('spc03', 2025)).toBe(true);
    expect(store.hasStats('spa03', 2025)).toBe(false);
    expect(store.peekStats('spc03', 2025)?.year).toBe(2025);
    expect(store.peekStats('spa03', 2025)).toBeNull();
  });

  it('forgets a failed request so that it can be retried', async () => {
    let fail = true;
    const { store } = await setup({
      wrap: (f) => async (url, init) => (fail && url.endsWith('stats/spc03_2025.json') ? { ok: false, status: 503, arrayBuffer: async () => new ArrayBuffer(0) } : f(url, init)),
    });
    await expect(store.getStats('spc03', 2025)).rejects.toMatchObject({ kind: 'fetch' });
    fail = false;
    await expect(store.getStats('spc03', 2025)).resolves.toMatchObject({ year: 2025 });
  });

  it('a seeded year brings its stats with it', async () => {
    const { store } = await setup();
    const e = await store.get('spc03', 2026);
    const { store: other, calls } = await setup();
    other.seed(e);
    expect(await other.getStats('spc03', 2026)).toBe(e.stats);
    expect(calls).toEqual([]);
  });
});

describe('loadStatsProgressively', () => {
  it('delivers each year as it arrives, newest first, never more than `concurrency` at once, and stops when cancelled', async () => {
    const { store } = await setup();
    const order: number[] = [];
    let live = 0;
    let peak = 0;
    const fake = {
      getStats: async (_p: string, y: number) => {
        live++;
        peak = Math.max(peak, live);
        await new Promise((r) => setTimeout(r, 1));
        live--;
        return { year: y } as never;
      },
    };
    const years = [2020, 2021, 2022, 2023, 2024, 2025];
    await loadStatsProgressively(fake, 'spc03', years, (y) => order.push(y), { concurrency: 2 });
    expect(order.sort()).toEqual(years);
    expect(peak).toBeLessThanOrEqual(2);
    // the newest years are asked for first
    const asked: number[] = [];
    await loadStatsProgressively({ getStats: async (_p: string, y: number) => (asked.push(y), ({}) as never) }, 'spc03', years, () => {}, { concurrency: 1 });
    expect(asked).toEqual([2025, 2024, 2023, 2022, 2021, 2020]);
    // cancelled before the work starts: nothing delivered
    const ctl = new AbortController();
    ctl.abort();
    const got: number[] = [];
    await loadStatsProgressively(await Promise.resolve(store), 'spc03', [2025, 2026], (y) => got.push(y), { signal: ctl.signal });
    expect(got).toEqual([]);
  });

  it('rejects at the first failure (the app stops on the integrity error)', async () => {
    const files = rawFilesV2();
    const { store } = await setup({ files: { ...files, 'stats/spc03_2025.json': '{}' } });
    await expect(loadStatsProgressively(store, 'spc03', [2026, 2025], () => {})).rejects.toMatchObject({ kind: 'size' });
  });
});

describe('YearStore: the compendium of a product', () => {
  const REF = { file: 'compendium/spc03.json' };

  async function compSetup(files: Record<string, string> = rawFilesWithCompendium(), listed = rawFilesWithCompendium()) {
    const manifest = await buildManifestV2(listed);
    const calls: string[] = [];
    const store = new YearStore(manifest, { base: '/data/', fetchFn: fakeFetch(files, JSON.stringify(manifest), calls), cellCounts: CELLS });
    return { store, calls };
  }

  it('brings the file the catalog names, verified, and holds it: a second request makes no fetch', async () => {
    const { store, calls } = await compSetup();
    expect(store.peekCompendium('spc03')).toBeNull();
    const [a, b] = await Promise.all([store.getCompendium('spc03', REF, 2026), store.getCompendium('spc03', REF, 2026)]);
    expect(a).toBe(b);
    expect(a.product).toBe('spc03');
    expect(a.regions.HN).toHaveLength(36);
    expect(store.peekCompendium('spc03')).toBe(a);
    await store.getCompendium('spc03', REF, 2026);
    expect(calls).toEqual(['compendium/spc03.json']);
    expect(store.peekCompendium('spa03')).toBeNull(); // each product has its own, never shared
  });

  it('checks size and SHA-256 BEFORE parsing: a tampered file is an integrity error and is not kept', async () => {
    const files = rawFilesWithCompendium();
    const original = files['compendium/spc03.json'] as string;
    const { store } = await compSetup({ ...files, 'compendium/spc03.json': '#'.repeat(original.length) });
    await expect(store.getCompendium('spc03', REF, 2026)).rejects.toMatchObject({ name: 'IntegrityError', kind: 'checksum', path: 'compendium/spc03.json' });
    expect(store.peekCompendium('spc03')).toBeNull();
  });

  it('never requests a file the manifest does not list', async () => {
    const { store, calls } = await compSetup(rawFilesWithCompendium(), rawFilesV2());
    await expect(store.getCompendium('spc03', REF, 2026)).rejects.toMatchObject({ kind: 'not_in_manifest' });
    expect(calls).toEqual([]);
  });

  it('rejects a file of another product, of another subject year or without 36 dekads per region', async () => {
    const other = rawFilesWithCompendium();
    other['compendium/spc03.json'] = JSON.stringify(compendiumFile('spa03'));
    await expect((await compSetup(other, other)).store.getCompendium('spc03', REF, 2026)).rejects.toMatchObject({ kind: 'schema' });

    const year = rawFilesWithCompendium();
    year['compendium/spc03.json'] = JSON.stringify({ ...compendiumFile('spc03'), subject_year: 2027 });
    await expect((await compSetup(year, year)).store.getCompendium('spc03', REF, 2026)).rejects.toMatchObject({ kind: 'schema' });

    const short = rawFilesWithCompendium();
    const f = compendiumFile('spc03');
    short['compendium/spc03.json'] = JSON.stringify({ ...f, regions: { HN: (f.regions.HN ?? []).slice(0, 35) } });
    await expect((await compSetup(short, short)).store.getCompendium('spc03', REF, 2026)).rejects.toThrow(/36 periodos/);
  });

  it('a request that failed can be made again', async () => {
    const files = rawFilesWithCompendium();
    const { store } = await compSetup({ ...files, 'compendium/spc03.json': '#'.repeat((files['compendium/spc03.json'] as string).length) });
    await expect(store.getCompendium('spc03', REF, 2026)).rejects.toBeInstanceOf(IntegrityError);
    await expect(store.getCompendium('spc03', REF, 2026)).rejects.toBeInstanceOf(IntegrityError);
  });
});

describe('YearStore: the ENSO file (schema 2.3)', () => {
  const REF = { file: 'enso/roni.json', analogs: ensoSection().analogs };

  async function ensoSetup(files: Record<string, string> = rawFilesWithEnso(), listed = rawFilesWithEnso()) {
    const manifest = await buildManifestV2(listed);
    const calls: string[] = [];
    const store = new YearStore(manifest, { base: '/data/', fetchFn: fakeFetch(files, JSON.stringify(manifest), calls), cellCounts: CELLS });
    return { store, calls };
  }

  it('brings the file the catalog names, verified, and holds it: a second request makes no fetch', async () => {
    const { store, calls } = await ensoSetup();
    expect(store.peekEnso()).toBeNull();
    const [a, b] = await Promise.all([store.getEnso(REF), store.getEnso(REF)]);
    expect(a).toBe(b);
    expect(a.analogs.map((x) => x.label)).toEqual(['1991–92', '1997–98', '2009–10', '2015–16']);
    expect(a.analogs[2]?.peak).toBe(1.5);
    expect(a.analogs[0]?.window).toEqual({ from: '1991-07-01', to: '1992-06-21' });
    expect(store.peekEnso()).toBe(a);
    await store.getEnso(REF);
    expect(calls).toEqual(['enso/roni.json']);
  });

  it('checks size and SHA-256 BEFORE parsing: a tampered file is an integrity error and is not kept', async () => {
    const files = rawFilesWithEnso();
    const { store } = await ensoSetup({ ...files, 'enso/roni.json': '#'.repeat(new TextEncoder().encode(files['enso/roni.json'] as string).length) });
    await expect(store.getEnso(REF)).rejects.toMatchObject({ name: 'IntegrityError', kind: 'checksum', path: 'enso/roni.json' });
    expect(store.peekEnso()).toBeNull();
    // a request that failed can be made again
    await expect(store.getEnso(REF)).rejects.toBeInstanceOf(IntegrityError);
  });

  it('never requests a file the manifest does not list', async () => {
    const { store, calls } = await ensoSetup(rawFilesWithEnso(), rawFilesV2());
    await expect(store.getEnso(REF)).rejects.toMatchObject({ kind: 'not_in_manifest' });
    expect(calls).toEqual([]);
  });

  it('rejects a file whose episodes are not the ones the catalog names, or that lacks a window', async () => {
    const other = rawFilesWithEnso();
    other['enso/roni.json'] = JSON.stringify(ensoFile({ analogs: ensoFile().analogs.slice(1) }));
    await expect((await ensoSetup(other, other)).store.getEnso(REF)).rejects.toMatchObject({ kind: 'schema', path: 'enso/roni.json' });

    const noWindow = rawFilesWithEnso();
    const broken = ensoFile();
    noWindow['enso/roni.json'] = JSON.stringify({ ...broken, analogs: broken.analogs.map((a) => ({ ...a, window: undefined })) });
    await expect((await ensoSetup(noWindow, noWindow)).store.getEnso(REF)).rejects.toThrow(/ventana/);
  });

  it('has nothing to fetch when the catalog names no file', async () => {
    const { store, calls } = await ensoSetup();
    await expect(store.getEnso({})).rejects.toMatchObject({ kind: 'schema' });
    expect(calls).toEqual([]);
  });
});
