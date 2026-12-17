import type { OutlookFile, OutlookSourceId, OutlookVar, Tercile, TercileProbs } from '../types';
import { TERCILES } from '../types';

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

export function fileKey(source: OutlookSourceId, variable: OutlookVar): `${OutlookSourceId}_${OutlookVar}` {
  return `${source}_${variable}`;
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
