import type { es } from './es';

/** Widen the literal types of the `as const` Spanish dictionary so that other locales can share its shape. */
type Widen<T> = T extends string
  ? string
  : T extends (...args: infer A) => infer R
    ? (...args: A) => Widen<R>
    : T extends object
      ? { readonly [K in keyof T]: Widen<T[K]> }
      : T;

/** Shape of every UI dictionary: the keys and function signatures of the Spanish reference dictionary. */
export type Dict = Widen<typeof es>;
