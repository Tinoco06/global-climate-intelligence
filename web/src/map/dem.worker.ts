import { BLOCK_SCHEME, blockPixels, EXACT } from './blockDem';
import type { DemCancel, DemReply, DemRequest, DemSetup } from './demTiles';
import { readTerrainTile } from './terrain';

/** Makes the elevation tiles away from the main thread; demTiles.ts is the other end. */

type Maker = (request: DemRequest, signal: AbortSignal) => Promise<ImageBitmap>;

function makerFor({ index, rings }: DemSetup): Maker {
  const block = blockPixels(index, rings);
  const size = index.tileSize;
  return async ({ scheme, key }, signal) => {
    if (scheme === BLOCK_SCHEME) return createImageBitmap(new ImageData(await block(key, signal), size, size), EXACT);
    return createImageBitmap(new Blob([await readTerrainTile(index, key, signal)], { type: 'image/png' }), EXACT);
  };
}

const reply = (message: DemReply, transfer: Transferable[] = []): void => self.postMessage(message, { transfer });

let make: Maker | null = null;
/** the tiles being made, by the id of their request */
const making = new Map<number, AbortController>();

function answer(request: DemRequest): void {
  const { id } = request;
  const work = new AbortController();
  making.set(id, work);
  make?.(request, work.signal)
    .then(
      (image) => reply({ id, image }, [image]),
      (e: unknown) => {
        const { message, status } = e as { message?: string; status?: number };
        reply({ id, message: message ?? String(e), status });
      },
    )
    .finally(() => making.delete(id));
}

self.onmessage = ({ data }: MessageEvent<DemSetup | DemRequest | DemCancel>): void => {
  if ('index' in data) make = makerFor(data);
  else if ('cancel' in data) making.get(data.cancel)?.abort();
  else answer(data);
};
