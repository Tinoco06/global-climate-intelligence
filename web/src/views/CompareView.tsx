import type { ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import { formatDateFull, formatDateLong, formatDayMonth, inCommonPeriod, productOf } from '../domain/dates';
import { meanSeries, recordAt } from '../domain/stats';
import { fmtNum, fmtPct } from '../domain/format';
import { productText } from '../domain/products';
import { spiDomain } from '../charts/scale';
import { SeriesChart } from '../charts/SeriesChart';
import { ChartTable } from '../charts/ChartTable';
import { CoarseWarning, KV, Labeled, Note, ProductName, Section } from '../components/ui';
import { ClassReading } from '../components/ClassReading';
import { Share } from '../components/Share';
import { useI18n } from '../i18n';
import { nameOf, type ViewProps } from './common';

/**
 * CHIRPS and ERA5 side by side for the same region and date, on the same scale, over their common period. The two
 * sources are never averaged, differenced or merged.
 */
export function CompareView({ pkg, sel, onDate }: ViewProps) {
  const { t, glossary, locale } = useI18n();
  const { catalog } = pkg;
  const name = nameOf(pkg, sel.region);
  const common = catalog.common_period.dates;
  const commonSet = new Set(common);
  const lastCommon = catalog.common_period.last;
  const isCommon = inCommonPeriod(catalog, sel.date);
  const note = catalog.limitations.find((l) => l.id === 'products_not_independent')?.text ?? '';

  const series = (p: ProductId) =>
    meanSeries(pkg.stats[p], sel.region)
      .filter((s) => commonSet.has(s.date))
      .map((s) => ({ date: s.date, value: s.mean }));
  const all = { spc03: series('spc03'), spa03: series('spa03') } as const;
  const domain = spiDomain(...PRODUCT_IDS.map((p) => all[p].map((x) => x.value)));
  const [p1, p2] = [productOf(catalog, 'spc03'), productOf(catalog, 'spa03')];

  return (
    <div className="view">
      <header className="view-head">
        <h3 className="view-title">{t.compare.title}</h3>
        <p className="view-sub">{t.compare.subtitle(name, formatDateFull(catalog.common_period.first, locale), formatDateFull(lastCommon, locale))}</p>
      </header>

      <p className="lead-strong">{t.compare.separate}</p>
      <p className="fineprint">{t.compare.swipeHint}</p>

      <Section title={t.compare.valuesTitle(formatDateLong(sel.date, locale))} id="cmp-values">
        {isCommon ? (
          <div className="dept-cols dept-cols-rows">
            {PRODUCT_IDS.map((p) => {
              const { record, region: sr } = recordAt(pkg.stats[p], sel.region, sel.date);
              return (
                <article key={p} className="dept-col" aria-label={productText(catalog, p, locale)}>
                  <header className="dept-col-head">
                    <h4>
                      <ProductName catalog={catalog} id={p} tip />
                    </h4>
                  </header>
                  <p className="fineprint">
                    <Labeled text={glossary.regionMean.plain} tip="regionMean" />
                  </p>
                  <p className="dept-col-value">
                    <ClassReading value={record?.mean ?? null} legend={catalog.legend} />
                  </p>
                  <KV
                    rows={[
                      [t.stats.shareLe1, <Share value={record?.share_le_minus1 ?? null} />, 'shareDry'],
                      [t.stats.validArea, <span className="num">{fmtPct(record?.valid_area_fraction, 0) ?? t.common.noData}</span>, 'validArea'],
                      [t.stats.cellEquivalents, <span className="num">{sr ? sr.full_cell_equivalents.toFixed(1) : t.common.noData}</span>, 'cells'],
                    ]}
                  />
                  {sr?.coarse && <CoarseWarning />}
                </article>
              );
            })}
          </div>
        ) : (
          <div className="stack">
            <Note tone="warn">{t.compare.notCommon(formatDateLong(sel.date, locale))}</Note>
            <button type="button" className="btn" onClick={() => onDate(lastCommon)}>
              {t.compare.goLastCommon(formatDateLong(lastCommon, locale))}
            </button>
          </div>
        )}
        <p className="fineprint">{t.compare.noDifference}</p>
      </Section>

      <Section title={t.compare.differencesTitle} id="cmp-diff">
        <KV
          rows={[
            [t.compare.datesLabel, t.compare.datesValue(formatDateLong(p1.coverage.last, locale), formatDateLong(p2.coverage.last, locale))],
            [t.compare.resolutionLabel, t.compare.resolutionValue],
            [t.compare.methodLabel, t.compare.methodValue],
          ]}
        />
        {note && (
          <p className="fineprint" lang="es">
            {note}
          </p>
        )}
      </Section>

      <Section title={t.compare.chartsTitle} id="cmp-charts">
        <p className="fineprint">{t.compare.sameScale(fmtNum(domain[0], 0) ?? '', fmtNum(domain[1], 0) ?? '')}</p>
        {PRODUCT_IDS.map((p) => (
          <SeriesChart
            key={p}
            title={productText(catalog, p, locale)}
            description={t.compare.chartDesc(productText(catalog, p, locale), name)}
            series={[{ id: p, label: productText(catalog, p, locale), points: all[p], tone: 'ink' }]}
            legend={catalog.legend}
            year={catalog.year}
            domain={domain}
            selected={isCommon ? sel.date : null}
            lastDataDate={lastCommon}
            onSelect={onDate}
            height={150}
          />
        ))}
        <ChartTable
          spec={{
            caption: t.compare.tableCaption(name),
            columns: [{ label: t.common.date }, ...PRODUCT_IDS.map((p) => ({ label: productText(catalog, p, locale), num: true }))],
            rows: common.map((d) => [
              formatDayMonth(d, locale),
              ...PRODUCT_IDS.map((p) => fmtNum(all[p].find((x) => x.date === d)?.value ?? null) ?? t.common.noData),
            ]),
            selectedRow: common.indexOf(sel.date),
          }}
        />
      </Section>
    </div>
  );
}
