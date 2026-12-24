import type { CSSProperties, ReactElement } from 'react';
import type { OutlookSourceId, OutlookVar, TercileProbs } from '../types';
import { TERCILES } from '../types';
import { RAMPS, mostLikely } from '../domain/outlook';
import { markUnseen } from '../hooks/unseen';
import { useT } from '../i18n';
import { ChartTable } from './ChartTable';

export interface TercileRow {
  source: OutlookSourceId;
  /** probabilities in percent; undefined = this source has no forecast for the region */
  probs: TercileProbs | undefined;
  /** the source does not forecast the selected season at all (not just this region) */
  unavailable?: boolean;
}

interface Props {
  rows: readonly TercileRow[];
  variable: OutlookVar;
  title: string;
  caption: string;
}

const CLIMATOLOGY = 100 / 3;

const pct = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? null : `${Math.round(v)} %`);

/** One forecast source: its three scenarios on the shared 0–100 % scale, with the 33 % reference on each track. */
function SourceBlock({ row, variable, index }: { row: TercileRow; variable: OutlookVar; index: number }) {
  const t = useT();
  const top = mostLikely(row.probs);
  const summary = row.probs
    ? TERCILES.map((k) => `${t.outlook.short[variable][k]}: ${pct(row.probs?.[k]) ?? t.common.noData}`).join('; ')
    : row.unavailable
      ? t.outlook.noSourceForecast
      : t.outlook.noForecast;
  return (
    <div className="terc-block" role="img" aria-label={`${t.outlook.sourceShort[row.source]}. ${summary}`}>
      <p className="terc-source">
        {t.outlook.sourceShort[row.source]}
        <span className="terc-kind">{t.outlook.sourceKind[row.source]}</span>
      </p>
      {row.probs ? (
        <div className="terc-bars">
          {TERCILES.map((k, j) => {
            const v = row.probs?.[k] ?? null;
            return (
              <div key={k} className={top.scenario === k ? 'terc-row is-top' : 'terc-row'} style={{ '--i': index * 3 + j } as CSSProperties}>
                <span className="terc-label">{t.outlook.short[variable][k]}</span>
                <span className="terc-track">
                  {v !== null && <span className="terc-fill" style={{ width: `${Math.min(100, Math.max(0, v))}%`, background: RAMPS[variable][k][2] }} />}
                  <span className="terc-ref" style={{ left: `${CLIMATOLOGY}%` }} />
                </span>
                <span className="terc-val num">{pct(v) ?? t.common.noData}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="muted small">{row.unavailable ? t.outlook.noSourceForecast : t.outlook.noForecast}</p>
      )}
    </div>
  );
}

/**
 * Probability of each tercile scenario, one block per forecast source, on one shared 0–100 % scale with the
 * 33 % climatological reference. Sources stay separate: nothing is averaged or combined. Bars grow in when the
 * chart appears and glide when the variable or the region changes; the figures beside them are always exact.
 */
export function TercileChart({ rows, variable, title, caption }: Props): ReactElement {
  const t = useT();
  return (
    <figure ref={markUnseen} className="chart terc">
      <figcaption className="chart-title">{title}</figcaption>
      {rows.map((r, i) => (
        <SourceBlock key={r.source} row={r} variable={variable} index={i} />
      ))}
      <p className="chart-note terc-note">
        <span className="terc-refkey" aria-hidden="true" />
        {t.outlook.climatology}. {t.outlook.baseline}
      </p>
      <ChartTable
        spec={{
          caption,
          columns: [{ label: t.outlook.sourcesTitle }, ...TERCILES.map((k) => ({ label: t.outlook.short[variable][k], num: true }))],
          rows: rows.map((r) => [t.outlook.sourceShort[r.source], ...TERCILES.map((k) => pct(r.probs?.[k]) ?? t.common.noData)]),
        }}
      />
    </figure>
  );
}
