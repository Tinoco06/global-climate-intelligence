import type { ProductId } from './types';

export interface Selection {
  product: ProductId;
  date: string;
  region: string;
}

/** Every view id (stable: they may be stored or linked); the navigation groups them into four sections plus Sources and method (shell/sections.ts). */
export type ViewId = 'explore' | 'risks' | 'territory' | 'compare' | 'history' | 'outlook' | 'intelligence' | 'sources';
export const PRIMARY_VIEWS: readonly ViewId[] = ['explore', 'risks', 'territory', 'compare', 'history', 'outlook', 'intelligence'] as const;
export const VIEW_IDS: readonly ViewId[] = [...PRIMARY_VIEWS, 'sources'] as const;
/** Views whose content is mostly text get a wider side panel. */
export const WIDE_VIEWS: readonly ViewId[] = ['history', 'outlook', 'intelligence', 'sources'] as const;
