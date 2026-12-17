import { useId } from 'react';
import type { Legend } from '../types';
import { dateToMs, formatDateLong, monthShort } from '../domain/dates';
import { fmtNum } from '../domain/format';
import { es } from '../i18n/es';

export interface ChartPoint {
  date: string;
  value: number | null;
}

interface Props {
  title: string;
  description: string;
  points: ChartPoint[];
  legend: Legend;
  year: number;
  yDomain: [number, number];
  selectedDate?: string | null;
  /** Last date with data in this series; the axis continues to the end of the year without data. */
  lastDataDate: string;
  onSelectDate?: (date: string) => void;
}

const W = 440;
const H = 230;
const M = { l: 34, r: 8, t: 10, b: 26 };

/** Hand-written SVG time series with the legend classes as background bands. Missing values break the line. */
export function TimeSeriesChart({
  title,
  description,
  points,
  legend,
  year,
  yDomain,
  selectedDate,
  lastDataDate,
  onSelectDate,
}: Props) {
  const uid = useId().replace(/:/g, '');
  const x0 = dateToMs(`${year}-01-01`);
  const x1 = dateToMs(`${year}-12-31`);
  const [yMin, yMax] = yDomain;
  const px = (date: string) => M.l + ((dateToMs(date) - x0) / (x1 - x0)) * (W - M.l - M.r);
  const py = (v: number) => M.t + ((yMax - v) / (yMax - yMin)) * (H - M.t - M.b);
  const plotW = W - M.l - M.r;
  const plotH = H - M.t - M.b;

  const bands = legend.classes.map((c) => {
    const hi = Math.min(c.max ?? yMax, yMax);
    const lo = Math.max(c.min ?? yMin, yMin);
    return { c, y: py(hi), h: Math.max(0, py(lo) - py(hi)) };
  });

  const ticks = [-3, -2, -1.5, -1, 0, 1, 1.5, 2, 3].filter((t) => t >= yMin && t <= yMax);
  // extend with whole numbers if the domain is wider than the defaults
  for (let t = Math.ceil(yMin); t <= Math.floor(yMax); t++) {
    if (!ticks.includes(t) && (t < -3 || t > 3)) ticks.push(t);
  }

  const segments: string[] = [];
  let cur: string[] = [];
  for (const p of points) {
    if (p.value === null) {
      if (cur.length) segments.push(cur.join(' '));
      cur = [];
    } else {
      cur.push(`${cur.length ? 'L' : 'M'}${px(p.date).toFixed(1)},${py(p.value).toFixed(1)}`);
    }
  }
  if (cur.length) segments.push(cur.join(' '));

  const noDataX = px(lastDataDate);
  const months = Array.from({ length: 12 }, (_, m) => {
    const a = px(`${year}-${String(m + 1).padStart(2, '0')}-01`);
    const b = m === 11 ? M.l + plotW : px(`${year}-${String(m + 2).padStart(2, '0')}-01`);
    return { m, a, mid: (a + b) / 2 };
  });
  const sel = selectedDate ? points.find((p) => p.date === selectedDate) : undefined;

  return (
    <figure className="chart">
      <figcaption className="chart-title">{title}</figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-labelledby={`${uid}t ${uid}d`} className="chart-svg">
        <title id={`${uid}t`}>{title}</title>
        <desc id={`${uid}d`}>{description}</desc>
        <defs>
          <pattern id={`${uid}h`} width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="6" height="6" fill="#ffffff" />
            <line x1="0" y1="0" x2="0" y2="6" stroke="#7b8a94" strokeWidth="1.4" />
          </pattern>
        </defs>
        {bands.map(({ c, y, h }) => (
          <rect key={c.id} x={M.l} y={y} width={plotW} height={h} fill={c.color} opacity={0.42} />
        ))}
        {noDataX < M.l + plotW && (
          <rect x={noDataX} y={M.t} width={M.l + plotW - noDataX} height={plotH} fill={`url(#${uid}h)`} opacity={0.75} />
        )}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={M.l} x2={M.l + plotW} y1={py(t)} y2={py(t)} stroke="#0e2841" strokeOpacity={t === 0 ? 0.55 : 0.18} strokeWidth={t === 0 ? 1 : 0.75} strokeDasharray={t === 0 ? undefined : '2 3'} />
            <text x={M.l - 5} y={py(t) + 3.5} textAnchor="end" className="chart-tick">
              {fmtNum(t, Number.isInteger(t) ? 0 : 1)}
            </text>
          </g>
        ))}
        {months.map(({ m, a, mid }) => (
          <g key={m}>
            <line x1={a} x2={a} y1={M.t + plotH} y2={M.t + plotH + 4} stroke="#4b5b66" />
            <text x={mid} y={H - 7} textAnchor="middle" className="chart-tick">
              {monthShort(m)}
            </text>
          </g>
        ))}
        <rect x={M.l} y={M.t} width={plotW} height={plotH} fill="none" stroke="#4b5b66" strokeOpacity={0.6} />
        {sel && (
          <line x1={px(sel.date)} x2={px(sel.date)} y1={M.t} y2={M.t + plotH} stroke="#0e2841" strokeWidth={1.25} strokeDasharray="4 3" />
        )}
        {segments.map((d, i) => (
          <path key={i} d={d} fill="none" stroke="#0e2841" strokeWidth={1.8} strokeLinejoin="round" />
        ))}
        {points.map((p) =>
          p.value === null ? null : (
            <g key={p.date}>
              <circle
                cx={px(p.date)}
                cy={py(p.value)}
                r={p.date === selectedDate ? 5 : 2.6}
                fill={p.date === selectedDate ? '#ffffff' : '#0e2841'}
                stroke="#0e2841"
                strokeWidth={p.date === selectedDate ? 2.4 : 0}
              />
              {onSelectDate && (
                <circle
                  cx={px(p.date)}
                  cy={py(p.value)}
                  r={8}
                  fill="transparent"
                  className="chart-hit"
                  onClick={() => onSelectDate(p.date)}
                >
                  <title>{`${formatDateLong(p.date)}: ${fmtNum(p.value) ?? ''}`}</title>
                </circle>
              )}
            </g>
          ),
        )}
      </svg>
      <p className="chart-caption muted small">{es.chart.yAxis}</p>
      <p className="chart-caption muted small">
        {es.chart.noDataAfter(formatDateLong(lastDataDate))}
        {onSelectDate ? ` ${es.chart.clickHint}` : ''}
      </p>
    </figure>
  );
}

/** Y domain that contains every given series and the class thresholds, never narrower than ±3. */
export function yDomainFor(...series: (number | null)[][]): [number, number] {
  let lo = -3;
  let hi = 3;
  for (const s of series) {
    for (const v of s) {
      if (v === null) continue;
      lo = Math.min(lo, Math.floor(v));
      hi = Math.max(hi, Math.ceil(v));
    }
  }
  return [lo, hi];
}
