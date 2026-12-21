import { useId, useMemo, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactElement } from 'react';
import { formatDateLong, formatDayMonth, monthShort, yearSlots } from '../domain/dates';
import { SHARE_BINS, SLOTS, moveCursor, pickAt, type Cursor, type HistoryRow } from '../domain/history';
import { fmtPct } from '../domain/format';
import { useElementWidth } from '../hooks/useElementWidth';
import { InfoTip } from '../components/InfoTip';
import { useI18n } from '../i18n';
import { ChartTable } from './ChartTable';

interface Props {
  /** newest year first */
  rows: readonly HistoryRow[];
  selectedYear: number;
  selectedDate: string;
  /** a cell chosen by click, tap or Enter: the year and the exact date */
  onPick: (year: number, date: string) => void;
  /** colour of a date that is in the file but has no value */
  noValueColor: string;
  regionName: string;
  productName: string;
  /** rows whose statistics are still on their way, for the progress line */
  loaded: number;
}

const LABEL = 38;
const AXIS = 16;
const ROW = 13;
const GAP = 2;
const MIN_PLOT = 400;
const STEP = ROW + GAP;
const AXIS_DATES = yearSlots(2001);

/** Cell rectangles as one path per bin: about 1,300 cells draw as a handful of elements. */
function rectPath(cells: readonly { x: number; y: number }[], w: number): string {
  return cells.map((c) => `M${c.x.toFixed(1)},${c.y}h${w.toFixed(1)}v${ROW}h${(-w).toFixed(1)}z`).join('');
}

interface Geometry {
  W: number;
  H: number;
  cw: number;
}

/** Month names over the columns (every other month on a narrow plot) and the year at the start of each row. */
function Labels({ rows, g, selectedYear }: { rows: readonly HistoryRow[]; g: Geometry; selectedYear: number }) {
  const { locale } = useI18n();
  return (
    <>
      {Array.from({ length: 12 }, (_, m) =>
        g.W > 380 || m % 2 === 0 ? (
          <text key={m} x={LABEL + m * 3 * g.cw + 1} y={11} className="chart-tick">
            {monthShort(m, locale)}
          </text>
        ) : null,
      )}
      {rows.map((r, i) => (
        <text key={r.year} x={LABEL - 6} y={AXIS + i * STEP + ROW - 3} textAnchor="end" className={r.year === selectedYear ? 'chart-tick hist-year is-sel' : 'chart-tick hist-year'}>
          {r.year}
        </text>
      ))}
    </>
  );
}

/**
 * Year × dekad matrix of one region and source. Each cell is the engine's share of the territory with the indicator
 * at −1 or less, in five classed bins of one warm hue (lighter = less, in the dark theme brighter = more). A date the
 * year does not have is hatched; a year still arriving is a faint row; nothing is filled in. A click, a tap or Enter
 * picks the cell's year and exact date.
 */
