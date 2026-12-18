import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { formatDateFull, formatDateLong, formatDayMonth, lastDate, productDates } from '../domain/dates';
import { meanSeries, rankDepartments, recordAt } from '../domain/stats';
import { peakDeficit } from '../domain/timeline';
import { fmtNum, fmtPct } from '../domain/format';
import { productPlain, productTechnical, productText } from '../domain/products';
import { spiDomain } from '../charts/scale';
import { SeriesChart } from '../charts/SeriesChart';
import { DistributionBar } from '../charts/DistributionBar';
import { RankBars } from '../charts/RankBars';
import { CoarseWarning, KV, Labeled, MeanNote, Note, NotMeasured, Section, Tag } from '../components/ui';
import { useI18n } from '../i18n';
import type { ViewProps } from './common';

/** The selected region at the selected date: its key figures, how its territory splits, its year, and where to look next. */
export function ExploreView({ pkg, sel, onDate, onRegion, onView }: ViewProps) {
  const { t, glossary, classNames, locale } = useI18n();
  const { catalog } = pkg;
  const legend = catalog.legend;
  const region = catalog.regions.find((r) => r.id === sel.region);
  const name = region?.name ?? sel.region;
  const stats = pkg.stats[sel.product];
  const { record, region: sr } = recordAt(stats, sel.region, sel.date);
  const dates = productDates(catalog, sel.product);
  const last = lastDate(dates);
  const points = meanSeries(stats, sel.region).map((s) => ({ date: s.date, value: s.mean }));
  const meanCls = classOf(record?.mean ?? null, legend);
  const peak = peakDeficit(stats, sel.region);
  const top = rankDepartments(catalog, stats, sel.date).slice(0, 5);
  const label = productText(catalog, sel.product, locale);
  const dry = legend.classes.find((c) => c.id === 'dry_2')?.color ?? legend.no_data_color;

  return (
    <div className="view">
      <header className="view-head">
        <h3 className="view-title">{name}</h3>
        <p className="view-sub">
          {productPlain(sel.product, locale)}, {formatDateFull(sel.date, locale)}
          {sel.date === last ? `, ${t.controls.latestInline}` : ''}
        </p>
        <p className="view-tech">{t.explore.technical(productTechnical(catalog, sel.product))}</p>
        {(region?.demo || sr?.coarse) && (
          <p className="view-tags">
            {region?.demo && <Tag tone="demo">{t.controls.demoCase}</Tag>}
            {sr?.coarse && <Tag tone="warn">{t.common.coarseShort}</Tag>}
          </p>
        )}
      </header>

      {!record || !sr ? (
        <>
          <NotMeasured />
          <Note>{t.common.noDataRecord}</Note>
        </>
      ) : (
        <>
          {/* the region's reading first, then what the indicator does not measure, as its caption */}
          <section className="hero" aria-labelledby="ex-hero">
            <p id="ex-hero" className="hero-label">
              <Labeled text={glossary.regionMean.plain} tip="regionMean" />
            </p>
            <p className="hero-row">
              <span className="hero-chip" style={{ background: meanCls?.color ?? legend.no_data_color }} aria-hidden="true" />
              <span className="hero-value">{fmtNum(record.mean) ?? t.common.noData}</span>
              <span className="hero-class">{meanCls ? classLabel(meanCls, classNames, locale) : t.common.noData}</span>
            </p>
            <MeanNote />
          </section>
          <NotMeasured />

          <Section title={t.dashboard.moreFigures} id="ex-figures">
            <KV
              numeric
              rows={[
                [t.stats.shareLe1, <span className="num">{fmtPct(record.share_le_minus1, 0) ?? t.common.noData}</span>, 'shareDry'],
                [t.stats.shareLe2, <span className="num">{fmtPct(record.share_le_minus2, 0) ?? t.common.noData}</span>, 'shareExtreme'],
                [t.stats.validArea, <span className="num">{fmtPct(record.valid_area_fraction, 0)}</span>, 'validArea'],
                [
                  t.dashboard.range,
                  <span className="num">
                    {record.min === null || record.max === null
                      ? t.common.noData
                      : t.dashboard.rangeValue(fmtNum(record.min) ?? '', fmtNum(record.max) ?? '')}
                  </span>,
                ],
                [t.stats.cellEquivalents, <span className="num">{sr.full_cell_equivalents.toFixed(1)}</span>, 'cells'],
              ]}
            />
            {peak && <p className="fineprint">{t.timeline.peak(fmtPct(peak.share, 0) ?? '', formatDateLong(peak.date, locale))}</p>}
            <details className="disclosure">
              <summary>{t.dashboard.severityTitle}</summary>
              <p className="fineprint">{t.dashboard.severityBody}</p>
            </details>
            {sr.coarse && <CoarseWarning />}
            {record.mean === null && <Note>{t.stats.noValidCells}</Note>}
          </Section>

          <Section title={t.dashboard.distribution} id="ex-dist">
            <DistributionBar
              shares={record.class_shares}
              validFraction={record.valid_area_fraction}
              legend={legend}
              caption={t.explore.distCaption(name, formatDateLong(sel.date, locale))}
            />
            <p className="fineprint">{t.explore.classNote}</p>
          </Section>
        </>
      )}

      <Section title={t.dashboard.evolution} id="ex-evo">
        <SeriesChart
          title={t.common.partialYear(catalog.year)}
          description={t.explore.seriesDesc(name, label)}
          series={[{ id: sel.region, label: name, points, tone: 'ink' }]}
          legend={legend}
          year={catalog.year}
          domain={spiDomain(points.map((p) => p.value))}
          selected={sel.date}
          lastDataDate={last}
          onSelect={onDate}
          table={{
            caption: t.explore.tableCaption(name, label),
            columns: [{ label: t.common.date }, { label: t.stats.meanShort, num: true }, { label: t.stats.validArea, num: true }],
            rows: points.map((p, i) => [
              formatDayMonth(p.date, locale),
              fmtNum(p.value) ?? t.common.noData,
              fmtPct(sr?.records[i]?.valid_area_fraction ?? null, 0) ?? t.common.noData,
            ]),
            selectedRow: points.findIndex((p) => p.date === sel.date),
          }}
        />
      </Section>

      <Section title={t.dashboard.attention} id="ex-rank">
        <p className="fineprint">
          <Labeled text={t.explore.rankCaption} tip="shareDry" />
        </p>
        <RankBars rows={top} selected={sel.region} onSelect={onRegion} color={dry} />
        <button type="button" className="btn btn-quiet" onClick={() => onView('risks')}>
          {t.dashboard.seeAll}
        </button>
      </Section>
    </div>
  );
}
