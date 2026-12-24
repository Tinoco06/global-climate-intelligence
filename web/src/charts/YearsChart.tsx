import { useId, useState, type CSSProperties, type PointerEvent, type ReactElement } from 'react';
import type { Legend } from '../types';
import { formatDayMonth, yearSlots } from '../domain/dates';
import { SLOTS } from '../domain/history';
import { fmtNum } from '../domain/format';
import { markUnseen } from '../hooks/unseen';
import { useElementWidth } from '../hooks/useElementWidth';
import { useI18n } from '../i18n';
import { ChartTable, type TableSpec } from './ChartTable';
import { Axes, Bands, M, frameOf, type Frame } from './SeriesChart';
import { bandPath, linePath, nearestIndex, spreadLabels, type Domain } from './scale';
import { rangeText, type BandSlots } from '../domain/compendium';

/** A year of the curves: its values by dekad slot and its place in the fixed colour order (1–4; 5 is the dashed ink of the ENSO section). */
export interface YearLine {
  /** identifies the line (and names it when there is no `label`) */
  year: number;
  /** 1–4: --year-1 … --year-4, in the order the reader chose the years; 5: neutral ink, dashed (ENSO analogs, ADR-0025) */
  slot: 1 | 2 | 3 | 4 | 5;
  /** by dekad slot of the axis (January first, or `startMonth` first) */
  values: readonly (number | null)[];
  /** statistics not here yet: the line is absent, not zero */
  pending?: boolean;
  /** name at the end of the line and in the tooltip, instead of the year ("1991–92") */
  label?: string;
  /** text of the legend entry, instead of the year ("1991–92 (pico 2.12)") */
  legendLabel?: string;
}

/** The band of the reference years behind the lines: its four edges by dekad slot and the years it is made of ("1991–2025"). */
export interface YearsBand {
  values: BandSlots;
  range: string;
}

interface Props {
  title: string;
  description: string;
  lines: readonly YearLine[];
  /** other loaded years, in faint grey and unnamed (no band, no average) */
  others?: readonly { year: number; values: readonly (number | null)[] }[];
  /** the reference years' band, drawn behind everything else; absent = no band */
  band?: YearsBand | undefined;
  legend: Legend;
  domain: Domain;
  /** slot of the selected date, drawn as a rule */
  selectedSlot: number | null;
  /** month the axis starts in, 0–11 (default 0, January): the slots of every line and of the band then start there too */
  startMonth?: number;
  table: TableSpec;
  height?: number;
}

/** Every year is drawn on the same Jan–Dec axis: dates are read at their day and month in a common non-leap year. */
const AXIS_YEAR = 2001;
const MAX_Y_LABEL = 36;
/** width of one character of a name at the end of a line, px (the names are short and in the chart's own font) */
const CHAR_W = 6.5;

/** The 36 dates of the axis: January–December of the common year, or `startMonth` on into the next one. */
function axisDates(startMonth: number): string[] {
  if (startMonth === 0) return yearSlots(AXIS_YEAR);
  return Array.from({ length: 36 }, (_, i) => {
    const mi = startMonth + Math.floor(i / 3);
    return `${AXIS_YEAR + Math.floor(mi / 12)}-${String((mi % 12) + 1).padStart(2, '0')}-${['01', '11', '21'][i % 3]}`;
  });
}

interface End {
  year: number;
  name: string;
  slot: YearLine['slot'];
  x: number;
  y: number;
}

/** Each line's name (its year, or its label) at the end of the line; names that would collide are moved apart, never hidden. */
function EndNames({ lines, f, dates }: { lines: readonly YearLine[]; f: Frame; dates: readonly string[] }) {
  const ends: End[] = lines.flatMap((l) => {
    for (let s = SLOTS - 1; s >= 0; s--) {
      const v = l.values[s];
      if (v !== null && v !== undefined) return [{ year: l.year, name: l.label ?? String(l.year), slot: l.slot, x: f.xd(dates[s] as string), y: f.y(v) }];
    }
    return [];
  });
  return (
    <g className="years-names">
      {spreadLabels(ends, 13, 60).map((e) => {
        const right = e.x + Math.max(MAX_Y_LABEL, e.name.length * CHAR_W) > f.W;
        return (
          <g key={e.year}>
            <circle cx={e.x} cy={e.y} r={3} className={`years-dot years-dot-${e.slot}`} />
            <text x={right ? e.x - 6 : e.x + 7} y={right ? e.y - 7 : e.y + 4} textAnchor={right ? 'end' : 'start'} className="chart-endlabel years-name">
              {e.name}
            </text>
          </g>
        );
      })}
    </g>
  );
}

function Tip({ lines, band, slot, f, dates, pendingText }: { lines: readonly YearLine[]; band?: YearsBand | undefined; slot: number; f: Frame; dates: readonly string[]; pendingText: string }) {
  const { t, locale } = useI18n();
  const left = Math.min(Math.max(f.xd(dates[slot] as string), 84), f.W - 84);
  return (
    <div className="chart-tip" style={{ '--tip-x': `${left}px` } as CSSProperties} aria-hidden="true">
      <p className="chart-tip-date">{formatDayMonth(dates[slot] as string, locale)}</p>
      {lines.map((l) => {
        const v = l.values[slot] ?? null;
        return (
          <div key={l.year} className="chart-tip-row">
            <span className={`chart-key chart-key-y${l.slot}`} />
            <span className="chart-tip-label num">{l.label ?? l.year}</span>
            <span className="num chart-tip-value">{l.pending ? pendingText : (fmtNum(v) ?? t.common.noData)}</span>
          </div>
        );
      })}
      {band && (
        <>
          <div className="chart-tip-row chart-tip-band">
            <span className="chart-key chart-key-band-outer" />
            <span className="chart-tip-label">{t.history.bandRange(band.range)}</span>
            <span className="num chart-tip-value">{rangeText(band.values.min[slot] ?? null, band.values.max[slot] ?? null, t.history.bandTo, t.common.noData)}</span>
          </div>
          <div className="chart-tip-row chart-tip-band">
            <span className="chart-key chart-key-band-inner" />
            <span className="chart-tip-label">{t.history.bandCentral(band.range)}</span>
            <span className="num chart-tip-value">{rangeText(band.values.q25[slot] ?? null, band.values.q75[slot] ?? null, t.history.bandTo, t.common.noData)}</span>
          </div>
        </>
      )}
    </div>
  );
}

