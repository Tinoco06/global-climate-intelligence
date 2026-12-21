import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildManifest, buildManifestV2, outlookBelow, rawFiles, rawFilesV2, rawFilesWithOutlook } from '../__fixtures__/tiny';
import { fakeFetch } from '../__fixtures__/fetch';
import { IntegrityError } from './integrity';
import { loadPackage } from './loader';
import type { FetchLike } from './verified';

const load = async (files: Record<string, string>, calls: string[] = [], mutateManifest?: (m: Record<string, unknown>) => void) => {
  const manifest = (await buildManifestV2(files)) as unknown as Record<string, unknown>;
  mutateManifest?.(manifest);
  return loadPackage({ fetchFn: fakeFetch(files, JSON.stringify(manifest), calls) });
};

describe('loadPackage (schema 2.x)', () => {
  it('loads the default year only, every file verified', async () => {
    const files = rawFilesV2();
    const calls: string[] = [];
    const { base } = await load(files, calls);
    expect(base.catalog.package_id).toBe('tiny-test-2');
    expect(base.initial.year).toBe(2026);
    expect(Object.keys(base.initial.stats).sort()).toEqual(['spa03', 'spc03']);
    // the 2025 files are not requested at start
    expect(calls.filter((c) => c.includes('_2025'))).toEqual([]);
    expect(calls).toContain('stats/spc03_2026.json');
    expect(calls).toContain('values/spa03_2026.json');
    // everything that was read is in `verified`
    expect(Object.keys(base.verified).sort()).toEqual(Object.keys(files).filter((p) => !p.includes('_2025')).sort());
  });

  it('reports progress up to the number of files it reads', async () => {
    const files = rawFilesV2();
    const manifest = await buildManifestV2(files);
    const seen: [number, number][] = [];
    await loadPackage({ fetchFn: fakeFetch(files, JSON.stringify(manifest)), onProgress: (d, t) => seen.push([d, t]) });
    const expected = Object.keys(files).filter((p) => !p.includes('_2025')).length;
    expect(seen.every(([, t]) => t === expected)).toBe(true);
    expect(seen[seen.length - 1]?.[0]).toBe(expected);
  });

  it('refuses the whole package when a default-year file was tampered with', async () => {
    const files = rawFilesV2();
    const manifest = await buildManifestV2(files);
    const bad = { ...files };
    bad['stats/spc03_2026.json'] = (bad['stats/spc03_2026.json'] as string).replace('"mean":-0.5', '"mean":-0.6');
    const err = await loadPackage({ fetchFn: fakeFetch(bad, JSON.stringify(manifest)) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(IntegrityError);
    expect(err).toMatchObject({ kind: 'checksum', path: 'stats/spc03_2026.json' });
  });

  it('refuses a 1.x package with a clear message in Spanish and English', async () => {
    const files = rawFiles();
    const manifest = await buildManifest(files);
    const err = (await loadPackage({ fetchFn: fakeFetch(files, JSON.stringify({ ...manifest, schema_version: '1.2.0' })) }).catch((e: unknown) => e)) as IntegrityError;
    expect(err).toBeInstanceOf(IntegrityError);
    expect(err.kind).toBe('schema');
    expect(err.message).toContain('1.2.0');
    expect(err.message).toMatch(/esquema 2\.x/);
    expect(err.message).toMatch(/schema 2\.x/);
  });

  it('refuses other majors', async () => {
    const files = rawFilesV2();
    await expect(load(files, [], (m) => (m.schema_version = '3.0.0'))).rejects.toMatchObject({ kind: 'schema' });
  });

  it('accepts a later 2.x minor version', async () => {
    const files = rawFilesV2();
    const { base } = await load(files, [], (m) => (m.schema_version = '2.3.0'));
    expect(base.manifest.schema_version).toBe('2.3.0');
  });

  it('refuses a manifest without a valid year list or with a default year outside it', async () => {
    const files = rawFilesV2();
    await expect(load(files, [], (m) => (m.default_year = 1999))).rejects.toMatchObject({ kind: 'schema' });
    await expect(load(files, [], (m) => (m.years = [2026, 2025]))).rejects.toMatchObject({ kind: 'schema' });
    await expect(load(files, [], (m) => delete m.years)).rejects.toMatchObject({ kind: 'schema' });
  });

  it('refuses a catalog whose years differ from the manifest or that lacks a year of provenance', async () => {
    const files = rawFilesV2();
    const cat = JSON.parse(files['catalog.json'] as string) as { years: number[]; products: { sources: { year: number }[] }[] };
    const wrongYears = { ...files, 'catalog.json': JSON.stringify({ ...cat, years: [2024, 2026] }) };
    await expect(load(wrongYears)).rejects.toMatchObject({ kind: 'schema', path: 'catalog.json' });
    cat.products[0]!.sources = cat.products[0]!.sources.filter((s) => s.year !== 2025);
    await expect(load({ ...files, 'catalog.json': JSON.stringify(cat) })).rejects.toMatchObject({ kind: 'schema', path: 'catalog.json' });
  });

  it('refuses a default-year file that belongs to another year', async () => {
    const files = rawFilesV2();
    const wrong = { ...files, 'values/spc03_2026.json': files['values/spc03_2025.json'] as string };
    await expect(load(wrong)).rejects.toMatchObject({ kind: 'schema', path: 'values/spc03_2026.json' });
  });

  it('rejects a package whose values lack the engine classes (schema 1.1)', async () => {
    const files = rawFilesV2();
    const v = JSON.parse(files['values/spc03_2026.json'] as string) as Record<string, unknown>;
    delete v.classes;
    await expect(load({ ...files, 'values/spc03_2026.json': JSON.stringify(v) })).rejects.toMatchObject({ kind: 'schema' });
  });

  it('seeds the year store with the default year: no second download of it', async () => {
    const files = rawFilesV2();
    const calls: string[] = [];
    const { store } = await load(files, calls);
    const before = calls.length;
    const data = await store.getYear(2026);
    expect(calls.length).toBe(before);
    expect(data.year).toBe(2026);
  });
});

describe('loadPackage: map context layer', () => {
  const CONTEXT_META = {
    dataset: 'Natural Earth',
    version: '5.1.1',
    scale: '1:10m',
    licence: 'Dominio público',
    official: false,
    purpose: 'Solo contexto geográfico del mapa',
    file: 'context.geojson',
    countries: [{ id: 'GTM', name: 'Guatemala' }],
  };
  const square = { type: 'Polygon', coordinates: [[[-90, 14], [-89, 14], [-89, 15], [-90, 15], [-90, 14]]] };
  function withContext(level: string) {
    const files = rawFilesV2();
    const catalog = { ...(JSON.parse(files['catalog.json'] as string) as object), context: CONTEXT_META };
    files['catalog.json'] = JSON.stringify(catalog);
    files['context.geojson'] = JSON.stringify({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', id: 0, properties: { id: 'GTM', name: 'Guatemala', level }, geometry: square }],
    });
    return files;
  }

  it('loads and verifies the neighbouring countries', async () => {
    const { base } = await load(withContext('context'));
    expect(base.context?.features.map((f) => f.properties.id)).toEqual(['GTM']);
    expect(base.verified['context.geojson']).toMatch(/^[0-9a-f]{64}$/);
  });

  it('refuses a context file that carries anything other than context geometry', async () => {
    await expect(load(withContext('department'))).rejects.toMatchObject({ kind: 'schema', path: 'context.geojson' });
  });

  it('works without a context layer', async () => {
    const { base } = await load(rawFilesV2());
    expect(base.context).toBeNull();
  });
});

describe('loadPackage: seasonal outlook', () => {
  it('loads every season of a 2.1 package, each file verified and keyed by its season', async () => {
    const files = rawFilesWithOutlook('2.1');
    const calls: string[] = [];
    const { base } = await load(files, calls);
    const ol = base.outlook!;
    expect(ol.seasons.map((s) => s.target)).toEqual(['2027-01', '2027-02', '2027-03']);
    expect(ol.default_target).toBe('2027-01');
    // iri: 2 seasons x 2 variables; nmme: 3 seasons x 2 variables
    expect(Object.keys(ol.files).sort()).toEqual(
      [
        ...['2027-01', '2027-02'].flatMap((t) => ['precip', 'temp'].map((v) => `iri_${v}_${t}`)),
        ...['2027-01', '2027-02', '2027-03'].flatMap((t) => ['precip', 'temp'].map((v) => `nmme_${v}_${t}`)),
      ].sort(),
    );
    // each key holds the file of its own season
    expect(ol.files['nmme_precip_2027-03']?.target).toBe('2027-03');
    expect(ol.files['nmme_precip_2027-03']?.regions.HN?.below).toBe(outlookBelow('nmme', 'precip', '2027-03'));
    expect(ol.files['nmme_precip_2027-01']?.regions.HN?.below).toBe(outlookBelow('nmme', 'precip', '2027-01'));
    expect(ol.files['iri_precip_2027-03']).toBeUndefined();
    expect(Object.keys(ol.cells).sort()).toEqual(['iri', 'nmme']);
    // everything read is in `verified`
    for (const p of Object.keys(files).filter((f) => f.startsWith('outlook/'))) expect(base.verified[p]).toBeDefined();
    expect(calls).toContain('outlook/nmme_temp_2027-03.json');
  });

  it('rejects the whole package when one season file does not match its hash', async () => {
    const files = rawFilesWithOutlook('2.1');
    const manifest = await buildManifestV2(files);
    const bad = { ...files };
    bad['outlook/nmme_precip_2027-02.json'] = (bad['outlook/nmme_precip_2027-02.json'] as string).replace('"below":5', '"below":6'); // same length, other value
    const err = await loadPackage({ fetchFn: fakeFetch(bad, JSON.stringify(manifest)) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(IntegrityError);
    expect(err).toMatchObject({ kind: 'checksum', path: 'outlook/nmme_precip_2027-02.json' });
  });

  it('refuses a season file that says it belongs to another season', async () => {
    const files = rawFilesWithOutlook('2.1');
    files['outlook/iri_precip_2027-01.json'] = (files['outlook/iri_precip_2027-01.json'] as string).replace('"target":"2027-01"', '"target":"2027-02"');
    await expect(load(files)).rejects.toMatchObject({ kind: 'schema', path: 'outlook/iri_precip_2027-01.json' });
  });

  it('still loads a 2.0 package as a single season whose target is `valid.from`', async () => {
    const { base } = await load(rawFilesWithOutlook('2.0'));
    const ol = base.outlook!;
    expect(ol.seasons).toEqual([
      { target: '2027-01', lead_months: 1, valid: { from: '2027-01', to: '2027-03', label: 'enero–marzo de 2027' }, sources: ['iri', 'nmme'] },
    ]);
    expect(ol.default_target).toBe('2027-01');
    expect(Object.keys(ol.files).sort()).toEqual(['iri_precip_2027-01', 'iri_temp_2027-01', 'nmme_precip_2027-01', 'nmme_temp_2027-01']);
  });

  it('refuses a 2.1 outlook that lists no season', async () => {
    const files = rawFilesWithOutlook('2.1', (s) => {
      s.seasons = [];
    });
    await expect(load(files)).rejects.toMatchObject({ kind: 'schema', path: 'catalog.json' });
  });

  it('rejects a ref that names a season the package does not list', async () => {
    const files = rawFilesWithOutlook('2.1', (s) => {
      s.sources = s.sources?.map((r, i) => (i === 0 ? { ...r, target: '2030-01' } : r));
    });
    await expect(load(files)).rejects.toMatchObject({ kind: 'schema' });
  });
});

// The published package is generated and not versioned: this check runs wherever it has been built.
const PUBLISHED = new URL('../../public/data/', import.meta.url);
describe.skipIf(!existsSync(new URL('manifest.json', PUBLISHED)))('loadPackage: the published package', () => {
  it('loads every season it holds, each file verified', async () => {
    const fetchFn: FetchLike = async (url) => {
      const bytes = readFileSync(new URL(url.replace('/data/', ''), PUBLISHED));
      return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
    };
    const { base } = await loadPackage({ fetchFn });
    const catalog = base.catalog.outlook;
    if (catalog.status !== 'available') return; // a package without an outlook has nothing more to check
    const ol = base.outlook!;
    expect(ol.seasons.map((s) => s.target)).toEqual((catalog.seasons ?? [catalog.valid!]).map((s) => ('target' in s ? s.target : s.from)));
    expect(Object.keys(ol.files)).toHaveLength(catalog.sources!.length);
    expect(ol.seasons.some((s) => s.target === ol.default_target)).toBe(true);
  });
});
