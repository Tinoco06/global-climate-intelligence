import { useState, type ReactElement } from 'react';
import type { Legend } from '../types';
import { classLabel } from '../domain/classes';
import { fmtPct } from '../domain/format';
import { markUnseen } from '../hooks/unseen';
import { useI18n } from '../i18n';

interface Props {
  /** shares of the VALID area per legend class (engine class_shares); null = no record */
  shares: readonly number[] | null;
  validFraction: number;
  legend: Legend;
  caption: string;
}

interface Segment {
  id: string;
  label: string;
  color: string;
  frac: number;
}

const VISIBLE = 0.0005;

/**
 * How the region's whole territory splits across the seven classes: one segmented bar with its legend list.
 * Shares are of the TOTAL area (class share × valid fraction), so the part without data shows as its own segment
 * instead of being spread over the classes. The bar unrolls from the left when it appears; when the date changes,
 * each class glides to its new share (styles/charts.css).
 */
export function DistributionBar({ shares, validFraction, legend, caption }: Props): ReactElement {
  const { t, classNames, locale } = useI18n();
  const [active, setActive] = useState<string | null>(null);
  if (!shares) return <p className="muted">{t.common.noDataRecord}</p>;
  const valid = Math.min(1, Math.max(0, validFraction));
  const segs: Segment[] = legend.classes.map((c, i) => ({
    id: c.id,
    label: classLabel(c, classNames, locale),
    color: c.color,
    frac: (shares[i] ?? 0) * valid,
  }));
  if (1 - valid > VISIBLE) segs.push({ id: 'nodata', label: t.common.noData, color: legend.no_data_color, frac: 1 - valid });
  const shown = segs.filter((s) => s.frac > VISIBLE);
  const summary = shown.map((s) => `${s.label}: ${fmtPct(s.frac)}`).join('; ');
  return (
    <div className="dist">
      <div ref={markUnseen} className="dist-bar" role="img" aria-label={`${caption}. ${summary}`}>
        {shown.map((s) => (
          <span
            key={s.id}
            className={active && active !== s.id ? 'dist-seg is-dim' : 'dist-seg'}
            style={{ flexGrow: s.frac, background: s.color }}
            onPointerEnter={() => setActive(s.id)}
            onPointerLeave={() => setActive(null)}
          />
        ))}
      </div>
      <ul className="dist-list">
        {segs.map((s) => (
          <li
            key={s.id}
            className={[s.frac > VISIBLE ? '' : 'is-zero', active === s.id ? 'is-active' : ''].join(' ').trim() || undefined}
            onPointerEnter={() => setActive(s.id)}
            onPointerLeave={() => setActive(null)}
          >
            <span className="swatch" style={{ background: s.color }} />
            <span className="dist-label">{s.label}</span>
            <span className="num dist-val">{fmtPct(s.frac)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
