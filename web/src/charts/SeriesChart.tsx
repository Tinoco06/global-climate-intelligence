import { useId, useState, type CSSProperties, type PointerEvent, type ReactElement } from 'react';
import type { Legend } from '../types';
import { dateToMs, formatDateLong, monthShort } from '../domain/dates';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { markUnseen } from '../hooks/unseen';
import { useElementWidth } from '../hooks/useElementWidth';
import { useI18n } from '../i18n';
import type { Locale } from '../i18n/locale';
import { areaPath, linear, linePath, nearestIndex, spiTicks, valuesKey, zeroStop, type Domain } from './scale';
import { ChartTable, type TableSpec } from './ChartTable';

export interface SeriesPoint {
  date: string;
  value: number | null;
}

export interface Series {
  id: string;
  label: string;
  points: readonly SeriesPoint[];
  /** identity: the first series is drawn in ink, the second in the accent, always in this order */
  tone: 'ink' | 'accent';
}

interface Props {
  title: string;
  description: string;
  series: readonly Series[];
  legend: Legend;
  year: number;
  domain: Domain;
  selected: string | null;
  /** last date with data; the rest of the year is hatched, never extrapolated */
  lastDataDate: string | null;
  onSelect?: (date: string) => void;
  /** the chart's numbers as a table; omit when a shared table follows */
  table?: TableSpec;
  height?: number;
}

export const M = { l: 30, r: 12, t: 10, b: 22 };
const TONES: readonly Series['tone'][] = ['ink', 'accent'];

/** The plot's geometry: pixel size and the two scales, shared by every layer of the chart. */
export interface Frame {
  W: number;
  H: number;
  y: (v: number) => number;
  xd: (d: string) => number;
  /** x of the first day of the m-th month of the axis (0–11, counted from `startMonth`) */
  xMonth: (m: number) => number;
  /** month the axis starts in (0 = January); dates run on to the day before the same day a year later */
  startMonth: number;
}

/**
 * The plot's geometry for one year of dates starting in `year`. The axis runs from the first day of `startMonth` (0 =
 * January, the default) for twelve months, so July–June is `startMonth` 6 with the second half in `year + 1`.
 */
export function frameOf(width: number, height: number, year: number, domain: Domain, startMonth = 0): Frame {
  const W = Math.max(width, 240);
  const first = Date.UTC(year, startMonth, 1);
  const x = linear([first, Date.UTC(year + 1, startMonth, 1) - 86_400_000], [M.l, W - M.r]);
  return {
    W,
    H: height,
    y: linear(domain, [height - M.b, M.t]),
    xd: (d) => x(dateToMs(d)),
    xMonth: (m) => x(Date.UTC(year, startMonth + m, 1)),
    startMonth,
  };
}

const valueAt = (s: Series, date: string | null): number | null => (date === null ? null : (s.points.find((q) => q.date === date)?.value ?? null));

interface EndLabel {
  id: string;
  label: string;
  tone: Series['tone'];
  x: number;
  y: number;
}

/** Each series' last value with a position, for its name at the end of its line. */
function endsOf(series: readonly Series[], f: Frame): EndLabel[] {
  return series.flatMap((s) => {
    const p = [...s.points].reverse().find((q) => q.value !== null);
    return p && p.value !== null ? [{ id: s.id, label: s.label, tone: s.tone, x: f.xd(p.date), y: f.y(p.value) }] : [];
  });
}

/**
 * Series names at the ends of their lines, drawn only when the ends sit apart. Ends that converge are not nudged
 * apart, which would detach the names from their lines: the legend above the chart names them instead.
 */
function EndLabels({ labels }: { labels: readonly EndLabel[] }) {
  const crowded = labels.some((a, i) => labels.some((b, j) => j > i && Math.abs(a.y - b.y) < 13 && Math.abs(a.x - b.x) < 90));
  if (crowded) return null;
  return (
    <>
      {labels.map((l) => (
        <text key={l.id} x={l.x + 6} y={l.y + 4} className={`chart-endlabel chart-endlabel-${l.tone}`}>
          {l.label}
        </text>
      ))}
    </>
  );
}

/**
 * One vertical gradient per tone for the fill under a line: strongest at the top and bottom of the domain, clear at
 * zero. The fill therefore grows with the distance from usual rain and adds nothing where the indicator is near 0.
 */
