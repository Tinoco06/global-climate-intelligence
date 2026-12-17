import type { ProductId } from './types';

export interface Selection {
  product: ProductId;
  date: string;
  region: string;
}

/** Primary navigation (owner's brief) plus the sources & method view, reachable from the top bar. */
export type ViewId = 'explore' | 'risks' | 'territory' | 'compare' | 'outlook' | 'intelligence' | 'sources';
export const PRIMARY_VIEWS: readonly ViewId[] = ['explore', 'risks', 'territory', 'compare', 'outlook', 'intelligence'] as const;
export const VIEW_IDS: readonly ViewId[] = [...PRIMARY_VIEWS, 'sources'] as const;
/** Views whose content is mostly text get a wider side panel. */
export const WIDE_VIEWS: readonly ViewId[] = ['outlook', 'intelligence', 'sources'] as const;
