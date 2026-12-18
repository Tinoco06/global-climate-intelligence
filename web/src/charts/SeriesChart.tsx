import { useId, useState, type PointerEvent } from 'react';
import type { Legend } from '../types';
import { dateToMs, formatDateLong, monthShort } from '../domain/dates';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { useElementWidth } from '../hooks/useElementWidth';
import { useI18n } from '../i18n';
import { linear, linePath, nearestIndex, spiTicks, type Domain } from './scale';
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

const M = { l: 30, r: 12, t: 10, b: 22 };

interface EndLabel {
  id: string;
  label: string;
  tone: Series['tone'];
  x: number;
  y: number;
}

/** Each series' last value with a position, for its name at the end of its line. */
function endsOf(series: readonly Series[], xd: (d: string) => number, y: (v: number) => number): EndLabel[] {
  return series.flatMap((s) => {
    const p = [...s.points].reverse().find((q) => q.value !== null);
    return p && p.value !== null ? [{ id: s.id, label: s.label, tone: s.tone, x: xd(p.date), y: y(p.value) }] : [];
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
 * Drought indicator through the year: the catalog classes as background bands, the zero line as the 1991–2020
 * baseline, missing values breaking the line, a crosshair with every series' value, and a table view.
 */
export function SeriesChart({ title, description, series, legend, year, domain, selected, lastDataDate, onSelect, table, height = 200 }: Props) {
  const { t, classNames, locale } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const W = Math.max(width, 240);
  const H = height;
  const x0 = dateToMs(`${year}-01-01`);
  const x1 = dateToMs(`${year}-12-31`);
  const x = linear([x0, x1], [M.l, W - M.r]);
  const y = linear(domain, [H - M.b, M.t]);
  const xd = (d: string) => x(dateToMs(d));
  const dates = [...new Set(series.flatMap((s) => s.points.map((p) => p.date)))].sort();
  const xs = dates.map(xd);
  const hoverDate = hover === null ? null : (dates[hover] ?? null);
  const ticks = spiTicks(domain);
  const noDataX = lastDataDate ? xd(lastDataDate) : M.l;
  const multi = series.length > 1;

  const indexAt = (e: { clientX: number; currentTarget: SVGRectElement }) => {
    const r = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - r.left) / r.width) * (W - M.l - M.r) + M.l;
    return nearestIndex(xs, px);
  };
  const onMove = (e: PointerEvent<SVGRectElement>) => {
    const i = indexAt(e);
    setHover(i < 0 ? null : i);
  };

  const tipX = hoverDate ? xd(hoverDate) : 0;
  return (
    <figure className="chart">
      <figcaption className="chart-title">{title}</figcaption>
      {multi && (
        <ul className="chart-legend">
          {series.map((s) => (
            <li key={s.id}>
              <span className={`chart-key chart-key-${s.tone}`} aria-hidden="true" />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div className="chart-plot" ref={ref}>
        {width > 0 && (
          <svg width={W} height={H} role="img" aria-labelledby={`${uid}-t ${uid}-d`} className="chart-svg">
            <title id={`${uid}-t`}>{title}</title>
            <desc id={`${uid}-d`}>{description}</desc>
            <defs>
              <pattern id={`${uid}-h`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="5" className="chart-hatch" strokeWidth="1" />
              </pattern>
            </defs>
            {legend.classes.map((c) => {
              const hi = Math.min(c.max ?? domain[1], domain[1]);
              const lo = Math.max(c.min ?? domain[0], domain[0]);
              const top = y(hi);
              const h = Math.max(0, y(lo) - top);
              return <rect key={c.id} x={M.l} y={top} width={W - M.l - M.r} height={h} fill={c.color} className="chart-band" />;
            })}
            {noDataX < W - M.r && <rect x={noDataX} y={M.t} width={W - M.r - noDataX} height={H - M.t - M.b} fill={`url(#${uid}-h)`} />}
            {ticks.map((v) => (
              <g key={v}>
                {v !== 0 && <line x1={M.l} x2={W - M.r} y1={y(v)} y2={y(v)} className="chart-grid" />}
                <text x={M.l - 6} y={y(v) + 3.5} textAnchor="end" className="chart-tick num">
                  {fmtNum(v, 0)}
                </text>
              </g>
            ))}
            <line x1={M.l} x2={W - M.r} y1={y(0)} y2={y(0)} className="chart-ref" />
            {Array.from({ length: 12 }, (_, m) => {
              const a = x(dateToMs(`${year}-${String(m + 1).padStart(2, '0')}-01`));
              const show = W > 420 || m % 2 === 0;
              return (
                <g key={m}>
                  <line x1={a} x2={a} y1={H - M.b} y2={H - M.b + 4} className="chart-axis" />
                  {show && (
                    <text x={a + 2} y={H - 6} className="chart-tick">
                      {monthShort(m, locale)}
                    </text>
                  )}
                </g>
              );
            })}
            <line x1={M.l} x2={W - M.r} y1={H - M.b} y2={H - M.b} className="chart-axis" />
            {selected && dates.includes(selected) && <line x1={xd(selected)} x2={xd(selected)} y1={M.t} y2={H - M.b} className="chart-selected" />}
            {series.map((s) => (
              <path
                key={s.id}
                d={linePath(s.points.map((p) => ({ x: xd(p.date), y: p.value === null ? null : y(p.value) })))}
                className={`chart-line chart-line-${s.tone}`}
              />
            ))}
            {multi && <EndLabels labels={endsOf(series, xd, y)} />}
            {series.map((s) => {
              const p = s.points.find((q) => q.date === selected);
              if (!p || p.value === null) return null;
              return <circle key={s.id} cx={xd(p.date)} cy={y(p.value)} r={4.5} className={`chart-dot chart-dot-${s.tone}`} />;
            })}
            {hoverDate && (
              <g className="chart-cross">
                <line x1={tipX} x2={tipX} y1={M.t} y2={H - M.b} />
                {series.map((s) => {
                  const p = s.points.find((q) => q.date === hoverDate);
                  return p && p.value !== null ? <circle key={s.id} cx={tipX} cy={y(p.value)} r={4} className={`chart-dot chart-dot-${s.tone}`} /> : null;
                })}
              </g>
            )}
            <rect
              x={M.l}
              y={M.t}
              width={W - M.l - M.r}
              height={H - M.t - M.b}
              fill="transparent"
              className={onSelect ? 'chart-hit is-clickable' : 'chart-hit'}
              onPointerMove={onMove}
              onPointerLeave={() => setHover(null)}
              onClick={(e) => {
                // read the date from the click itself: a touch tap has no hover before it
                if (!onSelect) return;
                const i = indexAt(e);
                const d = i < 0 ? null : dates[i];
                if (d) onSelect(d);
              }}
            />
          </svg>
        )}
        {hoverDate && width > 0 && (
          <div className="chart-tip" style={{ left: Math.min(Math.max(tipX, 80), W - 80) }} aria-hidden="true">
            <p className="chart-tip-date">{formatDateLong(hoverDate, locale)}</p>
            {series.map((s) => {
              const v = s.points.find((q) => q.date === hoverDate)?.value ?? null;
              const c = classOf(v, legend);
              return (
                <p key={s.id} className="chart-tip-row">
                  {multi && <span className={`chart-key chart-key-${s.tone}`} />}
                  {multi && <span className="chart-tip-label">{s.label}</span>}
                  <span className="num">{fmtNum(v) ?? t.common.noData}</span>
                  {c && <span className="faint">{classLabel(c, classNames, locale)}</span>}
                </p>
              );
            })}
          </div>
        )}
      </div>
      <p className="chart-note chart-note-key">
        <span className="chart-refkey" aria-hidden="true" />
        <span>{t.chart.yAxis}</span>
      </p>
      {lastDataDate && <p className="chart-note">{t.chart.noDataAfter(formatDateLong(lastDataDate, locale))}{onSelect ? ` ${t.chart.clickHint}` : ''}</p>}
      {table && <ChartTable spec={table} />}
    </figure>
  );
}
