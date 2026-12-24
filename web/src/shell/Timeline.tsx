import { useId, useRef, useState, type CSSProperties, type DragEvent, type KeyboardEvent, type PointerEvent } from 'react';
import type { Legend } from '../types';
import { dateKey, dekadSlot, nearestDate, PLAYBACK_SPEEDS, rowShareParts, type PlaybackSpeed, type StripeColumn } from '../domain/timeline';
import { formatDateLong, monthShort, yearSlots } from '../domain/dates';
import { fmtPct } from '../domain/format';
import { useElementWidth } from '../hooks/useElementWidth';
import { Segmented } from '../components/ui';
import { useI18n } from '../i18n';
import { YearSelect, type YearSelectProps } from './YearSelect';
import { FORECAST_SLOTS, GAP_SLOTS, YEAR_SLOTS, observationSlots, slotAt, stripLayout, xOfSlot, type ForecastLabel, type StripLayout } from './timelineLayout';

export interface TimelineRow {
  id: string;
  label: string;
  stripes: Map<string, StripeColumn>;
  /** engine share of this row's valid area with SPI-3 ≤ −1 on a date; read for the accessible value and the hover tip */
  shareAt: (date: string) => number | null;
}

export interface TimelineMarker {
  date: string;
  kind: 'peak' | 'latest';
  label: string;
}

interface Props {
  year: number;
  /** selectable dates: only the dates the source has, sorted */
  dates: readonly string[];
  selected: string;
  onSelect: (date: string) => void;
  rows: readonly TimelineRow[];
  legend: Legend;
  playing: boolean;
  onPlaying: (p: boolean) => void;
  speed: PlaybackSpeed;
  onSpeed: (s: PlaybackSpeed) => void;
  markers: readonly TimelineMarker[];
  /** outlook view: the forecast season after the observed year, drawn apart and never played */
  forecast: { label: string; short: string } | null;
  /** short note under the date (e.g. the common period in the compare view) */
  note?: string;
  compact: boolean;
  /** the year selector (schema 2.x); absent when the package has one year only */
  years?: YearSelectProps;
}

/** Play and pause as one glyph: the two halves of the triangle straighten into the two bars, and back. */
function PlayGlyph({ playing }: { playing: boolean }) {
  return (
    <span className={`tl-glyph${playing ? ' is-pause' : ''}`} aria-hidden="true">
      <span className="tl-glyph-a" />
      <span className="tl-glyph-b" />
    </span>
  );
}

/** Playback speed: a radio group (the shared segmented control); arrow keys move the choice and the focus together. */
function SpeedSwitch({ speed, onSpeed }: { speed: PlaybackSpeed; onSpeed: (s: PlaybackSpeed) => void }) {
  const { t } = useI18n();
  return (
    <Segmented
      label={t.timeline.speed}
      className="timeline-speed"
      options={PLAYBACK_SPEEDS.map((s) => ({ value: String(s), label: <span className="num">{s}×</span> }))}
      value={String(speed)}
      onChange={(v) => {
        const s = PLAYBACK_SPEEDS.find((x) => String(x) === v);
        if (s !== undefined) onSpeed(s);
      }}
    />
  );
}

interface ControlsProps {
  selected: string;
  /** what the selected date is: the latest with data, an observed date, the common period, a forecast window */
  note: string;
  canPlay: boolean;
  playing: boolean;
  onPlaying: (p: boolean) => void;
  speed: PlaybackSpeed;
  onSpeed: (s: PlaybackSpeed) => void;
  /** the outlook draws a forecast window that is never played: no speed to choose */
  forecast: boolean;
  compact: boolean;
  years?: YearSelectProps;
}