export function HistoryMatrix({ rows, selectedYear, selectedDate, onPick, noValueColor, regionName, productName, loaded }: Props): ReactElement {
  const { t, locale } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [hover, setHover] = useState<Cursor | null>(null);
  const [cursor, setCursor] = useState<Cursor | null>(null);
  const [focused, setFocused] = useState(false);
  const W = Math.max(width, MIN_PLOT);
  const g: Geometry = { W, H: AXIS + rows.length * STEP, cw: (W - LABEL) / SLOTS };
  const w = Math.max(1, g.cw - 1);

  // the marks depend on the rows and the width only: hovering and the keyboard cursor do not redraw them
  const marks = useMemo(() => {
    const bins: { x: number; y: number }[][] = Array.from({ length: SHARE_BINS }, () => []);
    const noValue: { x: number; y: number }[] = [];
    const noDate: { x: number; y: number }[] = [];
    const pending: number[] = [];
    rows.forEach((r, ri) => {
      const y = AXIS + ri * STEP;
      if (r.state === 'pending') {
        pending.push(y);
        return;
      }
      r.cells.forEach((c, s) => {
        const pos = { x: LABEL + s * g.cw + 0.5, y };
        if (!c) noDate.push(pos);
        else if (c.bin < 0) noValue.push(pos);
        else bins[c.bin]?.push(pos);
      });
    });
    return { bins, noValue, noDate, pending };
  }, [rows, g.cw]);

  const selRow = rows.findIndex((r) => r.year === selectedYear);
  const selSlot = selectedDate.startsWith(`${selectedYear}-`) ? yearSlots(selectedYear).indexOf(selectedDate) : -1;

  const textOf = (c: Cursor): string => {
    const row = rows[c.row];
    if (!row) return '';
    if (row.state === 'pending') return t.history.cursorLoading(row.year);
    const cell = row.cells[c.slot];
    if (!cell) return t.history.cursorNoDate(row.year);
    const value = cell.share === null ? t.common.noData : t.history.tipShare(fmtPct(cell.share, 0) ?? '');
    return t.history.cursorText(row.year, formatDateLong(cell.date, locale), value);
  };

  const cellAt = (e: MouseEvent<SVGRectElement>): Cursor | null => {
    const r = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - r.left) / r.width) * (g.W - LABEL);
    const slot = Math.floor(x / g.cw);
    const row = Math.floor((e.clientY - r.top) / STEP);
    return slot < 0 || slot >= SLOTS || row < 0 || row >= rows.length ? null : { row, slot };
  };

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (!rows.length) return;
    const from = cursor ?? { row: Math.max(0, selRow), slot: Math.max(0, selSlot) };
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      const hit = pickAt(rows, from);
      if (hit) onPick(hit.year, hit.date);
      return;
    }
    const next = moveCursor(from, e.key, rows.length);
    if (!next) return;
    e.preventDefault();
    setCursor(next);
  };

  const shown = hover ?? (focused ? cursor : null);
  const hoverRow = hover ? rows[hover.row] : undefined;
  const hoverCell = hoverRow?.cells[hover?.slot ?? 0] ?? null;
  const tipLeft = hover ? Math.min(Math.max(LABEL + (hover.slot + 0.5) * g.cw, 80), g.W - 80) : 0;
  const above = hover !== null && hover.row > rows.length - 5 && rows.length > 6;
  const first = rows[rows.length - 1]?.year ?? 0;
  const last = rows[0]?.year ?? 0;

  return (
    <figure className="chart hist">
      <figcaption className="chart-head">
        <span className="chart-title">{t.history.matrixUnit}</span>
        <InfoTip id="shareDry" />
      </figcaption>
      <ul className="hist-legend" aria-label={t.history.legendAria}>
        {Array.from({ length: SHARE_BINS }, (_, i) => (
          <li key={i}>
            <span className={`hist-sw hist-b${i}`} aria-hidden="true" />
            {t.history.binLabel((i * 100) / SHARE_BINS, ((i + 1) * 100) / SHARE_BINS)}
          </li>
        ))}
        <li>
          <span className="hist-sw hist-sw-nodate" aria-hidden="true" />
          {t.history.legendNoDate}
        </li>
        <li>
          <span className="hist-sw" style={{ background: noValueColor }} aria-hidden="true" />
          {t.history.legendNoValue}
        </li>
      </ul>
      <div className="hist-scroll" ref={ref}>
        <div
          className="hist-plot"
          style={{ width: W }}
          tabIndex={0}
          role="application"
          aria-label={t.history.matrixAria(regionName, productName, first, last)}
          aria-describedby={`${uid}-keys`}
          onKeyDown={onKeyDown}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        >
          {width > 0 && (
            <svg width={W} height={g.H} className="chart-svg" aria-hidden="true">
              <defs>
                <pattern id={`${uid}-h`} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                  <line x1="0" y1="0" x2="0" y2="5" className="chart-hatch" strokeWidth="1" />
                </pattern>
              </defs>
              <Labels rows={rows} g={g} selectedYear={selectedYear} />
              <g className="hist-cells">
                {marks.bins.map((cells, i) => (cells.length ? <path key={i} d={rectPath(cells, w)} className={`hist-c hist-c${i}`} /> : null))}
                {marks.noValue.length > 0 && <path d={rectPath(marks.noValue, w)} fill={noValueColor} />}
                {marks.noDate.length > 0 && <path d={rectPath(marks.noDate, w)} fill={`url(#${uid}-h)`} />}
                {marks.pending.map((y) => (
                  <rect key={y} x={LABEL} y={y} width={g.W - LABEL} height={ROW} rx={2} className="hist-pending" />
                ))}
              </g>
              {selRow >= 0 && selSlot >= 0 && <rect x={LABEL + selSlot * g.cw - 0.5} y={AXIS + selRow * STEP - 1.5} width={g.cw + 1} height={ROW + 3} rx={2} className="hist-sel" />}
              {shown && <rect x={LABEL + shown.slot * g.cw - 0.5} y={AXIS + shown.row * STEP - 1} width={g.cw + 1} height={ROW + 2} rx={2} className="heat-hover" />}
              <rect
                x={LABEL}
                y={AXIS}
                width={g.W - LABEL}
                height={Math.max(0, g.H - AXIS)}
                fill="transparent"
                className="chart-hit is-clickable"
                onPointerMove={(e) => setHover(cellAt(e))}
                onPointerLeave={() => setHover(null)}
                onClick={(e) => {
                  const c = cellAt(e);
                  const hit = c ? pickAt(rows, c) : null;
                  if (c) setCursor(c);
                  if (hit) onPick(hit.year, hit.date);
                }}
              />
            </svg>
          )}
          {hover && hoverRow && (
            <div
              className={above ? 'chart-tip is-above' : 'chart-tip'}
              style={{ '--tip-x': `${tipLeft}px`, top: above ? AXIS + hover.row * STEP - 6 : AXIS + hover.row * STEP + ROW + 6 } as CSSProperties}
              aria-hidden="true"
            >
              <p className="chart-tip-name num">{hoverRow.year}</p>
              <p className="chart-tip-date">{formatDayMonth(AXIS_DATES[hover.slot] as string, locale)}</p>
              <div className="chart-tip-row">
                <span className="num chart-tip-value">
                  {hoverRow.state === 'pending' ? t.history.samePending : !hoverCell ? t.history.sameNoDate : hoverCell.share === null ? t.common.noData : t.history.tipShare(fmtPct(hoverCell.share, 0) ?? '')}
                </span>
              </div>
              <p className="chart-tip-date">
                {productName} · {regionName}
              </p>
            </div>
          )}
        </div>
      </div>
      <p className="sr-only" id={`${uid}-keys`}>
        {t.history.keys}
      </p>
      <p className="sr-only" role="status" aria-live="polite">
        {focused && cursor ? textOf(cursor) : ''}
      </p>
      <p className="chart-note">{t.history.binRule}</p>
      <p className="chart-note" role="status">
        {loaded < rows.length ? t.history.loadingYears(loaded, rows.length) : t.history.allYears(rows.length)}
      </p>
      <ChartTable
        spec={{
          caption: t.history.tableCaption(regionName, productName),
          columns: [{ label: t.history.yearCol }, ...AXIS_DATES.map((d) => ({ label: formatDayMonth(d, locale), num: true }))],
          rows: rows.map((r) => [
            r.year,
            ...r.cells.map((c) => (r.state === 'pending' ? t.history.samePending : c === null ? t.common.noData : c.share === null ? t.common.noData : (fmtPct(c.share, 0) ?? t.common.noData))),
          ]),
          selectedRow: selRow,
        }}
      />
    </figure>
  );
}
