import type { StatsFile } from '../types';

/** One column of the timeline: the share of the region's TOTAL area in each legend class, and the no-data share. */
export interface StripeColumn {
  date: string;
  /** per legend class, fraction of the region's total area (class share × valid area fraction); null = no record */
  shares: number[] | null;
  /** fraction of the region without data on that date */
  nodata: number;
}

/**
 * Timeline stripes from the engine's statistics, one per date the product has. Values come straight from the
 * package (class_shares are shares of the VALID area, so they are scaled by the valid fraction): nothing is
 * interpolated and a missing record stays missing.
 */
export function stripesFor(stats: StatsFile, regionId: string): Map<string, StripeColumn> {
  const out = new Map<string, StripeColumn>();
  const region = stats.regions[regionId];
  stats.dates.forEach((date, i) => {
    const rec = region?.records[i] ?? null;
    if (!rec || !rec.class_shares) {
      out.set(date, { date, shares: null, nodata: 1 });
      return;
    }
    const valid = Math.min(1, Math.max(0, rec.valid_area_fraction));
    out.set(date, { date, shares: rec.class_shares.map((s) => s * valid), nodata: 1 - valid });
  });
  return out;
}

/** The date after `current` in the available list, or null at the end: playback stops, it never wraps or invents. */
export function nextPlaybackDate(dates: readonly string[], current: string): string | null {
  const i = dates.indexOf(current);
  if (i < 0) return dates[0] ?? null;
  return dates[i + 1] ?? null;
}

export const PLAYBACK_SPEEDS = [0.5, 1, 2] as const;
export type PlaybackSpeed = (typeof PLAYBACK_SPEEDS)[number];

/** Milliseconds each available date stays on screen during playback. */
export function playbackStepMs(speed: PlaybackSpeed): number {
  return Math.round(1100 / speed);
}

export interface Peak {
  date: string;
  share: number;
}

/** Date with the largest share of the region with SPI-3 ≤ −1 (ties: the earliest); null when there is none. */
export function peakDeficit(stats: StatsFile, regionId: string): Peak | null {
  const region = stats.regions[regionId];
  if (!region) return null;
  let best: Peak | null = null;
  stats.dates.forEach((date, i) => {
    const s = region.records[i]?.share_le_minus1;
    if (s === null || s === undefined) return;
    if (!best || s > best.share) best = { date, share: s };
  });
  return best;
}

/** Slot (0–35) of a dekad start date in its year: days 1, 11 and 21 of each month. -1 for any other day. */
export function dekadSlot(date: string): number {
  const [, m, d] = date.split('-').map(Number);
  const k = d === 1 ? 0 : d === 11 ? 1 : d === 21 ? 2 : -1;
  if (k < 0 || !m || m < 1 || m > 12) return -1;
  return (m - 1) * 3 + k;
}

/** The available date nearest to a slot position (ties go to the earlier date); null without dates. */
export function nearestDate(dates: readonly string[], slot: number): string | null {
  let best: string | null = null;
  let dist = Infinity;
  for (const d of dates) {
    const s = dekadSlot(d);
    if (s < 0) continue;
    const dd = Math.abs(s - slot);
    if (dd < dist) {
      dist = dd;
      best = d;
    }
  }
  return best;
}

/** Keyboard stepping through the available dates (slider pattern); null for keys it does not handle. */
export function dateKey(dates: readonly string[], current: string, key: string): string | null {
  const i = Math.max(0, dates.indexOf(current));
  const at = (j: number) => dates[Math.min(dates.length - 1, Math.max(0, j))] ?? null;
  switch (key) {
    case 'ArrowLeft':
    case 'ArrowDown':
      return at(i - 1);
    case 'ArrowRight':
    case 'ArrowUp':
      return at(i + 1);
    case 'PageDown':
      return at(i - 3);
    case 'PageUp':
      return at(i + 3);
    case 'Home':
      return at(0);
    case 'End':
      return at(dates.length - 1);
    default:
      return null;
  }
}

/**
 * Accessible value of a timeline with several rows (two sources, or two departments): each share is read next to
 * the row it belongs to, and a row without a value says so instead of borrowing another row's value.
 */
export function rowShareParts(
  rows: readonly { label: string; share: number | null }[],
  fmt: (share: number) => string,
  none: string,
): string {
  return rows.map((r) => `${r.label} ${r.share === null ? none : fmt(r.share)}`).join('; ');
}
