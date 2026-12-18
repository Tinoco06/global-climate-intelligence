import { useId, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import type { Legend } from '../types';
import {
  dateKey,
  dekadSlot,
  nearestDate,
  PLAYBACK_SPEEDS,
  rowShareParts,
  type PlaybackSpeed,
  type StripeColumn,
} from '../domain/timeline';
import { formatDateLong, monthShort, yearSlots } from '../domain/dates';
import { fmtPct } from '../domain/format';
import { useElementWidth } from '../hooks/useElementWidth';
import { Icon } from '../components/Icon';
import { useI18n } from '../i18n';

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
}

const FORECAST_SLOTS = 9;
const GAP_SLOTS = 1;

/**
 * Strip geometry, px. `top` is the month-label lane; `below` holds the playhead caret and the peak marker. The desktop
 * strip is 58 px tall in all, the content height of the 76 px dock (shell.css --dock-h); compact, 44 px of a 58 px dock.
 */
const STRIP = {
  wide: { top: 14, single: 32, multi: 14, below: 12 },
  compact: { top: 12, single: 26, multi: 11, below: 6 },
} as const;

/**
 * How the forecast window names itself, by its width in px: the word and the season inside it, the word alone inside
 * it, or (too narrow to hold the word) the word in the month lane above its right end.
 */
type ForecastLabel = 'two' | 'one' | 'above';
const forecastLabelFor = (width: number, compact: boolean): ForecastLabel =>
  !compact && width >= 80 ? 'two' : width >= 72 ? 'one' : 'above';

/** Room a month name needs, px: its 3 px inset, the widest short name at 10.5 px, and a little air before the next. */
const MONTH_NAME_PX = 27;
const MONTH_STEPS = [1, 2, 3, 6] as const;

/** Playback speed: a radio group, arrow keys move the choice and the focus together. */
function SpeedSwitch({ speed, onSpeed }: { speed: PlaybackSpeed; onSpeed: (s: PlaybackSpeed) => void }) {
  const { t } = useI18n();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLButtonElement>) => {
    const i = PLAYBACK_SPEEDS.indexOf(speed);
    const step = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    const n = (i + step + PLAYBACK_SPEEDS.length) % PLAYBACK_SPEEDS.length;
    const v = PLAYBACK_SPEEDS[n];
    if (v === undefined) return;
    onSpeed(v);
    refs.current[n]?.focus();
  };
  return (
    <div className="timeline-speed" role="radiogroup" aria-label={t.timeline.speed}>
      {PLAYBACK_SPEEDS.map((s, i) => (
        <button
          key={s}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={speed === s}
          tabIndex={speed === s ? 0 : -1}
          className="timeline-speed-opt num"
          onClick={() => onSpeed(s)}
          onKeyDown={onKey}
        >
          {s}×
        </button>
      ))}
    </div>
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
}

/** Play or pause, the selected date and what it is, and the speed. */
function TimelineControls(c: ControlsProps) {
  const { t, locale } = useI18n();
  const withSpeed = !c.compact && !c.forecast;
  return (
    <div className={`timeline-controls${withSpeed ? '' : ' no-speed'}`}>
      <button
        type="button"
        className="timeline-play"
        onClick={() => c.onPlaying(!c.playing)}
        disabled={!c.canPlay}
        aria-label={c.playing ? t.timeline.pause : t.timeline.play}
        title={c.playing ? t.timeline.pause : t.timeline.play}
      >
        <Icon name={c.playing ? 'pause' : 'play'} />
      </button>
      <p className="timeline-date num" aria-live="polite">
        {c.selected ? formatDateLong(c.selected, locale) : t.common.noData}
      </p>
      <p className="timeline-note">{c.note}</p>
      {withSpeed && <SpeedSwitch speed={c.speed} onSpeed={c.onSpeed} />}
    </div>
  );
}

interface WindowProps {
  x: number;
  width: number;
  top: number;
  bottom: number;
  compact: boolean;
  fit: ForecastLabel;
  word: string;
  forecast: { label: string; short: string };
}

/** The outlook's validity window after the observed year: dashed, in the forecast colour, and named as a forecast. */
function ForecastWindow({ x, width, top, bottom, compact, fit, word, forecast }: WindowProps) {
  const mid = top + (bottom - top) / 2;
  return (
    <g className="timeline-forecast">
      <title>{forecast.label}</title>
      <rect x={x + 1} y={top - 1} width={Math.max(0, width - 2)} height={bottom - top + 2} rx={4} />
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
        <text x={x + width} y={top - (compact ? 3 : 5)} textAnchor="end" className="timeline-forecast-label">
          {word}
        </text>
      )}
    </g>
  );
}

