import type { CSSProperties, ReactElement } from 'react';
import type { RankRow } from '../domain/stats';
import { fmtPct } from '../domain/format';
import { Tag } from '../components/ui';
import { markUnseen } from '../hooks/unseen';
import { useT } from '../i18n';

interface Props {
  rows: readonly RankRow[];
  selected: string;
  onSelect: (regionId: string) => void;
  /** colour of the bars: the deficit hue of the catalog legend */
  color: string;
}

/**
 * Departments ranked by the share of their valid area with the indicator at −1 or less. Each row is a button that
 * selects the department; bars share one 0–100 % scale. Bars grow in one after another when the list appears, and
 * glide to their new length when the date changes (styles/charts.css); the figure beside each bar is always exact.
 */
export function RankBars({ rows, selected, onSelect, color }: Props): ReactElement {
  const t = useT();
  return (
    <ol ref={markUnseen} className="rank" style={{ '--bar': color } as CSSProperties}>
      {rows.map((r, i) => {
        const pct = fmtPct(r.share) ?? t.common.noData;
        const width = r.share !== null && r.share > 0 ? r.share * 100 : 0;
        return (
          <li key={r.region.id} style={{ '--i': i } as CSSProperties}>
            <button
              type="button"
              className={r.region.id === selected ? 'rank-row is-sel' : 'rank-row'}
              aria-pressed={r.region.id === selected}
              aria-label={t.explore.rankAria(r.region.name, pct)}
              onClick={() => onSelect(r.region.id)}
            >
              <span className="rank-n num">{i + 1}</span>
              <span className="rank-name">
                {r.region.name}
                {r.region.demo && <Tag tone="demo">{t.controls.demoCase}</Tag>}
                {r.coarse && <Tag tone="warn">{t.common.coarseShort}</Tag>}
              </span>
              <span className="rank-track" aria-hidden="true">
                <span className={width > 0 ? 'rank-fill' : 'rank-fill is-zero'} style={{ width: `${width}%` }} />
              </span>
              <span className={r.share === null ? 'rank-val num faint' : 'rank-val num'}>{pct}</span>
            </button>
          </li>
        );
      })}
    </ol>
  );
}
