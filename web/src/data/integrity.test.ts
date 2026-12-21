import { describe, expect, it } from 'vitest';
import { buildManifest, rawFiles } from '../__fixtures__/tiny';
import { sha256Hex, verifyAgainstManifest } from './integrity';

const enc = new TextEncoder();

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