/**
 * The timeline is data: every column is one 10-day observation, split into the share of the territory in each
 * drought class (dry on top, wet below, no data at the bottom). Dates a source lacks are hatched and cannot be
 * selected; playback and scrubbing visit only available dates and never interpolate between them.
 */
export function Timeline(p: Props) {
  const { t, locale } = useI18n();
  const uid = useId().replace(/:/g, '');
  const [wrapRef, width] = useElementWidth<HTMLDivElement>();
  const [hoverDate, setHoverDate] = useState<string | null>(null);
  const dragging = useRef(false);

  const slots = yearSlots(p.year);
  const total = slots.length + (p.forecast ? GAP_SLOTS + FORECAST_SLOTS : 0);
  const multi = p.rows.length > 1;
  const gutter = multi ? (p.compact ? 0 : 84) : 0;
  const plotW = Math.max(0, width - gutter);
  const slotW = total > 0 ? plotW / total : 0;
  const gap = slotW > 12 ? 2 : 1;
  const strip = p.compact ? STRIP.compact : STRIP.wide;
  const top = strip.top;
  const stripeH = multi ? strip.multi : strip.single;
  const rowGap = multi ? 3 : 0;
  const stripesBottom = top + p.rows.length * stripeH + (p.rows.length - 1) * rowGap;
  const height = stripesBottom + strip.below;
  const xOf = (slot: number) => gutter + slot * slotW;
  const fit = forecastLabelFor(FORECAST_SLOTS * slotW, p.compact);
  // a month is three dekads; a narrow strip names every second, third or sixth month so no name runs into the next.
  // The last two names give way to a forecast word set in the month lane.
  const monthStep = MONTH_STEPS.find((k) => k >= (p.compact ? 2 : 1) && slotW * 3 * k >= MONTH_NAME_PX) ?? 12;
  const namesMonth = (m: number) => m % monthStep === 0 && !(p.forecast && fit === 'above' && m >= 10);
  const available = new Set(p.dates);
  const selectedSlot = dekadSlot(p.selected);
  const idx = p.dates.indexOf(p.selected);
  const order = [...p.legend.classes.keys()]; // dry_3 … wet_3, as in the catalog

  const valueText = (d: string) => {
    const date = formatDateLong(d, locale);
    if (multi) {
      const parts = rowShareParts(
        p.rows.map((r) => ({ label: r.label, share: r.shareAt(d) })),
        (s) => fmtPct(s, 0) ?? '',
        t.common.noData,
      );
      return t.timeline.valueTextRows(date, parts);
    }
    const s = p.rows[0]?.shareAt(d) ?? null;
    return s === null ? t.timeline.valueTextNone(date) : t.timeline.valueText(date, fmtPct(s, 0) ?? '');
  };

  const dateAt = (clientX: number, el: Element) => {
    const r = el.getBoundingClientRect();
    const slot = Math.floor((clientX - r.left - gutter) / Math.max(1, slotW));
    return nearestDate(p.dates, Math.min(35, Math.max(0, slot)));
  };

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!p.dates.length) return;
    dragging.current = true;
    e.currentTarget.setPointerCapture(e.pointerId);
    if (p.playing) p.onPlaying(false);
    const d = dateAt(e.clientX, e.currentTarget);
    if (d && d !== p.selected) p.onSelect(d);
  };
  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = dateAt(e.clientX, e.currentTarget);
    if (e.pointerType === 'mouse') setHoverDate(d);
    if (dragging.current && d && d !== p.selected) p.onSelect(d);
  };
  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    dragging.current = false;
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  };
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const next = dateKey(p.dates, p.selected, e.key);
    if (next === null) return;
    e.preventDefault();
    if (p.playing) p.onPlaying(false);
    if (next !== p.selected) p.onSelect(next);
  };

  const hatch = `tl-hatch-${uid}`;
  const last = p.dates[p.dates.length - 1];
  const hoverSlot = hoverDate ? dekadSlot(hoverDate) : -1;

  return (
    <section className={`timeline${p.compact ? ' is-compact' : ''}`} aria-label={t.timeline.aria(p.year)} data-obstruct="bottom">
      <TimelineControls
        selected={p.selected}
        note={p.note ?? (p.selected === last ? t.timeline.latest : t.timeline.observedSpan)}
        canPlay={p.dates.length >= 2 && p.forecast === null}
        playing={p.playing}
        onPlaying={p.onPlaying}
        speed={p.speed}
        onSpeed={p.onSpeed}
        forecast={p.forecast !== null}
        compact={p.compact}
      />

      <div
        ref={wrapRef}
        className="timeline-track"
        role="slider"
        tabIndex={p.dates.length ? 0 : -1}
        aria-label={t.timeline.sliderAria}
        aria-describedby={`tl-desc-${uid}`}
        aria-valuemin={1}
        aria-valuemax={Math.max(1, p.dates.length)}
        aria-valuenow={idx + 1}
        aria-valuetext={p.selected ? valueText(p.selected) : t.common.noData}
        onKeyDown={onKey}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onPointerLeave={() => setHoverDate(null)}
      >
        <p id={`tl-desc-${uid}`} className="sr-only">
          {t.timeline.legend} {t.timeline.noInterp}
        </p>
        {width > 0 && (
          <svg width={width} height={height} className="timeline-svg" aria-hidden="true">
            <defs>
              <pattern id={hatch} width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="0" y1="0" x2="0" y2="5" className="timeline-hatch" strokeWidth="1.2" />
              </pattern>
            </defs>

            {Array.from({ length: 12 }, (_, m) => (
              <g key={m}>
                <line x1={xOf(m * 3)} x2={xOf(m * 3)} y1={top - (p.compact ? 3 : 5)} y2={stripesBottom} className="timeline-month-rule" />
                {namesMonth(m) && (
                  <text x={xOf(m * 3) + 3} y={top - (p.compact ? 3 : 5)} className="timeline-month">
                    {monthShort(m, locale)}
                  </text>
                )}
              </g>
            ))}

            {multi &&
              !p.compact &&
              p.rows.map((r, ri) => (
                <text key={r.id} x={0} y={top + ri * (stripeH + rowGap) + stripeH / 2 + 4} className="timeline-rowlabel">
                  {r.label}
                </text>
              ))}

            {p.rows.map((r, ri) => {
              const y0 = top + ri * (stripeH + rowGap);
              return slots.map((d, s) => {
                const x = xOf(s) + gap / 2;
                const w = Math.max(1, slotW - gap);
                const col = r.stripes.get(d);
                if (!available.has(d) || !col) {
                  return <rect key={`${r.id}-${d}`} x={x} y={y0} width={w} height={stripeH} fill={`url(#${hatch})`} className="timeline-missing" />;
                }
                if (!col.shares) {
                  return <rect key={`${r.id}-${d}`} x={x} y={y0} width={w} height={stripeH} fill={p.legend.no_data_color} rx={1} />;
                }
                let y = y0;
                const parts = order.map((ci) => {
                  const h = (col.shares?.[ci] ?? 0) * stripeH;
                  const rect = h > 0.01 ? <rect key={ci} x={x} y={y} width={w} height={h} fill={p.legend.classes[ci]?.color} /> : null;
                  y += h;
                  return rect;
                });
                const nd = col.nodata * stripeH;
                return (
                  <g key={`${r.id}-${d}`}>
                    {parts}
                    {nd > 0.01 && <rect x={x} y={y0 + stripeH - nd} width={w} height={nd} fill={p.legend.no_data_color} />}
                  </g>
                );
              });
            })}

            {hoverSlot >= 0 && hoverSlot !== selectedSlot && (
              <rect x={xOf(hoverSlot)} y={top - 1} width={slotW} height={stripesBottom - top + 2} className="timeline-hover" rx={2} />
            )}

            {selectedSlot >= 0 && available.has(p.selected) && (
              <g className="timeline-playhead">
                <rect x={xOf(selectedSlot) + 0.5} y={top - 2} width={Math.max(2, slotW - 1)} height={stripesBottom - top + 4} rx={2.5} />
                <path d={`M${xOf(selectedSlot) + slotW / 2 - 4},${stripesBottom + 7} l4,-5 l4,5 z`} />
              </g>
            )}

            {!p.compact &&
              p.markers.map((mk) => {
                const s = dekadSlot(mk.date);
                if (s < 0) return null;
                const cx = xOf(s) + slotW / 2;
                return mk.kind === 'peak' ? (
                  <g key={`${mk.kind}-${mk.date}`} className="timeline-marker">
                    <circle cx={cx} cy={stripesBottom + 10} r={2.6} />
                    <title>{mk.label}</title>
                  </g>
                ) : null;
              })}

            {p.forecast && (
              <ForecastWindow
                x={xOf(slots.length + GAP_SLOTS)}
                width={FORECAST_SLOTS * slotW}
                top={top}
                bottom={stripesBottom}
                compact={p.compact}
                fit={fit}
                word={t.situation.forecast}
                forecast={p.forecast}
              />
            )}
          </svg>
        )}
        {hoverDate && hoverSlot >= 0 && (
          <span className="timeline-tip" style={{ left: Math.min(Math.max(xOf(hoverSlot) + slotW / 2, 90), width - 90) }}>
            {valueText(hoverDate)}
          </span>
        )}
      </div>
    </section>
  );
}
