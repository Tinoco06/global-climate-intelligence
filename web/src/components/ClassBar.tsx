import type { Legend } from '../types';
import { fmtPct } from '../domain/format';
import { textOn } from '../domain/color';
import { classLabel } from '../domain/classes';
import { es } from '../i18n/es';

interface Props {
  /** Shares of the VALID area per legend class (sum = 1). */
  shares: number[] | null;
  validFraction: number;
  legend: Legend;
}

/** Stacked bar of the area share per legend class, with the no-data share (1 - valid fraction) made explicit. */
export function ClassBar({ shares, validFraction, legend }: Props) {
  if (!shares) return <p className="muted">{es.common.noDataRecord}</p>;
  const segs = legend.classes.map((c, i) => ({
    id: c.id,
    label: classLabel(c),
    color: c.color,
    frac: (shares[i] ?? 0) * validFraction,
  }));
  const missing = Math.max(0, 1 - validFraction);
  if (missing > 0.0005) segs.push({ id: 'nodata', label: es.common.noData, color: legend.no_data_color, frac: missing });
  const summary = segs.filter((s) => s.frac > 0.0005).map((s) => `${s.label}: ${fmtPct(s.frac)}`).join('; ');
  return (
    <div className="classbar">
      <div className="classbar-track" role="img" aria-label={`${es.explore.classDistribution}. ${summary}`}>
        {segs.map((s) =>
          s.frac > 0 ? (
            <span key={s.id} className="classbar-seg" style={{ flexGrow: s.frac, background: s.color, color: textOn(s.color) }} title={`${s.label}: ${fmtPct(s.frac)}`}>
              {s.frac >= 0.1 ? fmtPct(s.frac, 0) : ''}
            </span>
          ) : null,
        )}
      </div>
      <ul className="classbar-list">
        {segs.map((s) => (
          <li key={s.id} className={s.frac > 0.0005 ? '' : 'zero'}>
            <span className="swatch" style={{ background: s.color }} />
            <span className="classbar-label">{s.label}</span>
            <span className="num">{fmtPct(s.frac)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
