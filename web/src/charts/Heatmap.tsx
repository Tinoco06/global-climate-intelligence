import { useId, useState, type CSSProperties, type MouseEvent, type ReactElement } from 'react';
import type { Legend } from '../types';
import type { Heatmap as HeatmapData } from '../domain/heatmap';
import { dekadSlot } from '../domain/timeline';
import { formatDateLong, formatDayMonth, monthShort } from '../domain/dates';
import { classLabel } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { markUnseen } from '../hooks/unseen';
import { useElementWidth } from '../hooks/useElementWidth';
import { useI18n } from '../i18n';
import { valuesKey } from './scale';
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

/** Geometry shared by the layers: cell width, plot size and the dekad slot of each date column. */
interface Grid {
  W: number;
  H: number;
  cw: number;
  slots: readonly number[];
}

const at = (x: number, y: number): CSSProperties => ({ transform: `translate(${x}px, ${y}px)` });

/**
 * Every department × date cell in the colour of its class. Keyed on the values, whatever the row order: another
 * product reveals itself again along the time axis, while a new date, which only reorders the rows, does not.
 */
function Cells({ data, legend, g, uid }: { data: HeatmapData; legend: Legend; g: Grid; uid: string }) {
  const lastSlot = Math.max(-1, ...g.slots);
  const key = data.rows
    .map((r) => `${r.region.id}:${valuesKey(r.means)}`)
    .sort()
    .join('/');
  return (
    <>
      {lastSlot < SLOTS - 1 && (
        <rect x={(lastSlot + 1) * g.cw} y={0} width={(SLOTS - lastSlot - 1) * g.cw} height={g.H - AXIS - GAP} fill={`url(#${uid}-h)`} />
      )}
      <g key={key} className="heat-cells">
        {data.rows.map((r, ri) =>
          r.classes.map((k, ci) => {
            const slot = g.slots[ci] ?? -1;
            if (slot < 0) return null;
            const color = k < 0 ? legend.no_data_color : (legend.classes[k]?.color ?? legend.no_data_color);
            return <rect key={`${r.region.id}-${ci}`} x={slot * g.cw + 0.5} y={ri * (ROW + GAP)} width={Math.max(1, g.cw - 1)} height={ROW} rx={2} fill={color} />;
          }),
        )}
      </g>
    </>
  );
}

/**
 * The selected department's row and the selected date's column. The column glides along the time axis to a new date;
 * the row follows its department at once, because a new date reorders the rows instantly.
 */
function Selection({ data, g, selectedDate, selectedRegion }: { data: HeatmapData; g: Grid; selectedDate: string; selectedRegion: string }) {
  const row = data.rows.findIndex((r) => r.region.id === selectedRegion);
  const col = data.dates.indexOf(selectedDate);
  const slot = col >= 0 ? (g.slots[col] ?? -1) : -1;
  return (
    <>
      {row >= 0 && <rect x={0} y={-1} width={g.W} height={ROW + 2} className="heat-selrow" style={at(0, row * (ROW + GAP))} />}
      {slot >= 0 && <rect x={-0.5} y={-2} width={g.cw + 1} height={g.H - AXIS + 2} className="heat-selcol" style={at(slot * g.cw, 0)} />}
    </>
  );
}

/** The hovered cell: its department, date, value and class. Decorative for assistive technology: the table holds them. */
function Tip({ data, legend, g, hover }: { data: HeatmapData; legend: Legend; g: Grid; hover: Hover }) {
  const { t, classNames, locale } = useI18n();
  const row = data.rows[hover.row];
  const date = data.dates[hover.col];
  if (!row || !date) return null;
  const mean = row.means[hover.col] ?? null;
  const cls = legend.classes[row.classes[hover.col] ?? -1];
  const left = Math.min(Math.max((g.slots[hover.col] ?? 0) * g.cw, 70), g.W - 70);
  const style = { '--tip-x': `${left}px`, top: AXIS + hover.row * (ROW + GAP) + ROW + 6 } as CSSProperties;
  return (
    <div className="chart-tip" style={style} aria-hidden="true">
      <p className="chart-tip-name">{row.region.name}</p>
      <p className="chart-tip-date">{formatDateLong(date, locale)}</p>
      <div className="chart-tip-row">
        <span className="num chart-tip-value">{fmtNum(mean) ?? t.common.noData}</span>
        {cls && (
          <span className="chart-tip-class">
            <span className="chart-tip-swatch" style={{ background: cls.color }} />
            {classLabel(cls, classNames, locale)}
          </span>
        )}
      </div>
    </div>
  );
}

