import type { KeyboardEvent } from 'react';
import { formatDateLong, monthShort, stepDate, yearSlots } from '../domain/dates';
import { es } from '../i18n/es';

interface Props {
  year: number;
  available: string[];
  selected: string;
  onSelect: (date: string) => void;
}

/** 36 dekad slots of the year; only dates the product actually has are enabled. Shows the partial coverage honestly. */
export function DekadRibbon({ year, available, selected, onSelect }: Props) {
  const slots = yearSlots(year);
  const has = new Set(available);
  const last = available[available.length - 1];
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = stepDate(available, selected, e.key === 'ArrowLeft' ? -1 : 1);
      onSelect(next);
      requestAnimationFrame(() => document.querySelector<HTMLButtonElement>(`[data-slot="${next}"]`)?.focus());
    }
  };
  return (
    <div className="ribbon" role="group" aria-label={es.ribbon.aria(year)} onKeyDown={onKey}>
      <div className="ribbon-title small">
        <strong>{es.common.partialYear(year)}</strong>
        <span className="muted"> {es.ribbon.legend}</span>
      </div>
      <div className="ribbon-months" aria-hidden="true">
        {Array.from({ length: 12 }, (_, m) => (
          <span key={m}>{monthShort(m)}</span>
        ))}
      </div>
      <div className="ribbon-slots">
        {slots.map((d) => {
          const on = has.has(d);
          const isSel = d === selected;
          return (
            <button
              key={d}
              type="button"
              data-slot={d}
              className={`slot${on ? ' on' : ''}${isSel ? ' sel' : ''}${d === last ? ' last' : ''}`}
              disabled={!on}
              tabIndex={isSel ? 0 : -1}
              aria-pressed={isSel}
              aria-label={on ? `${formatDateLong(d)}${d === last ? ` (${es.controls.latestShort})` : ''}` : es.ribbon.missing(formatDateLong(d))}
              title={on ? formatDateLong(d) : es.ribbon.missing(formatDateLong(d))}
              onClick={() => onSelect(d)}
            />
          );
        })}
      </div>
    </div>
  );
}
