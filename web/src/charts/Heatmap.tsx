import { useId, useState, type MouseEvent } from 'react';
import type { Legend } from '../types';
import type { Heatmap as HeatmapData } from '../domain/heatmap';
import { dekadSlot } from '../domain/timeline';
import { formatDateLong, formatDayMonth, monthShort } from '../domain/dates';
import { classLabel } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { useElementWidth } from '../hooks/useElementWidth';
import { useI18n } from '../i18n';
import { ChartTable } from './ChartTable';

interface Props {
  data: HeatmapData;
  legend: Legend;
  selectedDate: string;
  selectedRegion: string;
  onSelect: (regionId: string, date: string) => void;
  title: string;
  description: string;
  caption: string;
}

const SLOTS = 36;
const ROW = 16;
const GAP = 2;
const AXIS = 18;

interface Hover {
  row: number;
  col: number;
}

/**
 * Department × date matrix: each cell is the department's area-weighted mean on that date, in the colour of its
 * class. Columns sit on their dekad of the year, so dates a product does not have stay visibly empty.
 */
export function Heatmap({ data, legend, selectedDate, selectedRegion, onSelect, title, description, caption }: Props) {
  const { t, classNames, locale } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Hover | null>(null);
  const W = Math.max(width, 180);
  const cw = W / SLOTS;
  const H = AXIS + data.rows.length * (ROW + GAP);
  const slots = data.dates.map(dekadSlot);
  const selCol = data.dates.indexOf(selectedDate);
  const lastSlot = Math.max(-1, ...slots);

  const cellAt = (e: MouseEvent<SVGRectElement>): Hover | null => {
    const r = e.currentTarget.getBoundingClientRect();
    const slot = Math.floor(((e.clientX - r.left) / r.width) * SLOTS);
    const row = Math.floor((e.clientY - r.top) / (ROW + GAP));
    const col = slots.indexOf(slot);
    if (col < 0 || row < 0 || row >= data.rows.length) return null;
    return { row, col };
  };

  const hovered = hover ? data.rows[hover.row] : undefined;
  const hoverDate = hover ? data.dates[hover.col] : undefined;
  const hoverMean = hover && hovered ? (hovered.means[hover.col] ?? null) : null;
  const hoverCls = hover && hovered ? legend.classes[hovered.classes[hover.col] ?? -1] : undefined;

  return (
    <figure className="chart heat">
      <figcaption className="chart-title">{title}</figcaption>
      <div className="heat-grid">
        <ul className="heat-names" style={{ paddingTop: AXIS }}>
          {data.rows.map((r) => (
            <li key={r.region.id} style={{ height: ROW, marginBottom: GAP }}>
              <button
                type="button"
                className={r.region.id === selectedRegion ? 'heat-name is-sel' : 'heat-name'}
                aria-pressed={r.region.id === selectedRegion}
                onClick={() => onSelect(r.region.id, selectedDate)}
              >
                {r.region.name}
              </button>
            </li>
          ))}
        </ul>
        <div className="heat-plot" ref={ref}>
          {width > 0 && (
            <svg width={W} height={H} role="img" aria-labelledby={`${uid}-t ${uid}-d`} className="chart-svg">
              <title id={`${uid}-t`}>{title}</title>
              <desc id={`${uid}-d`}>{description}</desc>
              <defs>
                <pattern id={`${uid}-h`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="5" className="chart-hatch" strokeWidth="1" />
                </pattern>
              </defs>
              {Array.from({ length: 12 }, (_, m) =>
                W > 300 || m % 2 === 0 ? (
                  <text key={m} x={m * 3 * cw + 1} y={11} className="chart-tick">
                    {monthShort(m, locale)}
                  </text>
                ) : null,
              )}
              <g transform={`translate(0 ${AXIS})`}>
                {lastSlot < SLOTS - 1 && (
                  <rect x={(lastSlot + 1) * cw} y={0} width={(SLOTS - lastSlot - 1) * cw} height={H - AXIS - GAP} fill={`url(#${uid}-h)`} />
                )}
                {data.rows.map((r, ri) =>
                  r.classes.map((k, ci) => {
                    const slot = slots[ci] ?? -1;
                    if (slot < 0) return null;
                    const color = k < 0 ? legend.no_data_color : (legend.classes[k]?.color ?? legend.no_data_color);
                    return (
                      <rect
                        key={`${r.region.id}-${ci}`}
                        x={slot * cw + 0.5}
                        y={ri * (ROW + GAP)}
                        width={Math.max(1, cw - 1)}
                        height={ROW}
                        rx={1.5}
                        fill={color}
                      />
                    );
                  }),
                )}
                {data.rows.map((r, ri) =>
                  r.region.id === selectedRegion ? (
                    <rect key="selrow" x={0} y={ri * (ROW + GAP) - 1} width={W} height={ROW + 2} className="heat-selrow" />
                  ) : null,
                )}
                {selCol >= 0 && (slots[selCol] ?? -1) >= 0 && (
                  <rect x={(slots[selCol] ?? 0) * cw - 0.5} y={-2} width={cw + 1} height={H - AXIS + 2} className="heat-selcol" />
                )}
                {hover && (
                  <rect
                    x={(slots[hover.col] ?? 0) * cw}
                    y={hover.row * (ROW + GAP) - 1}
                    width={cw}
                    height={ROW + 2}
                    className="heat-hover"
                  />
                )}
                <rect
                  x={0}
                  y={0}
                  width={W}
                  height={H - AXIS}
                  fill="transparent"
                  className="chart-hit is-clickable"
                  onPointerMove={(e) => setHover(cellAt(e))}
                  onPointerLeave={() => setHover(null)}
                  onClick={(e) => {
                    const c = cellAt(e);
                    const row = c ? data.rows[c.row] : undefined;
                    const date = c ? data.dates[c.col] : undefined;
                    if (row && date) onSelect(row.region.id, date);
                  }}
                />
              </g>
            </svg>
          )}
          {hover && hovered && hoverDate && (
            <div
              className="chart-tip"
              style={{ left: Math.min(Math.max((slots[hover.col] ?? 0) * cw, 70), W - 70), top: AXIS + hover.row * (ROW + GAP) + ROW + 6 }}
              aria-hidden="true"
            >
              <p className="chart-tip-name">{hovered.region.name}</p>
              <p className="chart-tip-date">{formatDateLong(hoverDate, locale)}</p>
              <p className="chart-tip-row">
                <span className="num">{fmtNum(hoverMean) ?? t.common.noData}</span>
                {hoverCls && <span className="faint">{classLabel(hoverCls, classNames, locale)}</span>}
              </p>
            </div>
          )}
        </div>
      </div>
      <p className="chart-note">{t.risks.heatNote}</p>
      <ChartTable
        spec={{
          caption,
          columns: [{ label: t.controls.region }, ...data.dates.map((d) => ({ label: formatDayMonth(d, locale), num: true }))],
          rows: data.rows.map((r) => [r.region.name, ...r.means.map((m) => fmtNum(m) ?? t.common.noData)]),
          selectedRow: data.rows.findIndex((r) => r.region.id === selectedRegion),
        }}
      />
    </figure>
  );
}
