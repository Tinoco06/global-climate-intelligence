import type { OutlookSourceId, OutlookVar, TercileProbs } from '../types';
import { TERCILES } from '../types';
import { RAMPS, mostLikely } from '../domain/outlook';
import { useT } from '../i18n';
import { ChartTable } from './ChartTable';

export interface TercileRow {
  source: OutlookSourceId;
  /** probabilities in percent; undefined = this source has no forecast for the region */
  probs: TercileProbs | undefined;
}

interface Props {
  rows: readonly TercileRow[];
  variable: OutlookVar;
  title: string;
  caption: string;
}

const CLIMATOLOGY = 100 / 3;

const pct = (v: number | null | undefined) => (v === null || v === undefined || Number.isNaN(v) ? null : `${Math.round(v)} %`);

/**
 * Probability of each tercile scenario, one block per forecast source, on one shared 0–100 % scale with the
 * 33 % climatological reference. Sources stay separate: nothing is averaged or combined.
 */
export function TercileChart({ rows, variable, title, caption }: Props) {
  const t = useT();
  return (
    <figure className="chart terc">
      <figcaption className="chart-title">{title}</figcaption>
      {rows.map((r) => {
        const top = mostLikely(r.probs);
        const summary = r.probs
          ? TERCILES.map((k) => `${t.outlook.short[variable][k]}: ${pct(r.probs?.[k]) ?? t.common.noData}`).join('; ')
          : t.outlook.noForecast;
        return (
          <div key={r.source} className="terc-block" role="img" aria-label={`${t.outlook.sourceShort[r.source]}. ${summary}`}>
            <p className="terc-source">
              {t.outlook.sourceShort[r.source]}
              <span className="terc-kind">{t.outlook.sourceKind[r.source]}</span>
            </p>
            {r.probs ? (
              <div className="terc-bars">
                {TERCILES.map((k) => {
                  const v = r.probs?.[k] ?? null;
                  return (
                    <div key={k} className={top.scenario === k ? 'terc-row is-top' : 'terc-row'}>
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
              <p className="muted small">{t.outlook.noForecast}</p>
            )}
          </div>
        );
      })}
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
