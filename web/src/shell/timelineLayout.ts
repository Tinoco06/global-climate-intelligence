/**
 * Geometry of the timeline strip: one column per dekad of the year (36), optionally followed by a gap and the
 * outlook's validity window. Pure arithmetic, so the drawing stays a plain map from these numbers to SVG.
 */
import { dekadSlot } from '../domain/timeline';

/** Dekads in a year: days 1, 11 and 21 of each month. */
export const YEAR_SLOTS = 36;
export const FORECAST_SLOTS = 9;
export const GAP_SLOTS = 1;

/**
 * Strip geometry, px. `top` is the month-label lane; `below` holds the playhead caret, the observation ticks and the
 * peak marker. The desktop strip is 58 px tall in all, the content height of the 76 px dock (shell.css --dock-h);
 * compact, 44 px of a 58 px dock.
 */
const STRIP = {
  wide: { top: 14, single: 32, multi: 14, below: 12 },
  compact: { top: 12, single: 26, multi: 11, below: 6 },
} as const;

/** Width of the row-label gutter when several rows are drawn on a wide screen, px. */
const GUTTER = 84;

/**
 * How the forecast window names itself, by its width in px: the word and the season inside it, the word alone inside
 * it, or (too narrow to hold the word) the word in the month lane above its right end.
 */
export type ForecastLabel = 'two' | 'one' | 'above';

/** Room a month name needs, px: its 3 px inset, the widest short name at 10.5 px, and a little air before the next. */
const MONTH_NAME_PX = 27;
const MONTH_STEPS = [1, 2, 3, 6] as const;

export interface StripLayout {
  /** columns drawn: the year, plus the gap and the forecast window when there is one */
  total: number;
  gutter: number;
  slotW: number;
  /** air between two columns */
  gap: number;
  top: number;
  stripeH: number;
  rowGap: number;
  stripesBottom: number;
  height: number;
  /** every how many months a name is set */
  monthStep: number;
  forecastFit: ForecastLabel;
}

export interface StripInput {
  width: number;
  rows: number;
  compact: boolean;
  forecast: boolean;
}

export function stripLayout({ width, rows, compact, forecast }: StripInput): StripLayout {
  const total = YEAR_SLOTS + (forecast ? GAP_SLOTS + FORECAST_SLOTS : 0);
  const multi = rows > 1;
  const gutter = multi && !compact ? GUTTER : 0;
  const slotW = Math.max(0, width - gutter) / total;
  const strip = compact ? STRIP.compact : STRIP.wide;
  const stripeH = multi ? strip.multi : strip.single;
  const rowGap = multi ? 3 : 0;
  const stripesBottom = strip.top + rows * stripeH + (rows - 1) * rowGap;
  const forecastW = FORECAST_SLOTS * slotW;
  return {
    total,
    gutter,
    slotW,
    gap: slotW > 12 ? 2 : 1,
    top: strip.top,
    stripeH,
    rowGap,
    stripesBottom,
    height: stripesBottom + strip.below,
    // a month is three dekads; a narrow strip names every second, third or sixth month
    monthStep: MONTH_STEPS.find((k) => k >= (compact ? 2 : 1) && slotW * 3 * k >= MONTH_NAME_PX) ?? 12,
    forecastFit: !compact && forecastW >= 80 ? 'two' : forecastW >= 72 ? 'one' : 'above',
  };
}

/** Left edge of a column, px from the left of the strip. */
export function xOfSlot(l: StripLayout, slot: number): number {
  return l.gutter + slot * l.slotW;
}

/** The dekad of the year under a point `x` px from the left of the strip; the gutter and the forecast clamp to the year. */
export function slotAt(l: StripLayout, x: number): number {
  const slot = Math.floor((x - l.gutter) / Math.max(1, l.slotW));
  return Math.min(YEAR_SLOTS - 1, Math.max(0, slot));
}

/** The dekads that hold an observation, each once and in order: the ticks under the strip mark these and no others. */
export function observationSlots(dates: readonly string[]): number[] {
  const slots = new Set(dates.map(dekadSlot).filter((s) => s >= 0));
  return [...slots].sort((a, b) => a - b);
}