/** Play or pause, the selected date and what it is, the year and the speed. */
function TimelineControls(c: ControlsProps) {
  const { t, locale } = useI18n();
  const withSpeed = !c.compact && !c.forecast;
  const label = c.playing ? t.timeline.pause : t.timeline.play;
  return (
    <div className={`timeline-controls${withSpeed ? '' : ' no-speed'}${c.years ? ' with-year' : ''}`}>
      <button
        type="button"
        className={`timeline-play${c.playing ? ' is-playing' : ''}`}
        onClick={() => c.onPlaying(!c.playing)}
        disabled={!c.canPlay}
        data-magnetic={c.canPlay ? 'on' : 'off'}
        aria-label={label}
        title={label}
      >
        <PlayGlyph playing={c.playing} />
      </button>
      <p className="timeline-date num" aria-live="polite">
        {c.selected ? formatDateLong(c.selected, locale) : t.common.noData}
      </p>
      {c.years && <YearSelect {...c.years} />}
      <p className="timeline-note">{c.note}</p>
      {withSpeed && <SpeedSwitch speed={c.speed} onSpeed={c.onSpeed} />}
    </div>
  );
}

/** Month rules and names over the strip; a narrow strip names fewer months, and gives the last two up to a forecast word. */
function MonthLane({ l, forecast, compact }: { l: StripLayout; forecast: boolean; compact: boolean }) {
  const { locale } = useI18n();
  const y = l.top - (compact ? 3 : 5);
  const named = (m: number) => m % l.monthStep === 0 && !(forecast && l.forecastFit === 'above' && m >= 10);
  return (
    <g>
      {Array.from({ length: 12 }, (_, m) => (
        <g key={m}>
          <line x1={xOfSlot(l, m * 3)} x2={xOfSlot(l, m * 3)} y1={y} y2={l.stripesBottom} className="timeline-month-rule" />
          {named(m) && (
            <text x={xOfSlot(l, m * 3) + 3} y={y} className="timeline-month">
              {monthShort(m, locale)}
            </text>
          )}
        </g>
      ))}
    </g>
  );
}

/** A column's place in the year, for the opening that fades the columns in from the first dekad to the last. */
type Ordered = CSSProperties & { '--i': number };
const inOrder = (i: number): Ordered => ({ '--i': i });

interface StripeRowProps {
  row: TimelineRow;
  y0: number;
  l: StripLayout;
  slots: readonly string[];
  available: ReadonlySet<string>;
  legend: Legend;
  hatch: string;
}

/**
 * One row of the strip: each column one 10-day observation, split into the share of the territory in each drought
 * class (dry on top, wet below, no data at the bottom). A date the source lacks is hatched; nothing is filled in.
 */
function StripeRow({ row, y0, l, slots, available, legend, hatch }: StripeRowProps) {
  const order = [...legend.classes.keys()]; // dry_3 … wet_3, as in the catalog
  const w = Math.max(1, l.slotW - l.gap);
  return (
    <g className="timeline-row">
      {slots.map((d, s) => {
        const x = xOfSlot(l, s) + l.gap / 2;
        const col = row.stripes.get(d);
        const delay = inOrder(s);
        if (!available.has(d) || !col) {
          return <rect key={d} x={x} y={y0} width={w} height={l.stripeH} fill={`url(#${hatch})`} className="timeline-missing" style={delay} />;
        }
        if (!col.shares) {
          return <rect key={d} x={x} y={y0} width={w} height={l.stripeH} fill={legend.no_data_color} rx={1} className="timeline-col" style={delay} />;
        }
        let y = y0;
        const parts = order.map((ci) => {
          const h = (col.shares?.[ci] ?? 0) * l.stripeH;
          const rect = h > 0.01 ? <rect key={ci} x={x} y={y} width={w} height={h} fill={legend.classes[ci]?.color} /> : null;
          y += h;
          return rect;
        });
        const nd = col.nodata * l.stripeH;
        return (
          <g key={d} className="timeline-col" style={delay}>
            {parts}
            {nd > 0.01 && <rect x={x} y={y0 + l.stripeH - nd} width={w} height={nd} fill={legend.no_data_color} />}
          </g>
        );
      })}
    </g>
  );
}

