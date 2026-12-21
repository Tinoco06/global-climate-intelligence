import type { FetchLike } from '../data/verified';

const enc = new TextEncoder();

/** A fetch over in-memory package files that counts the requests made to each path. */
export function fakeFetch(files: Record<string, string>, manifestText: string, calls: string[] = []): FetchLike {
  return async (url) => {
    const path = url.replace('/data/', '');
    calls.push(path);
    const text = path === 'manifest.json' ? manifestText : files[path];
    if (text === undefined) return { ok: false, status: 404, arrayBuffer: async () => new ArrayBuffer(0) };
    const bytes = enc.encode(text);
    return { ok: true, status: 200, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer };
  };
}
