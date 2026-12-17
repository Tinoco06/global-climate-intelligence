import type { Manifest } from '../types';

export class IntegrityError extends Error {
  readonly path: string;
  readonly kind: 'checksum' | 'size' | 'not_in_manifest' | 'no_crypto' | 'fetch' | 'parse' | 'schema';
  readonly expected?: string;
  readonly actual?: string;
  constructor(
    kind: IntegrityError['kind'],
    path: string,
    message: string,
    detail: { expected?: string; actual?: string } = {},
  ) {
    super(message);
    this.name = 'IntegrityError';
    this.kind = kind;
    this.path = path;
    if (detail.expected !== undefined) this.expected = detail.expected;
    if (detail.actual !== undefined) this.actual = detail.actual;
  }
}

export async function sha256Hex(bytes: ArrayBuffer | Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (!subtle) {
    throw new IntegrityError(
      'no_crypto',
      '',
      'crypto.subtle no está disponible (se requiere un contexto seguro: https o localhost).',
    );
  }
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const digest = await subtle.digest('SHA-256', view as unknown as BufferSource);
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Verify bytes of a package file against the manifest. Throws IntegrityError on any mismatch. */
export async function verifyAgainstManifest(
  manifest: Pick<Manifest, 'files'>,
  path: string,
  bytes: ArrayBuffer | Uint8Array,
): Promise<string> {
  const entry = manifest.files.find((f) => f.path === path);
  if (!entry) {
    throw new IntegrityError('not_in_manifest', path, `El archivo ${path} no figura en el manifiesto.`);
  }
  const length = bytes instanceof Uint8Array ? bytes.byteLength : bytes.byteLength;
  if (length !== entry.bytes) {
    throw new IntegrityError(
      'size',
      path,
      `Tamaño inesperado en ${path}: ${length} bytes (manifiesto: ${entry.bytes}).`,
      { expected: String(entry.bytes), actual: String(length) },
    );
  }
  const actual = await sha256Hex(bytes);
  if (actual !== entry.sha256.toLowerCase()) {
    throw new IntegrityError('checksum', path, `Suma SHA-256 no coincide para ${path}.`, {
      expected: entry.sha256,
      actual,
    });
  }
  return actual;
}