/** A small tick under each dekad that has an observation, and under no other: playback visits exactly these. */
function ObservationTicks({ dates, l }: { dates: readonly string[]; l: StripLayout }) {
  return (
    <g className="timeline-ticks">
      {observationSlots(dates).map((s) => (
        <rect key={s} x={xOfSlot(l, s) + l.slotW / 2 - 0.75} y={l.stripesBottom + 8} width={1.5} height={3} rx={0.75} />
      ))}
    </g>
  );
}

/** Where the playhead stands: a CSS transform, so a change of date glides instead of jumping. */
const at = (l: StripLayout, slot: number) => ({ transform: `translateX(${xOfSlot(l, slot)}px)` });

/**
 * The playhead's soft light, drawn behind the strip: it shows around the selected column and between its neighbours,
 * never over the column, so the colours of the observation keep their exact values.
 */
function PlayheadGlow({ slot, l, glow }: { slot: number; l: StripLayout; glow: string }) {
  return (
    <g className="timeline-playhead" style={at(l, slot)}>
      <rect className="timeline-playhead-glow" x={-3} y={l.top - 5} width={l.slotW + 6} height={l.stripesBottom - l.top + 10} rx={5} filter={`url(#${glow})`} />
    </g>
  );
}

/**
 * The selected column, framed in the accent with a caret below. It glides from date to date; the strip under it
 * shows only the observations themselves, so the glide passes over them without inventing any.
 */
function Playhead({ slot, l }: { slot: number; l: StripLayout }) {
  const w = Math.max(2, l.slotW - 1);
  return (
    <g className="timeline-playhead" style={at(l, slot)}>
      <rect className="timeline-playhead-frame" x={0.5} y={l.top - 2} width={w} height={l.stripesBottom - l.top + 4} rx={2.5} />
      <path className="timeline-playhead-caret" d={`M${l.slotW / 2 - 4},${l.stripesBottom + 7} l4,-5 l4,5 z`} />
    </g>
  );
}

function PeakMarks({ markers, l }: { markers: readonly TimelineMarker[]; l: StripLayout }) {
  return (
    <g>
      {markers.map((mk) => {
        const s = dekadSlot(mk.date);
        if (s < 0 || mk.kind !== 'peak') return null;
        return (
          <g key={`${mk.kind}-${mk.date}`} className="timeline-marker">
            <circle cx={xOfSlot(l, s) + l.slotW / 2} cy={l.stripesBottom + 9.5} r={2.6} />
            <title>{mk.label}</title>
          </g>
        );
      })}
    </g>
  );
}

interface WindowProps {
  l: StripLayout;
  compact: boolean;
  word: string;
  forecast: { label: string; short: string };
}

/** The outlook's validity window after the observed year: dashed, in the forecast colour, and named as a forecast. */
function ForecastWindow({ l, compact, word, forecast }: WindowProps) {
  const x = xOfSlot(l, YEAR_SLOTS + GAP_SLOTS);
  const width = FORECAST_SLOTS * l.slotW;
  const mid = l.top + (l.stripesBottom - l.top) / 2;
  const fit: ForecastLabel = l.forecastFit;
  return (
    <g className="timeline-forecast">
      <title>{forecast.label}</title>
      <rect x={x + 1} y={l.top - 1} width={Math.max(0, width - 2)} height={l.stripesBottom - l.top + 2} rx={4} />
      {fit === 'two' && (
        <text x={x + 7} y={mid - 2} className="timeline-forecast-label">
          <tspan>{word}</tspan>
          <tspan x={x + 7} dy={13} className="timeline-forecast-season">
            {forecast.short}
          </tspan>
        </text>
      )}
      {fit === 'one' && (
        <text x={x + 5} y={mid + 4} className="timeline-forecast-label">
          {word}
        </text>
      )}
      {fit === 'above' && (
        <text x={x + width} y={l.top - (compact ? 3 : 5)} textAnchor="end" className="timeline-forecast-label">
          {word}
        </text>
      )}
    </g>
  );
}

