import { useEffect, useMemo, useRef, useState } from 'react';
import type { ProductId, StatsFile } from '../types';
import { loadStatsProgressively, type YearStore } from '../data/years';

/**
 * The statistics of every year of a product, arriving one by one (newest first, a few at a time): `stats` grows as
 * each file is fetched and verified, so a row can be drawn the moment its year is here. Years already held by the
 * store are there from the first render. A failure (a file that fails verification) goes to `onFatal`.
 */
export function useYearStats(
  store: YearStore,
  product: ProductId,
  years: readonly number[],
  onFatal: (e: Error) => void,
): ReadonlyMap<number, StatsFile> {
  const key = years.join(',');
  const [arrived, setArrived] = useState<{ product: ProductId; key: string; map: ReadonlyMap<number, StatsFile> }>({ product, key, map: new Map() });
  const fatal = useRef(onFatal);
  fatal.current = onFatal;

  useEffect(() => {
    const ctl = new AbortController();
    setArrived({ product, key, map: new Map() });
    loadStatsProgressively(
      store,
      product,
      years,
      (year, stats) => setArrived((a) => (a.product === product && a.key === key ? { ...a, map: new Map(a.map).set(year, stats) } : a)),
      { signal: ctl.signal },
    ).catch((e: unknown) => {
      if (!ctl.signal.aborted) fatal.current(e instanceof Error ? e : new Error(String(e)));
    });
    return () => ctl.abort();
    // `years` is read through its key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, product, key]);

  // what the store already holds is shown at once; what arrived since is added (only for this product and these years)
  return useMemo(() => {
    const out = new Map<number, StatsFile>();
    for (const y of years) {
      const held = store.peekStats(product, y);
      if (held) out.set(y, held);
    }
    if (arrived.product === product && arrived.key === key) for (const [y, s] of arrived.map) out.set(y, s);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, product, key, arrived]);
}