function AreaGradients({ uid, domain, f }: { uid: string; domain: Domain; f: Frame }) {
  const z = zeroStop(domain);
  return (
    <>
      {TONES.map((tone) => (
        <linearGradient key={tone} id={`${uid}-a-${tone}`} gradientUnits="userSpaceOnUse" x1={0} x2={0} y1={f.y(domain[1])} y2={f.y(domain[0])}>
          <stop offset={0} className={`chart-stop chart-stop-${tone}`} />
          <stop offset={z} className={`chart-stop chart-stop-${tone} is-zero`} />
          <stop offset={1} className={`chart-stop chart-stop-${tone}`} />
        </linearGradient>
      ))}
      <pattern id={`${uid}-h`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <line x1="0" y1="0" x2="0" y2="5" className="chart-hatch" strokeWidth="1" />
      </pattern>
    </>
  );
}

/** The legend classes as background bands, and the hatched part of the year that has no data yet. */
export function Bands({ legend, domain, f, noDataX, uid }: { legend: Legend; domain: Domain; f: Frame; noDataX: number; uid: string }) {
  return (
    <g className="chart-bands">
      {legend.classes.map((c) => {
        const top = f.y(Math.min(c.max ?? domain[1], domain[1]));
        const h = Math.max(0, f.y(Math.max(c.min ?? domain[0], domain[0])) - top);
        return <rect key={c.id} x={M.l} y={top} width={f.W - M.l - M.r} height={h} fill={c.color} className="chart-band" />;
      })}
      {noDataX < f.W - M.r && <rect x={noDataX} y={M.t} width={f.W - M.r - noDataX} height={f.H - M.t - M.b} fill={`url(#${uid}-h)`} />}
    </g>
  );
}

/** Value ticks with their faint grid, the dashed 1991–2020 baseline at 0, and the months along the bottom. */
export function Axes({ domain, f, locale }: { domain: Domain; f: Frame; locale: Locale }) {
  return (
    <g className="chart-axes">
      {spiTicks(domain).map((v) => (
        <g key={v}>
          {v !== 0 && <line x1={M.l} x2={f.W - M.r} y1={f.y(v)} y2={f.y(v)} className="chart-grid" />}
          <text x={M.l - 6} y={f.y(v) + 3.5} textAnchor="end" className="chart-tick num">
            {fmtNum(v, 0)}
          </text>
        </g>
      ))}
      <line x1={M.l} x2={f.W - M.r} y1={f.y(0)} y2={f.y(0)} className="chart-ref" />
      {Array.from({ length: 12 }, (_, m) => {
        const a = f.xMonth(m);
        const month = (f.startMonth + m) % 12;
        return (
          <g key={m}>
            <line x1={a} x2={a} y1={f.H - M.b} y2={f.H - M.b + 4} className="chart-axis" />
            {(f.W > 420 || m % 2 === 0) && (
              <text x={a + 2} y={f.H - 6} className="chart-tick">
                {monthShort(month, locale)}
              </text>
            )}
          </g>
        );
      })}
      <line x1={M.l} x2={f.W - M.r} y1={f.H - M.b} y2={f.H - M.b} className="chart-axis" />
    </g>
  );
}

/**
 * The lines and the fill between each line and the zero line. Keyed on the values: new data draws itself in from the
 * start of the year (the line traced along the time axis, the fill fading in behind it); the same data never replays.
 */
function Marks({ series, f, uid }: { series: readonly Series[]; f: Frame; uid: string }) {
  const multi = series.length > 1;
  const key = series.map((s) => `${s.id}:${valuesKey(s.points.map((p) => p.value))}`).join('/');
  return (
    <g key={key} className={multi ? 'chart-marks is-multi' : 'chart-marks'}>
      {series.map((s) => {
        const pts = s.points.map((p) => ({ x: f.xd(p.date), y: p.value === null ? null : f.y(p.value) }));
        return (
          <g key={s.id}>
            <path d={areaPath(pts, f.y(0))} className="chart-area" fill={`url(#${uid}-a-${s.tone})`} />
            <path d={linePath(pts)} className={`chart-line chart-line-${s.tone}`} />
          </g>
        );
      })}
      {multi && <EndLabels labels={endsOf(series, f)} />}
    </g>
  );
}

const at = (x: number, y = 0): CSSProperties => ({ transform: `translate(${x}px, ${y}px)` });

/** The selected date: a vertical rule and one dot per series, gliding to a new date instead of jumping. */
function SelectedMark({ series, selected, f }: { series: readonly Series[]; selected: string; f: Frame }) {
  const x = f.xd(selected);
  return (
    <g className="chart-sel">
      <line x1={0} x2={0} y1={M.t} y2={f.H - M.b} className="chart-selected" style={at(x)} />
      {series.map((s) => {
        const v = valueAt(s, selected);
        return v === null ? null : <circle key={s.id} cx={0} cy={0} r={4.5} className={`chart-dot chart-dot-${s.tone}`} style={at(x, f.y(v))} />;
      })}
    </g>
  );
}

/** The crosshair at the hovered date, with every series' dot on it. */
function Crosshair({ series, date, f }: { series: readonly Series[]; date: string; f: Frame }) {
  const x = f.xd(date);
  return (
    <g className="chart-cross">
      <line x1={0} x2={0} y1={M.t} y2={f.H - M.b} style={at(x)} />
      {series.map((s) => {
        const v = valueAt(s, date);
        return v === null ? null : <circle key={s.id} cx={0} cy={0} r={4} className={`chart-dot chart-dot-${s.tone}`} style={at(x, f.y(v))} />;
      })}
    </g>
  );
}

/** The hovered date's values, each with its legend class. Decorative for assistive technology: the table holds them. */
function Tip({ series, date, legend, f }: { series: readonly Series[]; date: string; legend: Legend; f: Frame }) {
  const { t, classNames, locale } = useI18n();
  const multi = series.length > 1;
  const left = Math.min(Math.max(f.xd(date), 84), f.W - 84);
  return (
    <div className="chart-tip" style={{ '--tip-x': `${left}px` } as CSSProperties} aria-hidden="true">
      <p className="chart-tip-date">{formatDateLong(date, locale)}</p>
      {series.map((s) => {
        const v = valueAt(s, date);
        const c = classOf(v, legend);
        return (
          <div key={s.id} className="chart-tip-row">
            {multi && <span className={`chart-key chart-key-${s.tone}`} />}
            {multi && <span className="chart-tip-label">{s.label}</span>}
            <span className="num chart-tip-value">{fmtNum(v) ?? t.common.noData}</span>
            {c && (
              <span className="chart-tip-class">
                <span className="chart-tip-swatch" style={{ background: c.color }} />
                {classLabel(c, classNames, locale)}
              </span>
            )}
          </div>
        );
      })}
    </div>
  );
}

/**
 * Drought indicator through the year: the catalog classes as background bands, the zero line as the 1991–2020
 * baseline, missing values breaking the line, a crosshair with every series' value, and a table view.
 */
export function SeriesChart({ title, description, series, legend, year, domain, selected, lastDataDate, onSelect, table, height = 200 }: Props): ReactElement {
  const { t, locale } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const f = frameOf(width, height, year, domain);
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const hoverDate = hover === null ? null : (dates[hover] ?? null);
  return (
    <figure ref={markUnseen} className="chart chart-series">
      <ChartHead title={title} series={series} legend={legend} />
      <div className="chart-plot" ref={ref}>
        {width > 0 && (
          <svg width={f.W} height={f.H} role="img" aria-labelledby={`${uid}-t ${uid}-d`} className="chart-svg">
            <title id={`${uid}-t`}>{title}</title>
            <desc id={`${uid}-d`}>{description}</desc>
            <defs>
              <AreaGradients uid={uid} domain={domain} f={f} />
            </defs>
            <Bands legend={legend} domain={domain} f={f} noDataX={lastDataDate ? f.xd(lastDataDate) : M.l} uid={uid} />
            <Axes domain={domain} f={f} locale={locale} />
            <Marks series={series} f={f} uid={uid} />
            {selected && dates.includes(selected) && <SelectedMark series={series} selected={selected} f={f} />}
            {hoverDate && <Crosshair series={series} date={hoverDate} f={f} />}
            <HitArea f={f} dates={dates} onHover={setHover} onSelect={onSelect} />
          </svg>
        )}
        {hoverDate && width > 0 && <Tip series={series} date={hoverDate} legend={legend} f={f} />}
      </div>
      <p className="chart-note chart-note-key">
        <span className="chart-refkey" aria-hidden="true" />
        <span>{t.chart.yAxis}</span>
      </p>
      {lastDataDate && (
        <p className="chart-note">
          {t.chart.noDataAfter(formatDateLong(lastDataDate, locale))}
          {onSelect ? ` ${t.chart.clickHint}` : ''}
        </p>
      )}
      {table && <ChartTable spec={table} />}
    </figure>
  );
}

interface HitProps {
  f: Frame;
  dates: readonly string[];
  onHover: (index: number | null) => void;
  onSelect?: (date: string) => void;
}

/** The plot's pointer surface: hovering finds the nearest date, a click or tap selects it. */
function HitArea({ f, dates, onHover, onSelect }: HitProps) {
  const indexAt = (e: { clientX: number; currentTarget: SVGRectElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    return nearestIndex(dates.map(f.xd), ((e.clientX - r.left) / r.width) * (f.W - M.l - M.r) + M.l);
  };
  return (
    <rect
      x={M.l}
      y={M.t}
      width={f.W - M.l - M.r}
      height={f.H - M.t - M.b}
      fill="transparent"
      className={onSelect ? 'chart-hit is-clickable' : 'chart-hit'}
      onPointerMove={(e: PointerEvent<SVGRectElement>) => {
        const i = indexAt(e);
        onHover(i < 0 ? null : i);
      }}
      onPointerLeave={() => onHover(null)}
      onClick={(e) => {
        // read the date from the click itself: a touch tap has no hover before it
        const d = onSelect ? dates[indexAt(e)] : undefined;
        if (d && onSelect) onSelect(d);
      }}
    />
  );
}

/** Title, the unit of the values (from the data package, in Spanish), and the series key when there are two lines. */
function ChartHead({ title, series, legend }: { title: string; series: readonly Series[]; legend: Legend }) {
  const { t } = useI18n();
  return (
    <>
      <figcaption className="chart-head">
        <span className="chart-title">{title}</span>
        <span className="chart-unit">
          {t.assistant.units}: <span lang="es">{legend.units}</span>
        </span>
      </figcaption>
      {series.length > 1 && (
        <ul className="chart-legend">
          {series.map((s) => (
            <li key={s.id}>
              <span className={`chart-key chart-key-${s.tone}`} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
