import type { LoadedPackage, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { formatDateLong, productDates } from '../domain/dates';
import { productBasis, productPlain, productTermTagged } from '../domain/products';
import { Ranking } from '../components/Ranking';
import { Labeled, NotMeasured, Warning } from '../components/ui';
import { notMeasured } from '../i18n/glossary';
import { RiskFactors } from '../components/RiskFactors';
import { es } from '../i18n/es';

interface Props {
  pkg: LoadedPackage;
  sel: Selection;
  onRegion: (id: string) => void;
  onProduct: (p: ProductId) => void;
}

/**
 * Drought signals by department from the data that exists. Productive-impact assessment is identified
 * as not yet available: nothing is estimated or simulated.
 */
export function RisksTab({ pkg, sel, onRegion, onProduct }: Props) {
  const { catalog } = pkg;
  const other = PRODUCT_IDS.find((p) => p !== sel.product) ?? sel.product;
  const otherHasDate = productDates(catalog, other).includes(sel.date);
  return (
    <div className="view">
      <header className="view-head">
        <h2 className="view-title">{es.risks.title}</h2>
        <p className="view-sub">
          {es.risks.intro(`${productBasis(sel.product)} (${productTermTagged(catalog, sel.product)})`, formatDateLong(sel.date))}
        </p>
      </header>
      <NotMeasured text={notMeasured} />

      <section className="section" aria-label={es.risks.title}>
        <Ranking pkg={pkg} product={sel.product} date={sel.date} selectedRegion={sel.region} onSelectRegion={onRegion} />
        <p className="fineprint">
          <Labeled text={es.risks.threshold} tip="spi3" />
        </p>
        {otherHasDate && (
          <button type="button" className="btn btn-quiet" onClick={() => onProduct(other)}>
            {es.risks.seeOther(productPlain(other))}
          </button>
        )}
      </section>

      <RiskFactors pkg={pkg} sel={sel} />

      <section className="section" aria-labelledby="imp-t">
        <h3 id="imp-t" className="section-title">
          {es.risks.impactsTitle} <span className="status-pill">{es.risks.statusPending}</span>
        </h3>
        <Warning tone="info">{es.risks.impactsBody}</Warning>
      </section>
    </div>
  );
}
