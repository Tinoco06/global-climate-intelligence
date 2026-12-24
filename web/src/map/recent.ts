interface Kept<T> {
  result: Promise<T>;
  /** how many have asked and not given up */
  wanted: number;
  work: AbortController;
  /** the result is there: it no longer matters who gives up */
  done: boolean;
}

/**
 * Remember the last `limit` results of a slow function. Whoever asks for one that is still under way shares it, and the
 * work is stopped once all of them have given up. A failure is not kept, so the next one who asks tries again.
 */
export function recent<T>(limit: number, make: (key: string, signal: AbortSignal) => Promise<T>): (key: string, signal?: AbortSignal) => Promise<T> {
  const kept = new Map<string, Kept<T>>();
  const forget = (key: string, item: Kept<T>): void => {
    if (kept.get(key) === item) kept.delete(key);
  };
  const start = (key: string): Kept<T> => {
    const work = new AbortController();
    const item = { result: make(key, work.signal), wanted: 0, work, done: false };
    item.result.then(
      () => (item.done = true),
      () => forget(key, item),
    );
    return item;
  };
  return (key, signal) => {
    if (signal?.aborted) return Promise.reject(signal.reason);
    const item = kept.get(key) ?? start(key);
    item.wanted++;
    signal?.addEventListener(
      'abort',
      () => {
        item.wanted--;
        if (item.wanted > 0 || item.done) return;
        forget(key, item);
        item.work.abort();
      },
      { once: true },
    );
    kept.delete(key); // put back, as the last one used
    kept.set(key, item);
    for (const oldest of kept.keys()) {
      if (kept.size <= limit) break;
      kept.delete(oldest);
    }
    return item.result;
  };
}
