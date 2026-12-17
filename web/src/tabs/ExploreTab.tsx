import type { LoadedPackage } from '../types';
import type { Selection } from '../state';
import { formatDateFull, productDates } from '../domain/dates';
import { meanSeries, recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { fmtNum, fmtPct } from '../domain/format';
import { ClassBar } from '../components/ClassBar';
import { TimeSeriesChart, yDomainFor } from '../components/TimeSeriesChart';
import { Ranking } from '../components/Ranking';
import { CoarseWarning, Labeled, NotMeasured, Tag, Warning } from '../components/ui';
import { classLabel } from '../domain/classes';
import { productPlain, productText, productTechnical } from '../domain/products';
import { glossary, notMeasured } from '../i18n/glossary';
import { es } from '../i18n/es';

interface Props {
  pkg: LoadedPackage;
  sel: Selection;
  onDate: (d: string) => void;
  onRegion: (id: string) => void;
  onSeeRisks: () => void;
}

/** Third and fourth levels: the selected region's indicators, then its evolution and where to look next. */
export function ExploreTab({ pkg, sel, onDate, onRegion, onSeeRisks }: Props) {
  const { catalog } = pkg;
  const legend = catalog.legend;
  const region = catalog.regions.find((r) => r.id === sel.region);
  const name = region?.name ?? sel.region;
  const stats = pkg.stats[sel.product];
  const { record, region: sr } = recordAt(stats, sel.region, sel.date);
  const series = meanSeries(stats, sel.region);
  const dates = productDates(catalog, sel.product);
  const last = dates[dates.length - 1] ?? sel.date;
  const points = series.map((s) => ({ date: s.date, value: s.mean }));
  const meanCls = classOf(record?.mean ?? null, legend);
  const mean = fmtNum(record?.mean ?? null);

  return (
    <div className="view">
      <header className="view-head">
        <h2 className="view-title">{name}</h2>
        <p className="view-sub">
          {productPlain(sel.product)}, {formatDateFull(sel.date)}
          {sel.date === last ? `, ${es.controls.latestInline}` : ''}
        </p>
        <p className="view-tech">{es.explore.technical(productTechnical(catalog, sel.product))}</p>
        {(region?.demo || sr?.coarse) && (
          <p className="view-tags">
            {region?.demo && <Tag tone="demo">{es.controls.demoCase}</Tag>}
            {sr?.coarse && <Tag tone="warn">{es.common.coarseShort}</Tag>}
          </p>
        )}
      </header>

      <NotMeasured text={notMeasured} />

      {!record || !sr ? (
        <Warning tone="info">{es.common.noDataRecord}</Warning>
      ) : (
        <>
          <section className="hero" aria-labelledby="hero-t">
            <h3 id="hero-t" className="label">
              <Labeled text={glossary.regionMean.plain} tip="regionMean" />
            </h3>
            <div className="hero-row">
              <span className="hero-chip" style={{ background: meanCls?.color ?? legend.no_data_color }} aria-hidden="true" />
              <span className="hero-value num">{mean ?? es.common.noData}</span>
            </div>
            <p className="hero-class">
              {meanCls ? classLabel(meanCls) : es.common.noData}
            </p>
            <p className="fineprint">{es.stats.meanNote}</p>
          </section>

          <section aria-labelledby="kf-t" className="section">
            <h3 id="kf-t" className="sr-only">
              {es.dashboard.keyFigures}
            </h3>
            <dl className="figures">
              <div className="figure">
                <dt>
                  <Labeled text={glossary.shareDry.plain} tip="shareDry" />
                  <span className="figure-hint">{es.dashboard.shareLe1Hint}</span>
                </dt>
                <dd className="num">{fmtPct(record.share_le_minus1, 0) ?? es.common.noData}</dd>
              </div>
              <div className="figure">
                <dt>
                  <Labeled text={glossary.shareExtreme.plain} tip="shareExtreme" />
                  <span className="figure-hint">{es.dashboard.shareLe2Hint}</span>
                </dt>
                <dd className="num">{fmtPct(record.share_le_minus2, 0) ?? es.common.noData}</dd>
              </div>
              <div className="figure">
                <dt>
                  <Labeled text={glossary.validArea.plain} tip="validArea" />
                </dt>
                <dd className="num">{fmtPct(record.valid_area_fraction, 0)}</dd>
              </div>
            </dl>
            <dl className="minor">
              <div>
                <dt>{es.dashboard.range}</dt>
                <dd className="num">
                  {record.min === null || record.max === null
                    ? es.common.noData
                    : es.dashboard.rangeValue(fmtNum(record.min) ?? '', fmtNum(record.max) ?? '')}
                </dd>
              </div>
              <div>
                <dt>
                  <Labeled text={glossary.cells.plain} tip="cells" />
                </dt>
                <dd className="num">{sr.full_cell_equivalents.toFixed(1)}</dd>
              </div>
            </dl>
            {sr.coarse && <CoarseWarning />}
            {record.mean === null && <Warning tone="info">{es.stats.noValidCells}</Warning>}
          </section>

          <section aria-labelledby="dist-t" className="section">
            <h3 id="dist-t" className="section-title">
              {es.dashboard.distribution}
            </h3>
            <ClassBar shares={record.class_shares} validFraction={record.valid_area_fraction} legend={legend} />
          </section>
        </>
      )}

      <section aria-labelledby="evo-t" className="section">
        <h3 id="evo-t" className="section-title">
          {es.dashboard.evolution}
        </h3>
        <TimeSeriesChart
          title={es.common.partialYear(catalog.year)}
          description={es.explore.seriesDesc(name, productText(catalog, sel.product))}
          points={points}
          legend={legend}
          year={catalog.year}
          yDomain={yDomainFor(points.map((p) => p.value))}
          selectedDate={sel.date}
          lastDataDate={last}
          onSelectDate={onDate}
        />
        <details className="details">
          <summary>{es.explore.tableToggle}</summary>
          <div className="tablewrap">
            <table className="data">
              <caption className="sr-only">{es.explore.tableCaption(name, productText(catalog, sel.product))}</caption>
              <thead>
                <tr>
                  <th scope="col">{es.common.date}</th>
                  <th scope="col">{es.stats.meanShort}</th>
                  <th scope="col">{es.stats.validArea}</th>
                </tr>
              </thead>
              <tbody>
                {series.map((s, i) => (
                  <tr key={s.date} className={s.date === sel.date ? 'sel' : ''}>
                    <th scope="row">{s.date}</th>
                    <td className="num">{fmtNum(s.mean) ?? es.common.noData}</td>
                    <td className="num">{fmtNum(sr?.records[i]?.valid_area_fraction ?? null, 3) ?? es.common.noData}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </section>

      <section aria-labelledby="att-t" className="section">
        <h3 id="att-t" className="section-title">
          {es.dashboard.attention}
        </h3>
        <Ranking
          pkg={pkg}
          product={sel.product}
          date={sel.date}
          selectedRegion={sel.region}
          onSelectRegion={onRegion}
          limit={5}
          showNote={false}
        />
        <button type="button" className="btn btn-quiet" onClick={onSeeRisks}>
          {es.dashboard.seeAll}
        </button>
      </section>
    </div>
  );
}
