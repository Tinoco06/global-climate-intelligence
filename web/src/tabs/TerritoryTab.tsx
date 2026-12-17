import type { CatalogRegion, LoadedPackage, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { formatDateFull, formatDateLong, productOf } from '../domain/dates';
import { recordAt } from '../domain/stats';
import { fmtKm2 } from '../domain/format';
import { StatsCard } from '../components/StatsCard';
import { ProductName, Tag, Warning } from '../components/ui';
import { productText } from '../domain/products';
import { es } from '../i18n/es';

interface Props {
  pkg: LoadedPackage;
  sel: Selection;
  onRegion: (id: string) => void;
}

function ProductBlock({ pkg, region, product, date }: { pkg: LoadedPackage; region: CatalogRegion; product: ProductId; date: string }) {
  const p = productOf(pkg.catalog, product);
  const { record, region: sr, dateAvailable } = recordAt(pkg.stats[product], region.id, date);
  return (
    <div className="prodblock">
      <h4>
        <ProductName catalog={pkg.catalog} id={product} tip />
      </h4>
      {!dateAvailable ? (
        <Warning tone="info">{es.territory.dateMissing(productText(pkg.catalog, product), formatDateLong(date), formatDateLong(p.coverage.last))}</Warning>
      ) : (
        <StatsCard record={record} region={sr} legend={pkg.catalog.legend} compact />
      )}
    </div>
  );
}

export function TerritoryTab({ pkg, sel, onRegion }: Props) {
  const demos = pkg.catalog.regions.filter((r) => r.demo);
  return (
    <div className="tab-body">
      <header className="tab-head">
        <h2>{es.territory.title}</h2>
        <p className="muted">{es.territory.date(formatDateFull(sel.date))}</p>
      </header>
      <Warning tone="info">{es.territory.levelNote}</Warning>
      <p className="muted small">{es.stats.meanNote}</p>
      <div className="territory-grid">
        {demos.map((r) => (
          <article key={r.id} className="terrcard" aria-labelledby={`t-${r.id}`}>
            <div className="terrcard-head">
              <h3 id={`t-${r.id}`}>{r.name}</h3>
              <Tag tone="demo">{es.controls.demoCase}</Tag>
            </div>
            <p className="muted small">{es.territory.area(fmtKm2(r.area_km2))}</p>
            {PRODUCT_IDS.map((p) => (
              <ProductBlock key={p} pkg={pkg} region={r} product={p} date={sel.date} />
            ))}
            <button type="button" className="btn" onClick={() => onRegion(r.id)} disabled={sel.region === r.id}>
              {es.territory.showOnMap}
            </button>
          </article>
        ))}
      </div>
    </div>
  );
}
