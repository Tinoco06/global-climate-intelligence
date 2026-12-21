import { useEffect, useRef, useState } from 'react';
import type { CompendiumFile, CompendiumProductRef, ProductId } from '../types';
import type { YearStore } from '../data/years';

/**
 * The compendium of the selected product (the band of the reference years and the count of years at or below the
 * subject year), brought when the view mounts and again when the product changes. A file already held by the store is
 * there from the first render. Without an entry in the catalog there is nothing to load (null). A file that fails
 * verification goes to `onFatal`, like every other file of the package.
 */
export function useCompendium(
  store: YearStore,
  product: ProductId,
  ref: Pick<CompendiumProductRef, 'file'> | null,
  subjectYear: number | undefined,
  onFatal: (e: Error) => void,
): CompendiumFile | null {
  const file = ref?.file ?? null;
  const [arrived, setArrived] = useState<CompendiumFile | null>(null);
  const fatal = useRef(onFatal);
  fatal.current = onFatal;

  useEffect(() => {
    if (!file) return;
    const ctl = new AbortController();
    store.getCompendium(product, { file }, subjectYear).then(
      (c) => {
        if (!ctl.signal.aborted) setArrived(c);
      },
      (e: unknown) => {
        if (!ctl.signal.aborted) fatal.current(e instanceof Error ? e : new Error(String(e)));
      },
    );
    return () => ctl.abort();
  }, [store, product, file, subjectYear]);

  if (!file) return null;
  const held = store.peekCompendium(product);
  if (held) return held;
  return arrived && arrived.product === product ? arrived : null;
}
