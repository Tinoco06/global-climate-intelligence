import { addProtocol } from 'maplibre-gl';
import { BLOCK_SCHEME } from './blockDem';
import type { Ring } from './geometry';
import { DEM_SCHEME, type TerrainIndex } from './terrain';

/**
 * The elevation tiles, made in a worker of their own (dem.worker.ts): reading, checking and raising them takes several
 * milliseconds each, and they are asked for while the camera flies. The main thread only passes them on to the map.
 */

export type DemScheme = typeof DEM_SCHEME | typeof BLOCK_SCHEME;

/** What the worker is told once: the published tiles, and the outline of the country to raise. */
export interface DemSetup {
  index: TerrainIndex;
  rings: readonly Ring[];
}

export interface DemRequest {
  id: number;
  scheme: DemScheme;
  /** z/x/y */
  key: string;
}

/** The map no longer wants the tile asked for with this id. */
export interface DemCancel {
  cancel: number;
}

export type DemReply = { id: number; image: ImageBitmap } | { id: number; message: string; status?: number };

/** As much of a worker as is needed here. */
export interface DemWorker {
  onmessage: ((e: MessageEvent<DemReply>) => void) | null;
  onerror: ((e: ErrorEvent) => void) | null;
  postMessage: (message: DemSetup | DemRequest | DemCancel) => void;
  terminate: () => void;
}

interface Waiting {
  resolve: (image: ImageBitmap) => void;
  reject: (e: unknown) => void;
}

const aborted = (): DOMException => new DOMException('The map no longer needs this tile', 'AbortError');

export class DemTiles {
  private readonly waiting = new Map<number, Waiting>();
  private next = 0;
  /** why there will be no more tiles */
  private over: Error | null = null;

  constructor(
    private readonly worker: DemWorker,
    setup: DemSetup,
  ) {
    worker.onmessage = ({ data }) => this.settle(data);
    // a worker that does not even start gives no reason
    worker.onerror = ({ message }) => this.end(new Error(`The elevation tiles cannot be made: ${message ?? 'their worker did not start'}`));
    worker.postMessage(setup);
  }

  /** One tile, in terrarium pixels. Rejects with status 404 where none is published. */
  async tile(scheme: DemScheme, key: string, signal?: AbortSignal): Promise<ImageBitmap> {
    if (signal?.aborted) throw aborted();
    if (this.over) throw this.over;
    const id = this.next++;
    const answer = new Promise<ImageBitmap>((resolve, reject) => this.waiting.set(id, { resolve, reject }));
    signal?.addEventListener('abort', () => this.cancel(id), { once: true });
    this.worker.postMessage({ id, scheme, key });
    return answer;
  }

  close(): void {
    this.end(aborted());
  }

  /** On a slow network the tiles the map has given up would hold up those it is waiting for. */
  private cancel(id: number): void {
    const asked = this.take(id);
    if (!asked) return; // it has come already
    this.worker.postMessage({ cancel: id });
    asked.reject(aborted());
  }

  private settle(reply: DemReply): void {
    const asked = this.take(reply.id);
    if ('image' in reply) {
      if (asked) asked.resolve(reply.image);
      else reply.image.close(); // nobody waits for it any more
    } else asked?.reject(Object.assign(new Error(reply.message), { status: reply.status }));
  }

  private take(id: number): Waiting | undefined {
    const asked = this.waiting.get(id);
    this.waiting.delete(id);
    return asked;
  }

  /** The worker is closed, or broken: nobody is left waiting for it, now or later. */
  private end(why: Error): void {
    this.over = why;
    this.worker.terminate();
    for (const id of [...this.waiting.keys()]) this.take(id)?.reject(why);
  }
}

/** Let the map ask for the published elevation by `gci-dem://z/x/y` and for the scale model by `gci-block://z/x/y`. */
export function serveDem(setup: DemSetup): DemTiles {
  const tiles = new DemTiles(new Worker(new URL('./dem.worker.ts', import.meta.url), { type: 'module' }), setup);
  for (const scheme of [DEM_SCHEME, BLOCK_SCHEME] as const) {
    addProtocol(scheme, async ({ url }, abort) => ({ data: await tiles.tile(scheme, url.slice(scheme.length + 3), abort.signal) }));
  }
  return tiles;
}