/**
 * The regional mean of up to four years through Jan–Dec, one 2 px line each in a fixed colour order, named at its
 * end. The SPI classes are the background bands and the value axis is shared by every line. A missing value breaks
 * the line. Between the years nothing is drawn but the engine's band of the reference years, when there is one: the
 * lightest area is the range of their means (lowest to highest) and the darker one the middle half of the years.
 */
export function YearsChart({ title, description, lines, others = [], band, legend, domain, selectedSlot, startMonth = 0, table, height = 220 }: Props): ReactElement {
  const { t, locale } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const f = frameOf(width, height, AXIS_YEAR, domain, startMonth);
  const dates = axisDates(startMonth);
  const xs = dates.map((d) => f.xd(d));
  const path = (values: readonly (number | null)[]) => linePath(values.map((v, s) => ({ x: xs[s] as number, y: v === null ? null : f.y(v) })));
  const indexAt = (e: PointerEvent<SVGRectElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return nearestIndex(xs, ((e.clientX - r.left) / r.width) * (f.W - M.l - M.r) + M.l);
  };
  return (
    <figure ref={markUnseen} className="chart chart-series chart-years">
      <figcaption className="chart-head">
        <span className="chart-title">{title}</span>
        <span className="chart-unit">
          {t.assistant.units}: <span lang="es">{legend.units}</span>
        </span>
      </figcaption>
      {(lines.length > 1 || band) && (
        <ul className="chart-legend">
          {lines.map((l) => (
            <li key={l.year}>
              <span className={`chart-key chart-key-y${l.slot}`} aria-hidden="true" />
              <span className="num">{l.legendLabel ?? l.label ?? l.year}</span>
            </li>
          ))}
          {band && (
            <>
              <li>
                <span className="chart-key chart-key-band-outer" aria-hidden="true" />
                <span>{t.history.bandRange(band.range)}</span>
              </li>
              <li>
                <span className="chart-key chart-key-band-inner" aria-hidden="true" />
                <span>{t.history.bandCentral(band.range)}</span>
              </li>
            </>
          )}
        </ul>
      )}
      <div className="chart-plot" ref={ref}>
        {width > 0 && (
          <svg width={f.W} height={f.H} role="img" aria-labelledby={`${uid}-t ${uid}-d`} className="chart-svg">
            <title id={`${uid}-t`}>{title}</title>
            <desc id={`${uid}-d`}>{description}</desc>
            <Bands legend={legend} domain={domain} f={f} noDataX={Number.POSITIVE_INFINITY} uid={uid} />
            <Axes domain={domain} f={f} locale={locale} />
            {band && (
              <g className="years-band" aria-hidden="true">
                <path d={bandPath(xs, band.values.max.map((v) => (v === null ? null : f.y(v))), band.values.min.map((v) => (v === null ? null : f.y(v))))} className="years-band-outer" />
                <path d={bandPath(xs, band.values.q75.map((v) => (v === null ? null : f.y(v))), band.values.q25.map((v) => (v === null ? null : f.y(v))))} className="years-band-inner" />
              </g>
            )}
            <g className="years-others">
              {others.map((o) => (
                <path key={o.year} d={path(o.values)} className="chart-line chart-line-other" />
              ))}
            </g>
            {selectedSlot !== null && selectedSlot >= 0 && <line x1={xs[selectedSlot]} x2={xs[selectedSlot]} y1={M.t} y2={f.H - M.b} className="chart-selected" />}
            <g className="chart-marks">
              {lines.map((l) => (
                <path key={l.year} d={path(l.values)} className={`chart-line chart-line-y${l.slot}`} />
              ))}
            </g>
            <EndNames lines={lines} f={f} dates={dates} />
            {hover !== null && (
              <g className="chart-cross">
                <line x1={xs[hover]} x2={xs[hover]} y1={M.t} y2={f.H - M.b} />
                {lines.map((l) => {
                  const v = l.values[hover] ?? null;
                  return v === null ? null : <circle key={l.year} cx={xs[hover]} cy={f.y(v)} r={4} className={`years-dot years-dot-${l.slot}`} />;
                })}
              </g>
            )}
            <rect
              x={M.l}
              y={M.t}
              width={f.W - M.l - M.r}
              height={f.H - M.t - M.b}
              fill="transparent"
              className="chart-hit"
              onPointerMove={(e) => setHover(indexAt(e))}
              onPointerLeave={() => setHover(null)}
            />
          </svg>
        )}
        {hover !== null && width > 0 && <Tip lines={lines} band={band} slot={hover} f={f} dates={dates} pendingText={t.history.samePending} />}
      </div>
      <p className="chart-note chart-note-key">
        <span className="chart-refkey" aria-hidden="true" />
        <span>{t.chart.yAxis}</span>
      </p>
      <ChartTable spec={table} />
    </figure>
  );
}