interface SvgProps {
  p: Props;
  l: StripLayout;
  width: number;
  uid: string;
  hoverDate: string | null;
}

/** The strip itself: months, rows of observations, the observation ticks, the playhead, the peak and the forecast. */
function TimelineSvg({ p, l, width, uid, hoverDate }: SvgProps) {
  const { t } = useI18n();
  const slots = yearSlots(p.year);
  const available = new Set(p.dates);
  const selectedSlot = dekadSlot(p.selected);
  const hoverSlot = hoverDate ? dekadSlot(hoverDate) : -1;
  const hatch = `tl-hatch-${uid}`;
  const glow = `tl-glow-${uid}`;
  const rowY = (ri: number) => l.top + ri * (l.stripeH + l.rowGap);
  const head = selectedSlot >= 0 && available.has(p.selected);
  return (
    <svg width={width} height={l.height} className="timeline-svg" aria-hidden="true">
      <defs>
        <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <line x1="0" y1="0" x2="0" y2="5" className="timeline-hatch" strokeWidth="1.2" />
        </pattern>
        <filter id={glow} x="-100%" y="-30%" width="300%" height="160%">
          <feGaussianBlur stdDeviation="2.6" />
        </filter>
      </defs>
      <MonthLane l={l} forecast={p.forecast !== null} compact={p.compact} />
      {head && <PlayheadGlow slot={selectedSlot} l={l} glow={glow} />}
      {l.gutter > 0 &&
        p.rows.map((r, ri) => (
          <text key={r.id} x={0} y={rowY(ri) + l.stripeH / 2 + 4} className="timeline-rowlabel">
            {r.label}
          </text>
        ))}
      {p.rows.map((r, ri) => (
        <StripeRow key={r.id} row={r} y0={rowY(ri)} l={l} slots={slots} available={available} legend={p.legend} hatch={hatch} />
      ))}
      {!p.compact && <ObservationTicks dates={p.dates} l={l} />}
      {hoverSlot >= 0 && hoverSlot !== selectedSlot && (
        <rect x={xOfSlot(l, hoverSlot)} y={l.top - 1} width={l.slotW} height={l.stripesBottom - l.top + 2} className="timeline-hover" rx={2} />
      )}
      {head && <Playhead slot={selectedSlot} l={l} />}
      {!p.compact && <PeakMarks markers={p.markers} l={l} />}
      {p.forecast && <ForecastWindow l={l} compact={p.compact} word={t.situation.forecast} forecast={p.forecast} />}
    </svg>
  );
}

/** The spoken value of a date: its share of the territory with rain clearly below usual, per row when there are several. */
function useValueText(rows: readonly TimelineRow[]): (d: string) => string {
  const { t, locale } = useI18n();
  return (d) => {
    const date = formatDateLong(d, locale);
    if (rows.length > 1) {
      const parts = rowShareParts(
        rows.map((r) => ({ label: r.label, share: r.shareAt(d) })),
        (s) => fmtPct(s, 0) ?? '',
        t.common.noData,
      );
      return t.timeline.valueTextRows(date, parts);
    }
    const s = rows[0]?.shareAt(d) ?? null;
    return s === null ? t.timeline.valueTextNone(date) : t.timeline.valueText(date, fmtPct(s, 0) ?? '');
  };
}

