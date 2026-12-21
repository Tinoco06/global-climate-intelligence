import { useId } from 'react';
import type { YearOption } from '../domain/years';
import { yearLabel } from '../domain/years';
import { useI18n } from '../i18n';

export interface YearSelectProps {
  options: readonly YearOption[];
  /** the year shown */
  value: number;
  /** the year being loaded, when the reader has chosen one that is not held yet */
  loading: number | null;
  onChange: (year: number) => void;
}

/**
 * The year of everything the map and the figures show. A native select: keyboard, labels and the list come from the
 * platform. Years that are not complete say so in the list. While another year loads, the choice stays on the
 * year asked for and the current year stays on screen (the select is never disabled, so keyboard focus is kept).
 */
export function YearSelect({ options, value, loading, onChange }: YearSelectProps) {
  const { t, locale } = useI18n();
  const id = useId();
  return (
    <div className="timeline-year-field">
      <label htmlFor={id} className="sr-only">
        {t.years.aria}
      </label>
      <select
        id={id}
        className={`timeline-year${loading !== null ? ' is-loading' : ''}`}
        value={loading ?? value}
        aria-busy={loading !== null}
        title={t.years.aria}
        onChange={(e) => {
          const y = Number(e.target.value);
          if (Number.isInteger(y)) onChange(y);
        }}
      >
        {options.map((o) => (
          <option key={o.year} value={o.year}>
            {yearLabel(o, t.years, locale)}
          </option>
        ))}
      </select>
      <p className="sr-only" role="status">
        {loading !== null ? t.years.loading(loading) : ''}
      </p>
    </div>
  );
}
