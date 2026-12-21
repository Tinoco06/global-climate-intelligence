import type { LoadedOutlook, OutlookFile, OutlookSection, OutlookSeason, OutlookSourceId, OutlookSourceRef, OutlookVar, Tercile, TercileProbs } from '../types';
import { TERCILES } from '../types';
import { formatSeason, formatSeasonShort } from './dates';
import type { Locale } from '../i18n/locale';

export const DEFAULT_BINS = [40, 50, 60, 70] as const;
export const NO_TILT = '#f7f7f4';
export const NO_FORECAST = '#a9b0b6';

/** Sequential ramps per scenario (4 bins: 40–50, 50–60, 60–70, ≥70 %). Dry/cool on one side, wet/warm on the other. */
export const RAMPS: Record<OutlookVar, Record<Tercile, readonly string[]>> = {
  precip: {
    below: ['#fbe3cc', '#f2b27c', '#d9783a', '#9c4a17'],
    normal: ['#e6e6e2', '#cfcfc9', '#b3b3ac', '#8f8f88'],
    above: ['#d9eedb', '#a5d4a6', '#5daa66', '#1f7a3a'],
  },
  temp: {
    below: ['#dce9f5', '#a8c9e5', '#5b97c8', '#205f99'],
    normal: ['#e6e6e2', '#cfcfc9', '#b3b3ac', '#8f8f88'],
    above: ['#fde0dc', '#f6a99d', '#dd6552', '#a8231d'],
  },
};

/** Key of one outlook file: a source's forecast of a variable for the season that starts in `target` ("YYYY-MM"). */
export function fileKey(source: OutlookSourceId, variable: OutlookVar, target: string): `${OutlookSourceId}_${OutlookVar}_${string}` {
  return `${source}_${variable}_${target}`;
}

/** Whole months from one "YYYY-MM" to another; null when either is not one. */
function monthsBetween(from: string | undefined, to: string): number | null {
  const a = /^(\d{4})-(\d{2})/.exec(from ?? '');
  const b = /^(\d{4})-(\d{2})/.exec(to);
  if (!a || !b) return null;
  return (Number(b[1]) - Number(a[1])) * 12 + (Number(b[2]) - Number(a[2]));
}

/**
 * The seasons of an outlook section. Schema 2.1 lists them; a 2.0 package has a single `valid` period, which becomes
 * one season whose target is `valid.from` (lead = months from the issue to it; the sources are those of its files).
 */
export function normalizeSeasons(section: Pick<OutlookSection, 'seasons' | 'valid' | 'issue' | 'sources'> | undefined): OutlookSeason[] {
  if (!section) return [];
  if (Array.isArray(section.seasons)) return section.seasons.map((s) => ({ ...s, sources: [...s.sources] }));
  const v = section.valid;
  if (!v) return [];
  const sources = [...new Set((section.sources ?? []).map((r) => r.source))];
  return [{ target: v.from, lead_months: monthsBetween(section.issue, v.from), valid: v, sources }];
}

/** The season a ref or file belongs to: its own target, or, in a 2.0 package, the only season. */
export function refTarget(ref: Pick<OutlookSourceRef, 'target'>, seasons: readonly OutlookSeason[]): string | undefined {
  return ref.target ?? (seasons.length === 1 ? seasons[0]?.target : undefined);
}

/** The first season shown: the package's default when it lists it, else the first season. */
export function defaultTarget(seasons: readonly OutlookSeason[], wanted?: string): string {
  return seasons.find((s) => s.target === wanted)?.target ?? seasons[0]?.target ?? '';
}

export function seasonOf(loaded: Pick<LoadedOutlook, 'seasons'> | null | undefined, target: string): OutlookSeason | undefined {
  return loaded?.seasons.find((s) => s.target === target);
}

/** The season named in full and in short, for titles and for the timeline's forecast window. */
export function seasonNames(season: OutlookSeason, locale: Locale): { long: string; short: string } {
  return { long: formatSeason(season.valid.from, season.valid.to, locale), short: formatSeasonShort(season.valid.from, season.valid.to, locale) };
}

