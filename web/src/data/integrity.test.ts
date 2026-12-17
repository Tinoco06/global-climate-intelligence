import { describe, expect, it } from 'vitest';
import { buildManifest, rawFiles } from '../__fixtures__/tiny';
import { IntegrityError, sha256Hex, verifyAgainstManifest } from './integrity';
import { loadPackage, type FetchLike } from './loader';

const enc = new TextEncoder();

function fakeFetch(files: Record<string, string>, manifestText: string): FetchLike {
  return async (url) => {
    const path = url.replace('/data/', '');
    const text = path === 'manifest.json' ? manifestText : files[path];
    if (text === undefined) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    const bytes = enc.encode(text);
    return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
  };
}

describe('sha256 and manifest verification', () => {
  it('computes the known SHA-256 of "abc"', async () => {
    expect(await sha256Hex(enc.encode('abc'))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('accepts a file that matches the manifest', async () => {
    const files = rawFiles();
    const manifest = await buildManifest(files);
    await expect(verifyAgainstManifest(manifest, 'catalog.json', enc.encode(files['catalog.json'] as string))).resolves.toMatch(/^[0-9a-f]{64}$/);
  });

  it('rejects a tampered file (same size, different content)', async () => {
    const files = rawFiles();
    const manifest = await buildManifest(files);
    const original = files['catalog.json'] as string;
    const tampered = original.replace('"synthetic":true', '"synthetic":fals');
    expect(tampered.length).toBe(original.length);
    await expect(verifyAgainstManifest(manifest, 'catalog.json', enc.encode(tampered))).rejects.toMatchObject({ kind: 'checksum' });
  });

  it('rejects a file with a different size and a file not in the manifest', async () => {
    const files = rawFiles();
    const manifest = await buildManifest(files);
    await expect(verifyAgainstManifest(manifest, 'catalog.json', enc.encode('{}'))).rejects.toMatchObject({ kind: 'size' });
    await expect(verifyAgainstManifest(manifest, 'extra.json', enc.encode('{}'))).rejects.toMatchObject({ kind: 'not_in_manifest' });
  });
});

describe('loadPackage', () => {
  it('loads and verifies a consistent package', async () => {
    const files = rawFiles();
    const manifest = await buildManifest(files);
    const pkg = await loadPackage({ fetchFn: fakeFetch(files, JSON.stringify(manifest)) });
    expect(pkg.catalog.package_id).toBe('tiny-test');
    expect(Object.keys(pkg.verified).sort()).toEqual(Object.keys(files).sort());
  });

  it('refuses the whole package when any file was tampered with', async () => {
    const files = rawFiles();
    const manifest = await buildManifest(files);
    const bad = { ...files };
    bad['stats/spc03.json'] = (bad['stats/spc03.json'] as string).replace('"mean":-0.5', '"mean":-0.6');
    const err = await loadPackage({ fetchFn: fakeFetch(bad, JSON.stringify(manifest)) }).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(IntegrityError);
    expect((err as IntegrityError).path).toBe('stats/spc03.json');
    expect((err as IntegrityError).kind).toBe('checksum');
  });

  it('rejects an unsupported schema major version', async () => {
    const files = rawFiles();
    const manifest = { ...(await buildManifest(files)), schema_version: '2.0.0' };
    await expect(loadPackage({ fetchFn: fakeFetch(files, JSON.stringify(manifest)) })).rejects.toMatchObject({ kind: 'schema' });
  });

  it('rejects a package whose values lack the engine classes (schema 1.1)', async () => {
    const files = rawFiles();
    const vpath = Object.keys(files).find((k) => k.startsWith('values/')) as string;
    const v = JSON.parse(files[vpath] as string) as Record<string, unknown>;
    delete v.classes;
    const bad = { ...files, [vpath]: JSON.stringify(v) };
    const manifest = await buildManifest(bad);
    await expect(loadPackage({ fetchFn: fakeFetch(bad, JSON.stringify(manifest)) })).rejects.toMatchObject({ kind: 'schema' });
  });
});

describe('loadPackage: map context layer (schema 1.2)', () => {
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
    const files = rawFiles();
    const catalog = { ...(JSON.parse(files['catalog.json'] as string) as object), context: CONTEXT_META };
    files['catalog.json'] = JSON.stringify(catalog);
    files['context.geojson'] = JSON.stringify({
      type: 'FeatureCollection',
      features: [{ type: 'Feature', id: 0, properties: { id: 'GTM', name: 'Guatemala', level }, geometry: square }],
    });
    return files;
  }

  it('loads and verifies the neighbouring countries, and reports progress up to the manifest total', async () => {
    const files = withContext('context');
    const manifest = await buildManifest(files);
    const seen: [number, number][] = [];
    const pkg = await loadPackage({
      fetchFn: fakeFetch(files, JSON.stringify(manifest)),
      onProgress: (done, total) => seen.push([done, total]),
    });
    expect(pkg.context?.features.map((f) => f.properties.id)).toEqual(['GTM']);
    expect(pkg.verified['context.geojson']).toMatch(/^[0-9a-f]{64}$/);
    expect(seen.every(([, total]) => total === manifest.files.length)).toBe(true);
    expect(seen[seen.length - 1]?.[0]).toBe(manifest.files.length);
  });

  it('refuses a context file that carries anything other than context geometry', async () => {
    const files = withContext('department');
    const manifest = await buildManifest(files);
    await expect(loadPackage({ fetchFn: fakeFetch(files, JSON.stringify(manifest)) })).rejects.toMatchObject({
      kind: 'schema',
      path: 'context.geojson',
    });
  });

  it('works without a context layer (packages before schema 1.2)', async () => {
    const files = rawFiles();
    const manifest = await buildManifest(files);
    const pkg = await loadPackage({ fetchFn: fakeFetch(files, JSON.stringify(manifest)) });
    expect(pkg.context).toBeNull();
  });
});
