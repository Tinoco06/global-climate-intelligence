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