/** The department names: each one a button that selects its department. */
function Names({ data, selectedRegion, selectedDate, onSelect }: Pick<Props, 'data' | 'selectedRegion' | 'selectedDate' | 'onSelect'>) {
  return (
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
  );
}

/**
 * Department × date matrix: each cell is the department's area-weighted mean on that date, in the colour of its
 * class. Columns sit on their dekad of the year, so dates a product does not have stay visibly empty.
 */
export function Heatmap({ data, legend, selectedDate, selectedRegion, onSelect, title, description, caption }: Props): ReactElement {
  const { t, locale } = useI18n();
  return (
    <figure ref={markUnseen} className="chart heat">
      <figcaption className="chart-title">{title}</figcaption>
      <div className="heat-grid">
        <Names data={data} selectedRegion={selectedRegion} selectedDate={selectedDate} onSelect={onSelect} />
        <Plot data={data} legend={legend} selectedDate={selectedDate} selectedRegion={selectedRegion} onSelect={onSelect} title={title} description={description} />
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

/** Month names over the columns; every other month on a narrow plot. */
function Months({ g }: { g: Grid }) {
  const { locale } = useI18n();
  return (
    <>
      {Array.from({ length: 12 }, (_, m) =>
        g.W > 300 || m % 2 === 0 ? (
          <text key={m} x={m * 3 * g.cw + 1} y={11} className="chart-tick">
            {monthShort(m, locale)}
          </text>
        ) : null,
      )}
    </>
  );
}

interface SurfaceProps {
  data: HeatmapData;
  g: Grid;
  onHover: (h: Hover | null) => void;
  onSelect: Props['onSelect'];
}

/** The pointer surface over the cells: hovering finds the cell under the pointer, a click or tap selects it. */
function Surface({ data, g, onHover, onSelect }: SurfaceProps) {
  const cellAt = (e: MouseEvent<SVGRectElement>): Hover | null => {
    const r = e.currentTarget.getBoundingClientRect();
    const col = g.slots.indexOf(Math.floor(((e.clientX - r.left) / r.width) * SLOTS));
    const row = Math.floor((e.clientY - r.top) / (ROW + GAP));
    return col < 0 || row < 0 || row >= data.rows.length ? null : { row, col };
  };
  return (
    <rect
      x={0}
      y={0}
      width={g.W}
      height={g.H - AXIS}
      fill="transparent"
      className="chart-hit is-clickable"
      onPointerMove={(e) => onHover(cellAt(e))}
      onPointerLeave={() => onHover(null)}
      onClick={(e) => {
        const c = cellAt(e);
        const row = c ? data.rows[c.row] : undefined;
        const date = c ? data.dates[c.col] : undefined;
        if (row && date) onSelect(row.region.id, date);
      }}
    />
  );
}

/** The matrix itself: month labels, cells, the selection, and the pointer surface with its tooltip. */
function Plot({ data, legend, selectedDate, selectedRegion, onSelect, title, description }: Omit<Props, 'caption'>) {
  const uid = useId().replace(/:/g, '');
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Hover | null>(null);
  const W = Math.max(width, 180);
  const g: Grid = { W, H: AXIS + data.rows.length * (ROW + GAP), cw: W / SLOTS, slots: data.dates.map(dekadSlot) };
  return (
    <div className="heat-plot" ref={ref}>
      {width > 0 && (
        <svg width={W} height={g.H} role="img" aria-labelledby={`${uid}-t ${uid}-d`} className="chart-svg">
          <title id={`${uid}-t`}>{title}</title>
          <desc id={`${uid}-d`}>{description}</desc>
          <defs>
            <pattern id={`${uid}-h`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="5" className="chart-hatch" strokeWidth="1" />
            </pattern>
          </defs>
          <Months g={g} />
          <g transform={`translate(0 ${AXIS})`}>
            <Cells data={data} legend={legend} g={g} uid={uid} />
            <Selection data={data} g={g} selectedDate={selectedDate} selectedRegion={selectedRegion} />
            {hover && <rect x={0} y={-1} width={g.cw} height={ROW + 2} className="heat-hover" style={at((g.slots[hover.col] ?? 0) * g.cw, hover.row * (ROW + GAP))} />}
            <Surface data={data} g={g} onHover={setHover} onSelect={onSelect} />
          </g>
        </svg>
      )}
      {hover && <Tip data={data} legend={legend} g={g} hover={hover} />}
    </div>
  );
}
