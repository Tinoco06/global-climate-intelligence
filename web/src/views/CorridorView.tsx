import type { CatalogRegion, LoadedPackage, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { formatDateFull, formatDateLong, formatDayMonth, lastDate, productDates, productOf } from '../domain/dates';
import { meanSeries, recordAt } from '../domain/stats';
import { corridorRegions } from '../domain/scope';
import { classOf } from '../domain/legend';
import { className } from '../domain/classes';
import { fmtKm2, fmtNum, fmtPct } from '../domain/format';
import { productPlain, productText } from '../domain/products';
import { spiDomain } from '../charts/scale';
import { SeriesChart, type Series } from '../charts/SeriesChart';
import { CoarseWarning, KV, MeanNote, Note, NotMeasured, ProductName, Section, Tag } from '../components/ui';
import { ClassReading } from '../components/ClassReading';
import { Share } from '../components/Share';
import { useI18n } from '../i18n';
import type { ViewProps } from './common';

/** One department of the Dry Corridor case: the selected source in full, the other source in one line, never merged. */
function DeptColumn({ pkg, region, sel, onRegion }: { pkg: LoadedPackage; region: CatalogRegion; sel: Selection; onRegion: (id: string) => void }) {
  const { t, classNames, locale } = useI18n();
  const { record, region: sr, dateAvailable } = recordAt(pkg.stats[sel.product], region.id, sel.date);
  const other: ProductId = PRODUCT_IDS.find((p) => p !== sel.product) ?? sel.product;
  const o = recordAt(pkg.stats[other], region.id, sel.date);
  const oCls = classOf(o.record?.mean ?? null, pkg.catalog.legend);
  const otherLine = !o.dateAvailable
    ? t.territory.dateMissing(productText(pkg.catalog, other, locale), formatDateLong(sel.date, locale), formatDateLong(productOf(pkg.catalog, other).coverage.last, locale))
    : o.record && oCls
      ? `${fmtNum(o.record.mean)}, ${className(oCls, classNames)}`
      : t.common.noData;
  return (
    <article className="dept-col" aria-labelledby={`cor-${region.id}`}>
      <header className="dept-col-head">
        <h4 id={`cor-${region.id}`}>{region.name}</h4>
        <Tag tone="demo">{t.controls.demoCase}</Tag>
      </header>
      <p className="fineprint">{t.territory.area(fmtKm2(region.area_km2))}</p>
      {!dateAvailable ? (
        <Note>
          {t.territory.dateMissing(
            productText(pkg.catalog, sel.product, locale),
            formatDateLong(sel.date, locale),
            formatDateLong(productOf(pkg.catalog, sel.product).coverage.last, locale),
          )}
        </Note>
      ) : !record || !sr ? (
        <Note>{t.common.noDataRecord}</Note>
      ) : (
        <>
          <p className="dept-col-value">
            <ClassReading value={record.mean} legend={pkg.catalog.legend} />
          </p>
          <KV
            rows={[
              [t.stats.shareLe1, <Share value={record.share_le_minus1} />, 'shareDry'],
              [t.stats.validArea, <span className="num">{fmtPct(record.valid_area_fraction, 0)}</span>, 'validArea'],
              [t.stats.cellEquivalents, <span className="num">{sr.full_cell_equivalents.toFixed(1)}</span>, 'cells'],
            ]}
          />
          {sr.coarse && <CoarseWarning />}
        </>
      )}
      <p className="dept-col-other">
        <ProductName catalog={pkg.catalog} id={other} />
        <span>{otherLine}</span>
      </p>
      <button type="button" className="btn btn-quiet" onClick={() => onRegion(region.id)} disabled={sel.region === region.id}>
        {t.territory.showOnMap}
      </button>
    </article>
  );
}

/**
 * The Dry Corridor demonstration case: Choluteca and Valle, each on its own. GCI has no official boundary of the
 * corridor, so nothing is drawn for it and no joint figure is computed.
 */
export function CorridorView({ pkg, sel, onDate, onRegion }: ViewProps) {
  const { t, locale } = useI18n();
  const { catalog } = pkg;
  const regions = corridorRegions(catalog);
  const stats = pkg.stats[sel.product];
  const label = productText(catalog, sel.product, locale);
  const series: Series[] = regions.map((r, i) => ({
    id: r.id,
    label: r.name,
    tone: i === 0 ? 'ink' : 'accent',
    points: meanSeries(stats, r.id).map((s) => ({ date: s.date, value: s.mean })),
  }));
  const dates = productDates(catalog, sel.product);

  return (
    <div className="view">
      <header className="view-head">
        <h3 className="view-title">{t.territory.title}</h3>
        <p className="view-sub">
          {productPlain(sel.product, locale)}, {t.territory.date(formatDateFull(sel.date, locale))}
        </p>
      </header>
      <Note>{t.territory.boundaryNote}</Note>
      <NotMeasured />

      <div className="dept-cols">
        {regions.map((r) => (
          <DeptColumn key={r.id} pkg={pkg} region={r} sel={sel} onRegion={onRegion} />
        ))}
      </div>
      <MeanNote />

      <Section title={t.territory.seriesTitle} id="cor-series">
        <SeriesChart
          title={t.common.partialYear(catalog.year)}
          description={t.territory.seriesDesc(label)}
          series={series}
          legend={catalog.legend}
          year={catalog.year}
          domain={spiDomain(...series.map((s) => s.points.map((p) => p.value)))}
          selected={sel.date}
          lastDataDate={lastDate(dates)}
          onSelect={onDate}
          table={{
            caption: t.territory.seriesCaption(label),
            columns: [{ label: t.common.date }, ...series.map((s) => ({ label: s.label, num: true }))],
            rows: dates.map((d) => [
              formatDayMonth(d, locale),
              ...series.map((s) => fmtNum(s.points.find((p) => p.date === d)?.value ?? null) ?? t.common.noData),
            ]),
            selectedRow: dates.indexOf(sel.date),
          }}
        />
      </Section>

      <Note>{t.territory.levelNote}</Note>
    </div>
  );
}
