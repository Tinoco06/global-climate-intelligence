import { useEffect, useRef, useState } from 'react';
import type { EnsoFile, EnsoSection } from '../types';
import type { YearStore } from '../data/years';

/**
 * The ENSO file of the package (the episodes and the windows of the analog years), brought when the section mounts.
 * A file already held by the store is there from the first render. Without an entry in the catalog there is nothing
 * to load (null). A file that fails verification goes to `onFatal`, like every other file of the package.
 */
export function useEnso(store: YearStore, ref: Pick<EnsoSection, 'file' | 'analogs'> | null, onFatal: (e: Error) => void): EnsoFile | null {
  const file = ref?.file ?? null;
  const analogs = ref?.analogs;
  const analogsKey = analogs?.join('|');
  const [arrived, setArrived] = useState<EnsoFile | null>(null);
  const fatal = useRef(onFatal);
  fatal.current = onFatal;

  useEffect(() => {
    if (!file) return;
    const ctl = new AbortController();
    store.getEnso({ file, analogs }).then(
      (d) => {
        if (!ctl.signal.aborted) setArrived(d);
      },
      (e: unknown) => {
        if (!ctl.signal.aborted) fatal.current(e instanceof Error ? e : new Error(String(e)));
      },
    );
    return () => ctl.abort();
    // `analogs` is read through its key
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [store, file, analogsKey]);

  if (!file) return null;
  return store.peekEnso() ?? arrived;
}
