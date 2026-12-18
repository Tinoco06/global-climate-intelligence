import type { ReactElement } from 'react';
import type { LoadedPackage, StatsRecord, StatsRegion } from '../types';
import type { Selection } from '../state';
import { formatDateFull, formatDateLong, formatDayMonth, lastDate, productDates } from '../domain/dates';
import { meanSeries, rankDepartments, recordAt } from '../domain/stats';
import { peakDeficit } from '../domain/timeline';
import { fmtKm2, fmtNum, fmtPct } from '../domain/format';
import { productPlain, productTechnical, productText } from '../domain/products';
import { spiDomain } from '../charts/scale';
import { SeriesChart } from '../charts/SeriesChart';
import { DistributionBar } from '../charts/DistributionBar';
import { RankBars } from '../charts/RankBars';
import { ClassReading } from '../components/ClassReading';
import { Share } from '../components/Share';
import { CoarseWarning, KV, Labeled, MeanNote, Note, NotMeasured, Section, Tag } from '../components/ui';
import type { GlossaryId } from '../i18n/glossary';
import { useI18n } from '../i18n';
import type { ViewProps } from './common';

/**
 * Who the reading is about: the level (country or department) and, for a department, its country and area; then the
 * name, the source and date, and its tags. Keyed on the region, so a newly selected department enters as new context.
 */
function RegionHead({ pkg, sel, coarse }: { pkg: LoadedPackage; sel: Selection; coarse: boolean }) {
  const { t, locale } = useI18n();
  const { catalog } = pkg;
  const region = catalog.regions.find((r) => r.id === sel.region);
  const country = catalog.regions.find((r) => r.level === 'country');
  const isDept = region?.level === 'department';
  return (
    <header key={sel.region} className={isDept ? 'view-head region-head is-dept' : 'view-head region-head'}>
      <p className="eyebrow">
        <span className="eyebrow-dot" aria-hidden="true" />
        <span>{isDept ? t.assistant.levelDepartment : t.assistant.levelCountry}</span>
        {isDept && country && <span className="eyebrow-sep">{country.name}</span>}
      </p>
      <h3 className="view-title">{region?.name ?? sel.region}</h3>
      <p className="view-sub">
        {productPlain(sel.product, locale)}, {formatDateFull(sel.date, locale)}
        {sel.date === lastDate(productDates(catalog, sel.product)) ? `, ${t.controls.latestInline}` : ''}
      </p>
      <p className="view-tech">
        {isDept && region && <span>{t.territory.area(fmtKm2(region.area_km2))}</span>}
        <span>{t.explore.technical(productTechnical(catalog, sel.product))}</span>
      </p>
      {(region?.demo || coarse) && (
        <p className="view-tags">
          {region?.demo && <Tag tone="demo">{t.controls.demoCase}</Tag>}
          {coarse && <Tag tone="warn">{t.common.coarseShort}</Tag>}
        </p>
      )}
    </header>
  );
}

/** The headline: the region's average with its class, then what that average is and what it hides. */
function Hero({ record, pkg }: { record: StatsRecord; pkg: LoadedPackage }) {
  const { glossary } = useI18n();
  return (
    <section className="hero" aria-labelledby="ex-hero">
      <p id="ex-hero" className="hero-label">
        <Labeled text={glossary.regionMean.plain} tip="regionMean" />
      </p>
      <p className="hero-row">
        <ClassReading value={record.mean} legend={pkg.catalog.legend} size="hero" />
      </p>
      <MeanNote />
    </section>
  );
}

