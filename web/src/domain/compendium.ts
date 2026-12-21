/**
 * The compendium of the reference years (schema 2.2, ADR-0024), read as the engine wrote it. The engine counted the
 * years and found the band; nothing here computes, orders or fills anything. Years are listed by year, never by value;
 * a slot with no value stays null. One product at a time: CHIRPS and ERA5 are never mixed.
 */
import type { CatalogV2, CompendiumFile, CompendiumProductRef, CompendiumRow, ProductId } from '../types';
import { fmtNum } from './format';
import { SLOTS } from './history';
import { dekadSlot } from './timeline';

export interface BandSlots {
  min: (number | null)[];
  q25: (number | null)[];
  q75: (number | null)[];
  max: (number | null)[];
}

const blank = (): (number | null)[] => Array.from({ length: SLOTS }, () => null);

/** Slot (0–35) of a "MM-DD" dekad, in a common year; -1 for any other day. */
function slotOfDekad(md: string): number {
  return dekadSlot(`2001-${md}`);
}

/** The 36 rows of a region by dekad slot (null where the file has no row for that slot). */
function rowsBySlot(file: CompendiumFile | null, regionId: string): (CompendiumRow | null)[] {
  const out: (CompendiumRow | null)[] = Array.from({ length: SLOTS }, () => null);
  for (const r of file?.regions[regionId] ?? []) {
    const s = slotOfDekad(r.dekad);
    if (s >= 0) out[s] = r;
  }
  return out;
}

/** The band of the reference years by dekad slot (36 values per edge), same slot order as `meanBySlot`. */
export function bandBySlot(file: CompendiumFile | null, regionId: string): BandSlots {
  const rows = rowsBySlot(file, regionId);
  return {
    min: rows.map((r) => r?.min ?? null),
    q25: rows.map((r) => r?.q25 ?? null),
    q75: rows.map((r) => r?.q75 ?? null),
    max: rows.map((r) => r?.max ?? null),
  };
}

/** True when the band has at least one value to draw. */
export function hasBand(b: BandSlots): boolean {
  return [b.min, b.q25, b.q75, b.max].some((edge) => edge.some((v) => v !== null));
}

/** How many reference years had a mean at or below the subject year's, by slot; null where the subject year has no value. */
export function countBySlot(file: CompendiumFile | null, regionId: string): (number | null)[] {
  const out = blank();
  rowsBySlot(file, regionId).forEach((r, s) => {
    out[s] = r?.subject ? r.subject.n_le : null;
  });
  return out;
}

/** The row of the dekad of `date` (month and day only: the year of the date is not used), or null. */
export function positionAt(file: CompendiumFile | null, regionId: string, date: string): CompendiumRow | null {
  const md = date.length > 5 ? date.slice(5) : date;
  const slot = slotOfDekad(md);
  return slot < 0 ? null : (rowsBySlot(file, regionId)[slot] ?? null);
}

/** "1991–2025": the first and last of the reference years; a single year alone; empty for none. */
export function referenceLabel(years: readonly number[]): string {
  if (years.length === 0) return '';
  const lo = Math.min(...years);
  const hi = Math.max(...years);
  return lo === hi ? String(lo) : `${lo}–${hi}`;
}

/** The catalog's entry for a product when the compendium is available; null otherwise (older packages, or not available). */
export function compendiumRef(catalog: Pick<CatalogV2, 'compendium'> | undefined, product: ProductId): CompendiumProductRef | null {
  const c = catalog?.compendium;
  if (!c || c.status !== 'available') return null;
  return c.products?.find((p) => p.id === product) ?? null;
}

/** "low to high" of two edges of the band, or `none` when either is missing. */
export function rangeText(lo: number | null, hi: number | null, to: string, none: string): string {
  const a = fmtNum(lo);
  const b = fmtNum(hi);
  return a === null || b === null ? none : `${a} ${to} ${b}`;
}
