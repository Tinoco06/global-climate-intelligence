import { addProtocol } from 'maplibre-gl';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DemTiles, serveDem, type DemReply, type DemWorker } from './demTiles';
import type { TerrainIndex } from './terrain';

// the map library needs a browser; only the registration of the tile schemes uses it
vi.mock('maplibre-gl', () => ({ addProtocol: vi.fn() }));

const SETUP = { index: { tileSize: 256 } as TerrainIndex, rings: [] };

/** A worker that answers when the test says so. */
function setup() {
  const posted: unknown[] = [];
  const worker: DemWorker = { onmessage: null, onerror: null, postMessage: (m) => void posted.push(m), terminate: vi.fn() };
  const tiles = new DemTiles(worker, SETUP);
  const answer = (reply: DemReply) => worker.onmessage?.({ data: reply } as MessageEvent<DemReply>);
  const image = () => ({ close: vi.fn() }) as unknown as ImageBitmap;
  return { posted, worker, tiles, answer, image };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('DemTiles', () => {
  it('tells the worker what to work from, then asks for each tile and hands every answer to whoever asked', async () => {
    const { posted, tiles, answer, image } = setup();
    const [a, b] = [tiles.tile('gci-dem', '7/33/58'), tiles.tile('gci-block', '7/33/58')];
    expect(posted).toEqual([SETUP, { id: 0, scheme: 'gci-dem', key: '7/33/58' }, { id: 1, scheme: 'gci-block', key: '7/33/58' }]);
    const [first, second] = [image(), image()];
    answer({ id: 1, image: second });
    answer({ id: 0, image: first });
    expect(await a).toBe(first);
    expect(await b).toBe(second);
  });

  it('passes on why a tile could not be made, with its status: a missing one makes the map use a lower zoom', async () => {
    const { tiles, answer } = setup();
    const tile = tiles.tile('gci-dem', '9/1/1');
    answer({ id: 0, message: 'No terrain tile 9/1/1', status: 404 });
    await expect(tile).rejects.toMatchObject({ message: 'No terrain tile 9/1/1', status: 404 });
  });

  it('has a tile the map no longer wants stopped, and lets go of it when it comes all the same', async () => {
    const { posted, tiles, answer, image } = setup();
    const abort = new AbortController();
    const tile = tiles.tile('gci-block', '9/132/234', abort.signal);
    abort.abort();
    await expect(tile).rejects.toMatchObject({ name: 'AbortError' });
    expect(posted.at(-1)).toEqual({ cancel: 0 });
    const late = image();
    answer({ id: 0, image: late });
    expect(late.close).toHaveBeenCalledOnce();
  });

  it('has nothing to stop once a tile has come', async () => {
    const { posted, tiles, answer, image } = setup();
    const abort = new AbortController();
    const tile = tiles.tile('gci-dem', '9/132/234', abort.signal);
    answer({ id: 0, image: image() });
    await tile;
    const before = posted.length;
    abort.abort();
    expect(posted).toHaveLength(before);
  });

  it('asks for nothing when the map gave up before', async () => {
    const { posted, tiles } = setup();
    await expect(tiles.tile('gci-dem', '5/8/14', AbortSignal.abort())).rejects.toMatchObject({ name: 'AbortError' });
    expect(posted).toHaveLength(1); // the setup alone
  });

  it('leaves nobody waiting once the worker breaks, neither those who asked nor those who ask later', async () => {
    const { tiles, worker } = setup();
    const tile = tiles.tile('gci-dem', '5/8/14');
    worker.onerror?.({ message: 'out of memory' } as ErrorEvent);
    await expect(tile).rejects.toThrow('out of memory');
    await expect(tiles.tile('gci-dem', '5/8/15')).rejects.toThrow('out of memory');
    expect(worker.terminate).toHaveBeenCalledOnce();
  });

  it('says so when the worker does not even start: the browser gives no reason then', async () => {
    const { tiles, worker } = setup();
    const tile = tiles.tile('gci-dem', '5/8/14');
    worker.onerror?.({} as ErrorEvent);
    await expect(tile).rejects.toThrow('The elevation tiles cannot be made: their worker did not start');
  });

  it('ends the worker when it is closed', async () => {
    const { tiles, worker } = setup();
    const tile = tiles.tile('gci-dem', '5/8/14');
    tiles.close();
    await expect(tile).rejects.toMatchObject({ name: 'AbortError' });
    expect(worker.terminate).toHaveBeenCalledOnce();
  });
});

describe('serveDem', () => {
  it('answers the addresses the map asks elevation by: the published one and the scale model', () => {
    const posted: unknown[] = [];
    vi.stubGlobal(
      'Worker',
      class {
        postMessage(m: unknown): void {
          posted.push(m);
        }
      },
    );
    serveDem(SETUP);
    const handlers = new Map(vi.mocked(addProtocol).mock.calls);
    for (const [scheme, id] of [['gci-dem', 0], ['gci-block', 1]] as const) {
      void handlers.get(scheme)?.({ url: `${scheme}://7/33/58` }, new AbortController());
      expect(posted.at(-1)).toEqual({ id, scheme, key: '7/33/58' });
    }
  });
});
