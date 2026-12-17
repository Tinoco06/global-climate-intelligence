import type { LoadedPackage, ProductId } from '../types';
import { rankDepartments } from '../domain/stats';
import { fmtPct } from '../domain/format';
import { Labeled, Tag } from './ui';
import { es } from '../i18n/es';

interface Props {
  pkg: LoadedPackage;
  product: ProductId;
  date: string;
  selectedRegion: string;
  onSelectRegion: (id: string) => void;
  /** Show only the first N departments. */
  limit?: number;
  showNote?: boolean;
}

export function Ranking({ pkg, product, date, selectedRegion, onSelectRegion, limit, showNote = true }: Props) {
  const all = rankDepartments(pkg.catalog, pkg.stats[product], date);
  const rows = limit ? all.slice(0, limit) : all;
  return (
    <div>
      <p className="rank-caption">
        <Labeled text={es.explore.rankCaption} tip="shareDry" />
      </p>
      <ol className="ranking">
        {rows.map((r, i) => (
          <li key={r.region.id} className={r.region.id === selectedRegion ? 'sel' : ''}>
            <button type="button" onClick={() => onSelectRegion(r.region.id)} aria-label={es.explore.rankAria(r.region.name, fmtPct(r.share) ?? es.common.noData)}>
              <span className="rank-n num">{i + 1}</span>
              <span className="rank-name">
                {r.region.name}
                {r.region.demo && <Tag tone="demo">{es.controls.demoCase}</Tag>}
                {r.coarse && <Tag tone="warn">{es.common.coarseShort}</Tag>}
              </span>
              <span className="rank-bar" aria-hidden="true">
                <span style={{ width: `${(r.share ?? 0) * 100}%` }} />
              </span>
              <span className="rank-val num">{fmtPct(r.share) ?? es.common.noData}</span>
            </button>
          </li>
        ))}
      </ol>
      {showNote && <p className="muted small">{es.explore.rankNote}</p>}
    </div>
  );
}
