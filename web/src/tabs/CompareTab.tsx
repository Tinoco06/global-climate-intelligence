import type { LoadedPackage, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { formatDateFull, formatDateLong, inCommonPeriod } from '../domain/dates';
import { meanSeries, recordAt } from '../domain/stats';
import { fmtNum, fmtPct } from '../domain/format';
import { TimeSeriesChart, yDomainFor } from '../components/TimeSeriesChart';
import { Labeled, ProductName, ValueWithClass, Warning, Section } from '../components/ui';
import { productText } from '../domain/products';
import { glossary } from '../i18n/glossary';
import { es } from '../i18n/es';

interface Props {
  pkg: LoadedPackage;
  sel: Selection;
  onDate: (d: string) => void;
}

export function CompareTab({ pkg, sel, onDate }: Props) {
  const { catalog } = pkg;
  const region = catalog.regions.find((r) => r.id === sel.region);
  const common = catalog.common_period.dates;
  const commonSet = new Set(common);
  const lastCommon = catalog.common_period.last;
  const isCommon = inCommonPeriod(catalog, sel.date);

  const series = (p: ProductId) =>
    meanSeries(pkg.stats[p], sel.region).filter((s) => commonSet.has(s.date)).map((s) => ({ date: s.date, value: s.mean }));
  const all = Object.fromEntries(PRODUCT_IDS.map((p) => [p, series(p)])) as Record<ProductId, { date: string; value: number | null }[]>;
  const yDomain = yDomainFor(...PRODUCT_IDS.map((p) => all[p].map((x) => x.value)));
  const note = catalog.limitations.find((l) => l.id === 'products_not_independent')?.text ?? '';

  return (
    <div className="tab-body">
      <header className="tab-head">
        <h2>{es.compare.title}</h2>
        <p className="muted">{es.compare.subtitle(region?.name ?? sel.region, formatDateFull(catalog.common_period.first), formatDateFull(lastCommon))}</p>
      </header>

      <Warning tone="info">
        <strong>{es.compare.separate}</strong>
      </Warning>

      <Warning tone="info">{note}</Warning>

      <Section title={es.compare.valuesTitle(formatDateLong(sel.date))} id="c-values">
        {isCommon ? (
          <div className="compare-cols">
            {PRODUCT_IDS.map((p) => {
              const { record, region: sr } = recordAt(pkg.stats[p], sel.region, sel.date);
              return (
                <div key={p} className="compare-col">
                  <h4>
                    <ProductName catalog={catalog} id={p} tip />
                  </h4>
                  <div className="stat-hero-label">
                    <Labeled text={glossary.regionMean.plain} tip="regionMean" />
                  </div>
                  <div className="stat-hero-value">
                    <ValueWithClass value={record?.mean ?? null} legend={catalog.legend} />
                  </div>
                  <dl className="stat-grid">
                    <div>
                      <dt>
                        <Labeled text={es.stats.shareLe1} tip="shareDry" />
                      </dt>
                      <dd className="num">{fmtPct(record?.share_le_minus1) ?? es.common.noData}</dd>
                    </div>
                    <div>
                      <dt>
                        <Labeled text={es.stats.validArea} tip="validArea" />
                      </dt>
                      <dd className="num">{fmtPct(record?.valid_area_fraction) ?? es.common.noData}</dd>
                    </div>
                    <div>
                      <dt>
                        <Labeled text={es.stats.cellEquivalents} tip="cells" />
                      </dt>
                      <dd className="num">{sr ? sr.full_cell_equivalents.toFixed(1) : es.common.noData}</dd>
                    </div>
                  </dl>
                  {sr?.coarse && <Warning>{es.common.coarseWarning}</Warning>}
                </div>
              );
            })}
          </div>
        ) : (
          <div>
            <Warning>{es.compare.notCommon(formatDateLong(sel.date))}</Warning>
            <button type="button" className="btn" onClick={() => onDate(lastCommon)}>
              {es.compare.goLastCommon(formatDateLong(lastCommon))}
            </button>
          </div>
        )}
        <p className="muted small">{es.compare.noDifference}</p>
      </Section>

      <Section title={es.compare.chartsTitle} id="c-charts">
        <p className="muted small">{es.compare.sameScale(fmtNum(yDomain[0], 0) ?? '', fmtNum(yDomain[1], 0) ?? '')}</p>
        {PRODUCT_IDS.map((p) => (
          <TimeSeriesChart
            key={p}
            title={`${productText(catalog, p)}, ${es.common.partialYear(catalog.year)}`}
            description={es.compare.chartDesc(productText(catalog, p), region?.name ?? sel.region)}
            points={all[p]}
            legend={catalog.legend}
            year={catalog.year}
            yDomain={yDomain}
            selectedDate={isCommon ? sel.date : null}
            lastDataDate={lastCommon}
            onSelectDate={undefined}
          />
        ))}
        <details className="details">
          <summary>{es.explore.tableToggle}</summary>
          <div className="tablewrap">
            <table className="data">
              <caption className="sr-only">{es.compare.tableCaption(region?.name ?? sel.region)}</caption>
              <thead>
                <tr>
                  <th scope="col">{es.common.date}</th>
                  {PRODUCT_IDS.map((p) => (
                    <th scope="col" key={p}>
                      {productText(catalog, p)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {common.map((d) => (
                  <tr key={d} className={d === sel.date ? 'sel' : ''}>
                    <th scope="row">{d}</th>
                    {PRODUCT_IDS.map((p) => (
                      <td key={p} className="num">
                        {fmtNum(all[p].find((x) => x.date === d)?.value ?? null) ?? es.common.noData}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </Section>
    </div>
  );
}