/** What the timeline draws apart from the observed year in the outlook view: the selected season, never played. */
export function forecastWindow(season: OutlookSeason, locale: Locale, label: (season: string) => string): { label: string; short: string } {
  const n = seasonNames(season, locale);
  return { label: label(n.long), short: n.short };
}

/** True when the source forecasts the season; a season a source does not forecast has no file of it. */
export function sourceAvailable(season: OutlookSeason | undefined, source: OutlookSourceId): boolean {
  return season?.sources.includes(source) ?? false;
}

/**
 * Keeps an outlook choice valid for a package: an unknown season becomes the default one, and a source that does not
 * forecast the season is swapped for one that does (never shown as if it had a forecast). Returns the same object
 * when nothing changes.
 */
export function resolveChoice<C extends { source: OutlookSourceId; variable: OutlookVar; target: string }>(choice: C, loaded: LoadedOutlook | null): C {
  if (!loaded || loaded.seasons.length === 0) return choice;
  const target = seasonOf(loaded, choice.target) ? choice.target : defaultTarget(loaded.seasons, loaded.default_target);
  const season = seasonOf(loaded, target);
  const source = sourceAvailable(season, choice.source) ? choice.source : (season?.sources[0] ?? choice.source);
  return target === choice.target && source === choice.source ? choice : { ...choice, target, source };
}

/** Most likely scenario and its probability; null scenario when no category reaches the first bin (no clear tilt). */
export function mostLikely(p: TercileProbs | undefined, bins: readonly number[] = DEFAULT_BINS): { scenario: Tercile | null; prob: number | null } {
  if (!p || TERCILES.some((t) => p[t] === null || p[t] === undefined || Number.isNaN(p[t] as number))) {
    return { scenario: null, prob: null };
  }
  let best: Tercile = 'below';
  for (const t of TERCILES) if ((p[t] as number) > (p[best] as number)) best = t;
  const prob = p[best] as number;
  return { scenario: prob >= (bins[0] ?? 40) ? best : null, prob };
}

/**
 * Map class of a forecast cell: -1 no forecast, 0 no clear tilt, then 4 bins per scenario
 * (1–4 below, 5–8 normal, 9–12 above).
 */
export function outlookClass(p: TercileProbs, bins: readonly number[] = DEFAULT_BINS): number {
  const { scenario, prob } = mostLikely(p, bins);
  if (prob === null) return -1;
  if (scenario === null) return 0;
  let bin = 0;
  for (let i = 0; i < bins.length; i++) if (prob >= (bins[i] as number)) bin = i;
  return 1 + TERCILES.indexOf(scenario) * 4 + bin;
}

/** 13 colours indexed by outlookClass + offset: [noTilt, below×4, normal×4, above×4]. */
export function classColors(variable: OutlookVar): string[] {
  const r = RAMPS[variable];
  return [NO_TILT, ...r.below, ...r.normal, ...r.above];
}

export interface SourceComparison {
  /** null when either source has no clear tilt or no forecast */
  agree: boolean | null;
  scenario: Tercile | null;
  /** difference, in percentage points, of the probability each source gives to the first source's main scenario */
  gap: number | null;
}

/** Compares two sources WITHOUT combining them: same main scenario?, and how far apart their confidence is. */
export function compareSources(a: TercileProbs | undefined, b: TercileProbs | undefined): SourceComparison {
  const ma = mostLikely(a);
  const mb = mostLikely(b);
  if (!a || !b || ma.scenario === null || mb.scenario === null) return { agree: null, scenario: null, gap: null };
  const agree = ma.scenario === mb.scenario;
  // computed on the whole percentages the interface shows, so the reader can check the subtraction
  const gap = Math.abs(Math.round(a[ma.scenario] as number) - Math.round(b[ma.scenario] as number));
  return { agree, scenario: agree ? ma.scenario : null, gap };
}

export function regionOf(file: OutlookFile | undefined, regionId: string) {
  return file?.regions[regionId];
}