/** Pointer and keyboard on the strip: scrubbing and the arrow keys visit only the available dates. */
function useScrub(p: Props, l: StripLayout) {
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  const dragging = useRef(false);
  const dateAt = (clientX: number, el: Element) => nearestDate(p.dates, slotAt(l, clientX - el.getBoundingClientRect().left));
  const select = (d: string | null) => {
    if (d && d !== p.selected) p.onSelect(d);
  };
  const end = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    setScrubbing(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const handlers = {
    onPointerDown: (e: PointerEvent<HTMLDivElement>) => {
      if (!p.dates.length) return;
      dragging.current = true;
      setScrubbing(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      if (p.playing) p.onPlaying(false);
      select(dateAt(e.clientX, e.currentTarget));
    },
    onPointerMove: (e: PointerEvent<HTMLDivElement>) => {
      const d = dateAt(e.clientX, e.currentTarget);
      if (e.pointerType === 'mouse') setHoverDate(d);
      if (dragging.current) select(d);
    },
    onPointerUp: end,
    onPointerCancel: end,
    onPointerLeave: () => setHoverDate(null),
    // the browser's own drag, which starts when the press falls on selected text, would end the scrubbing
    onDragStart: (e: DragEvent<HTMLDivElement>) => e.preventDefault(),
    onKeyDown: (e: KeyboardEvent<HTMLDivElement>) => {
      const next = dateKey(p.dates, p.selected, e.key);
      if (next === null) return;
      e.preventDefault();
      if (p.playing) p.onPlaying(false);
      select(next);
    },
  };
  return { hoverDate, scrubbing, handlers };
}

/** The strip as one slider over the available dates, with its hover tip. */
function TimelineTrack(p: Props) {
  const { t } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const l = stripLayout({ width, rows: p.rows.length, compact: p.compact, forecast: p.forecast !== null });
  const { hoverDate, scrubbing, handlers } = useScrub(p, l);
  const valueText = useValueText(p.rows);
  const hoverSlot = hoverDate ? dekadSlot(hoverDate) : -1;
  return (
    <div
      ref={wrapRef}
      className={`timeline-track${scrubbing ? ' is-scrubbing' : ''}`}
      role="slider"
      tabIndex={p.dates.length ? 0 : -1}
      aria-label={t.timeline.sliderAria}
      aria-describedby={`tl-desc-${uid}`}
      aria-valuemin={1}
      aria-valuemax={Math.max(1, p.dates.length)}
      aria-valuenow={p.dates.indexOf(p.selected) + 1}
      aria-valuetext={p.selected ? valueText(p.selected) : t.common.noData}
      {...handlers}
    >
      <p id={`tl-desc-${uid}`} className="sr-only">
        {t.timeline.legend} {t.timeline.noInterp}
      </p>
      {width > 0 && <TimelineSvg p={p} l={l} width={width} uid={uid} hoverDate={hoverDate} />}
      {hoverDate && hoverSlot >= 0 && (
        <span className="timeline-tip" style={{ left: Math.min(Math.max(xOfSlot(l, hoverSlot) + l.slotW / 2, 90), width - 90) }}>
          {valueText(hoverDate)}
        </span>
      )}
    </div>
  );
}

/**
 * The timeline is data: every column is one 10-day observation, split into the share of the territory in each
 * drought class. Dates a source lacks are hatched and cannot be selected; playback and scrubbing visit only
 * available dates and never interpolate between them.
 */
export function Timeline(p: Props) {
  const { t } = useI18n();
  const last = p.dates[p.dates.length - 1];
  return (
    <section className={`timeline${p.compact ? ' is-compact' : ''}`} aria-label={t.timeline.aria(p.year)} aria-busy={p.years?.loading != null} data-obstruct="bottom">
      <TimelineControls
        selected={p.selected}
        note={p.years?.loading != null ? t.years.loading(p.years.loading) : (p.note ?? (p.selected === last ? t.timeline.latest : t.timeline.observedSpan(p.year)))}
        canPlay={p.dates.length >= 2 && p.forecast === null}
        playing={p.playing}
        onPlaying={p.onPlaying}
        speed={p.speed}
        onSpeed={p.onSpeed}
        forecast={p.forecast !== null}
        compact={p.compact}
        years={p.years}
      />
      <TimelineTrack {...p} />
    </section>
  );
}
