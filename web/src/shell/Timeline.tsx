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
  const top = p.compact ? 12 : 16;
  const stripeH = p.compact ? (multi ? 13 : 26) : multi ? 21 : 42;
  const rowGap = multi ? 3 : 0;
  const stripesBottom = top + p.rows.length * stripeH + (p.rows.length - 1) * rowGap;
  const height = stripesBottom + (p.compact ? 6 : 14);
  const xOf = (slot: number) => gutter + slot * slotW;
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
      <div className="timeline-controls">
        <button
          type="button"
          className="timeline-play"
          onClick={() => p.onPlaying(!p.playing)}
          disabled={p.dates.length < 2 || p.forecast !== null}
          aria-label={p.playing ? t.timeline.pause : t.timeline.play}
          title={p.playing ? t.timeline.pause : t.timeline.play}
        >
          <Icon name={p.playing ? 'pause' : 'play'} />
        </button>
        <div className="timeline-date">
          <p className="timeline-date-main num" aria-live="polite">
            {p.selected ? formatDateLong(p.selected, locale) : t.common.noData}
          </p>
          <p className="timeline-date-sub">
            {p.note ?? (p.selected === last ? t.timeline.latest : t.timeline.observedSpan)}
          </p>
        </div>
        {!p.compact && (
          <div className="timeline-speed" role="radiogroup" aria-label={t.timeline.speed}>
            {PLAYBACK_SPEEDS.map((s) => (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={p.speed === s}
                tabIndex={p.speed === s ? 0 : -1}
                className="timeline-speed-opt num"
                disabled={p.forecast !== null}
                onClick={() => p.onSpeed(s)}
                onKeyDown={(e) => {
                  const i = PLAYBACK_SPEEDS.indexOf(p.speed);
                  const n = e.key === 'ArrowRight' ? i + 1 : e.key === 'ArrowLeft' ? i - 1 : null;
                  if (n === null) return;
                  e.preventDefault();
                  const v = PLAYBACK_SPEEDS[(n + PLAYBACK_SPEEDS.length) % PLAYBACK_SPEEDS.length];
                  if (v !== undefined) p.onSpeed(v);
                }}
              >
                {s}×
              </button>
            ))}
          </div>
        )}
      </div>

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
                {(!p.compact || m % 2 === 0) && (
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
              <g className="timeline-forecast">
                <title>{p.forecast.label}</title>
                <rect
                  x={xOf(slots.length + GAP_SLOTS) + 1}
                  y={top - 1}
                  width={FORECAST_SLOTS * slotW - 2}
                  height={stripesBottom - top + 2}
                  rx={4}
                />
                {p.compact ? (
                  <text x={xOf(slots.length + GAP_SLOTS) + 5} y={top + (stripesBottom - top) / 2 + 4} className="timeline-forecast-label">
                    {t.situation.forecast}
                  </text>
                ) : (
                  <text x={xOf(slots.length + GAP_SLOTS) + 7} y={top + (stripesBottom - top) / 2 - 2} className="timeline-forecast-label">
                    <tspan>{t.situation.forecast}</tspan>
                    <tspan x={xOf(slots.length + GAP_SLOTS) + 7} dy={13} className="timeline-forecast-season">
                      {p.forecast.short}
                    </tspan>
                  </text>
                )}
              </g>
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
