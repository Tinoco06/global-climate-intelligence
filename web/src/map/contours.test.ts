import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { loadContours, parseContourEntry, type ContourEntry } from './contours';

const DATA = {
  type: 'FeatureCollection',
  features: [
    {
      type: 'Feature',
      properties: { elevation_m: 1000, major: true },
      geometry: {
        type: 'LineString',
        coordinates: [
          [-87.1, 14.1],
          [-87.0, 14.2],
        ],
      },
    },
    {
      type: 'Feature',
      properties: { elevation_m: 250, major: true },
      geometry: {
        type: 'LineString',
        coordinates: [
          [-86.1, 14.1],
          [-86.0, 14.2],
          [-85.9, 14.25],
        ],
      },
    },
  ],
};
const BYTES = new TextEncoder().encode(JSON.stringify(DATA));
const ENTRY = {
  file: 'contours.json',
  sha256: createHash('sha256').update(BYTES).digest('hex'),
  bytes: BYTES.length,
  interval_m: 250,
  major_interval_m: 1000,
};
const answer = (body: BodyInit | null, init?: ResponseInit) => (async () => new Response(body, init)) as unknown as typeof fetch;

describe('contour entry of the terrain index', () => {
  it('reads the file, its checksum and the intervals', () => {
    expect(parseContourEntry(ENTRY)).toEqual({ file: 'contours.json', sha256: ENTRY.sha256, bytes: ENTRY.bytes, interval: 250, major: 1000 });
  });

  it('is optional, and ignored when it is not one this interface understands', () => {
    expect(parseContourEntry(undefined)).toBeNull();
    for (const change of [
      { file: '../secrets.json' },
      { file: 'sub/contours.json' },
      { file: 'contours.png' },
      { sha256: 'abc' },
      { bytes: -1 },
      { interval_m: 0 },
      { major_interval_m: 300 },
    ]) {
      expect(parseContourEntry({ ...ENTRY, ...change }), JSON.stringify(change)).toBeNull();
    }
  });
});

describe('contour lines', () => {
  const entry = parseContourEntry(ENTRY) as ContourEntry;

  it('loads lines whose checksum matches, and marks every 1000 m line itself', async () => {
    const data = await loadContours(entry, answer(BYTES));
    expect(data?.features).toHaveLength(2);
    expect(data?.features.map((f) => f.properties)).toEqual([
      { elevation: 1000, major: true },
      { elevation: 250, major: false },
    ]);
  });

  it('shows nothing rather than lines it cannot vouch for', async () => {
    expect(await loadContours(entry, answer(null, { status: 404 }))).toBeNull();
    expect(await loadContours(entry, answer(new TextEncoder().encode(JSON.stringify({ ...DATA, extra: 1 }))))).toBeNull();
    const bad = new TextEncoder().encode(JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', properties: {}, geometry: null }] }));
    const badEntry = { ...entry, sha256: createHash('sha256').update(bad).digest('hex'), bytes: bad.length };
    expect(await loadContours(badEntry, answer(bad))).toBeNull();
  });
});