/** The two shares of the territory in deficit: the first details, as figures with a small unit. */
function KeyShares({ record }: { record: StatsRecord }) {
  const { t } = useI18n();
  const rows: readonly (readonly [string, number | null, GlossaryId])[] = [
    [t.stats.shareLe1, record.share_le_minus1, 'shareDry'],
    [t.stats.shareLe2, record.share_le_minus2, 'shareExtreme'],
  ];
  return (
    <dl className="metrics">
      {rows.map(([label, value, tip]) => (
        <div key={tip} className="metric">
          <dt className="metric-label">
            <Labeled text={label} tip={tip} />
          </dt>
          <dd className="metric-value">
            <Share value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The rest of the date's figures, the deficit peak of the year, how unusual the classes are, and the caveats. */
function MoreFigures({ pkg, sel, record, sr }: { pkg: LoadedPackage; sel: Selection; record: StatsRecord; sr: StatsRegion }) {
  const { t, locale } = useI18n();
  const peak = peakDeficit(pkg.stats[sel.product], sel.region);
  return (
    <Section title={t.dashboard.moreFigures} id="ex-figures">
      <KV
        numeric
        rows={[
          [t.stats.validArea, <span className="num">{fmtPct(record.valid_area_fraction, 0)}</span>, 'validArea'],
          [
            t.dashboard.range,
            <span className="num">
              {record.min === null || record.max === null ? t.common.noData : t.dashboard.rangeValue(fmtNum(record.min) ?? '', fmtNum(record.max) ?? '')}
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
  );
}

/** The region's year: its average date by date over the class bands; a click on the chart picks the date. */
function Evolution({ pkg, sel, sr, onDate }: { pkg: LoadedPackage; sel: Selection; sr: StatsRegion | null; onDate: (d: string) => void }) {
  const { t, locale } = useI18n();
  const { catalog } = pkg;
  const name = catalog.regions.find((r) => r.id === sel.region)?.name ?? sel.region;
  const points = meanSeries(pkg.stats[sel.product], sel.region).map((s) => ({ date: s.date, value: s.mean }));
  const label = productText(catalog, sel.product, locale);
  return (
    <Section title={t.dashboard.evolution} id="ex-evo">
      <SeriesChart
        title={t.common.partialYear(catalog.year)}
        description={t.explore.seriesDesc(name, label)}
        series={[{ id: sel.region, label: name, points, tone: 'ink' }]}
        legend={catalog.legend}
        year={catalog.year}
        domain={spiDomain(points.map((p) => p.value))}
        selected={sel.date}
        lastDataDate={lastDate(productDates(catalog, sel.product))}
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
  );
}

/** The selected region at the selected date: its key figures, how its territory splits, its year, and where to look next. */
export function ExploreView({ pkg, sel, onDate, onRegion, onView }: ViewProps): ReactElement {
  const { t, locale } = useI18n();
  const { catalog } = pkg;
  const legend = catalog.legend;
  const { record, region: sr } = recordAt(pkg.stats[sel.product], sel.region, sel.date);
  const name = catalog.regions.find((r) => r.id === sel.region)?.name ?? sel.region;
  const top = rankDepartments(catalog, pkg.stats[sel.product], sel.date).slice(0, 5);
  const dry = legend.classes.find((c) => c.id === 'dry_2')?.color ?? legend.no_data_color;

  return (
    <div className="view">
      <RegionHead pkg={pkg} sel={sel} coarse={sr?.coarse ?? false} />
      {!record || !sr ? (
        <>
          <NotMeasured />
          <Note>{t.common.noDataRecord}</Note>
        </>
      ) : (
        <>
          {/* the region's reading first, then its key shares, then what the indicator does not measure */}
          <Hero record={record} pkg={pkg} />
          <KeyShares record={record} />
          <NotMeasured />
          <MoreFigures pkg={pkg} sel={sel} record={record} sr={sr} />
          <Section title={t.dashboard.distribution} id="ex-dist">
            <DistributionBar shares={record.class_shares} validFraction={record.valid_area_fraction} legend={legend} caption={t.explore.distCaption(name, formatDateLong(sel.date, locale))} />
            <p className="fineprint">{t.explore.classNote}</p>
          </Section>
        </>
      )}
      <Evolution pkg={pkg} sel={sel} sr={sr} onDate={onDate} />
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
