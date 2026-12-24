import { afterEach, describe, expect, it, vi } from 'vitest';
import type { DemCancel, DemReply, DemRequest, DemSetup } from './demTiles';
import type { Ring } from './geometry';
import type { TerrainIndex } from './terrain';

type Message = DemSetup | DemRequest | DemCancel;

const INDEX = { tileSize: 2, tiles: new Map([['5/8/14', { sha256: '', bytes: 0 }]]) } as unknown as TerrainIndex;

/** Part of the country, inside the published tile. */
const RING: Ring = [
  [-88, 14],
  [-86, 14],
  [-86, 15],
  [-88, 14],
];

/** The worker's end, told what the page tells it. */
async function start(fetchFn: unknown) {
  const sent: DemReply[] = [];
  const worker = { onmessage: null as ((e: { data: Message }) => void) | null, postMessage: (m: DemReply) => void sent.push(m) };
  vi.stubGlobal('self', worker);
  vi.stubGlobal('fetch', fetchFn);
  vi.stubGlobal('createImageBitmap', vi.fn());
  vi.stubGlobal('ImageData', class {});
  vi.resetModules();
  await import('./dem.worker');
  const tell = (data: Message) => worker.onmessage?.({ data });
  tell({ index: INDEX, rings: [RING] });
  return { sent, tell };
}

afterEach(() => vi.unstubAllGlobals());

describe('dem.worker', () => {
  it('answers for a tile that is not published with the status that makes the map use a lower zoom', async () => {
    const { sent, tell } = await start(vi.fn());
    tell({ id: 7, scheme: 'gci-dem', key: '9/1/1' });
    await vi.waitFor(() => expect(sent).toEqual([{ id: 7, message: 'No terrain tile 9/1/1', status: 404 }]));
  });

  /** A worker whose downloads never end, and the signals that can stop them. */
  async function downloading() {
    const signals: AbortSignal[] = [];
    const { tell } = await start((_: string, { signal }: { signal: AbortSignal }) => {
      signals.push(signal);
      return new Promise(() => undefined);
    });
    return { signals, tell };
  }

  it('stops the download of a tile the map no longer wants, and of no other', async () => {
    const { signals, tell } = await downloading();
    tell({ id: 1, scheme: 'gci-dem', key: '5/8/14' });
    tell({ id: 2, scheme: 'gci-dem', key: '5/8/14' });
    await vi.waitFor(() => expect(signals).toHaveLength(2));
    tell({ cancel: 1 });
    expect(signals.map((s) => s.aborted)).toEqual([true, false]);
  });

  it('downloads a raised tile once for the ground and its shading, until neither wants it', async () => {
    const { signals, tell } = await downloading();
    tell({ id: 1, scheme: 'gci-block', key: '5/8/14' });
    tell({ id: 2, scheme: 'gci-block', key: '5/8/14' });
    await vi.waitFor(() => expect(signals).toHaveLength(1));
    tell({ cancel: 1 });
    expect(signals[0]!.aborted).toBe(false);
    tell({ cancel: 2 });
    expect(signals[0]!.aborted).toBe(true);
    expect(signals).toHaveLength(1);
  });
});
