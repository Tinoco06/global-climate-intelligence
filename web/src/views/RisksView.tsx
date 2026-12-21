import type { LoadedPackage, OutlookSourceId, OutlookVar, ProductId } from '../types';
import { OUTLOOK_SOURCES, PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { fileKey, mostLikely, seasonOf } from '../domain/outlook';
import { formatDateLong, formatSeason, lastDate, productDates } from '../domain/dates';
import { rankDepartments, recordAt } from '../domain/stats';
import { departmentHeatmap } from '../domain/heatmap';
import { classOf } from '../domain/legend';
import { className } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { productBasis, productPlain, productTermTagged, productText } from '../domain/products';
import { RankBars } from '../charts/RankBars';
import { Heatmap } from '../charts/Heatmap';
import { Icon } from '../components/Icon';
import { Labeled, Note, NotMeasured, Section, Tag } from '../components/ui';
import { useI18n, type Dict } from '../i18n';
import { nameOf, type ViewProps } from './common';

type FactorId = keyof Dict['risks']['factors'];
const FACTORS: readonly FactorId[] = ['pastRain', 'futureRain', 'futureTemp', 'pastTemp', 'soil', 'crops', 'livestock', 'water', 'advice'];

/**
 * Which information exists to judge productive risk, and the selected region's facts side by side. Nothing is
 * combined into a score and no recommendation is produced (no curated evidence base yet).
 */
function RiskFactors({ pkg, sel, outlookTarget }: { pkg: LoadedPackage; sel: Selection; outlookTarget?: string }) {
  const { t, glossary, classNames, locale } = useI18n();
  const hasOutlook = pkg.outlook !== null;
  const available: Record<FactorId, boolean> = {
    pastRain: true,
    futureRain: hasOutlook,
    futureTemp: hasOutlook,
    pastTemp: false,
    soil: false,
    crops: false,
    livestock: false,
    water: false,
    advice: false,
  };
  const name = nameOf(pkg, sel.region);
  const target = outlookTarget ?? pkg.outlook?.default_target ?? '';
  const valid = seasonOf(pkg.outlook, target)?.valid;
  const season = valid ? formatSeason(valid.from, valid.to, locale) : '';

  const past = (p: ProductId) => {
    const d = lastDate(productDates(pkg.catalog, p)) ?? '';
    const rec = recordAt(pkg.stats[p], sel.region, d).record;
    const cls = classOf(rec?.mean ?? null, pkg.catalog.legend);
    if (!rec || !cls) return t.common.noData;
    return t.risks.pastValue(className(cls, classNames), fmtNum(rec.mean) ?? '', productPlain(p, locale), formatDateLong(d, locale));
  };
  const future = (s: OutlookSourceId, v: OutlookVar) => {
    const ml = mostLikely(pkg.outlook?.files[fileKey(s, v, target)]?.regions[sel.region]);
    if (ml.prob === null) return t.outlook.noForecast;
    if (ml.scenario === null) return t.outlook.noTilt;
    return `${t.outlook.short[v][ml.scenario]} (${Math.round(ml.prob)} %)`;
  };

  return (
    <>
      <Section title={t.risks.factorsTitle} id="rk-factors">
        <p className="fineprint">{t.risks.factorsIntro}</p>
        <ul className="factors">
          {FACTORS.map((f) => (
            <li key={f} className={available[f] ? 'factor is-ok' : 'factor'}>
              <span className="factor-mark" aria-hidden="true">
                <Icon name={available[f] ? 'check' : 'dash'} className="icon icon-sm" />
              </span>
              <span className="factor-body">
                <span className="factor-name">{t.risks.factors[f].name}</span>
                <span className="factor-note">{t.risks.factors[f].note}</span>
              </span>
              <span className="factor-state">{available[f] ? t.risks.available : t.risks.missing}</span>
            </li>
          ))}
        </ul>
      </Section>

      <Section title={t.risks.readingTitle(name)} id="rk-reading">
        <dl className="reading">
          <div>
            <dt>{t.risks.readingPast}</dt>
            {PRODUCT_IDS.map((p) => (
              <dd key={p}>{past(p)}</dd>
            ))}
          </div>
          {hasOutlook && (
            <>
              <div>
                <dt>{t.risks.readingRain(season)}</dt>
                {OUTLOOK_SOURCES.map((s) => (
                  <dd key={s}>
                    <span className="reading-src">{glossary[s].plain}:</span> {future(s, 'precip')}
                  </dd>
                ))}
              </div>
              <div>
                <dt>{t.risks.readingTemp(season)}</dt>
                {OUTLOOK_SOURCES.map((s) => (
                  <dd key={s}>
                    <span className="reading-src">{glossary[s].plain}:</span> {future(s, 'temp')}
                  </dd>
                ))}
              </div>
            </>
          )}
        </dl>
        <p className="fineprint">{t.risks.readingNote}</p>
      </Section>
    </>
  );
}

/** Drought signals by department from the data that exists: ranking, the year department by department, and what is missing. */
export function RisksView({ pkg, sel, onDate, onRegion, onProduct, outlookTarget }: ViewProps) {
  const { t, locale } = useI18n();
  const { catalog } = pkg;
  const stats = pkg.stats[sel.product];
  const rows = rankDepartments(catalog, stats, sel.date);
  const heat = departmentHeatmap(catalog, stats, rows.map((r) => r.region.id));
  const other = PRODUCT_IDS.find((p) => p !== sel.product) ?? sel.product;
  const otherHasDate = productDates(catalog, other).includes(sel.date);
  const dry = catalog.legend.classes.find((c) => c.id === 'dry_2')?.color ?? catalog.legend.no_data_color;
  const label = productText(catalog, sel.product, locale);

  return (
    <div className="view">
      <header className="view-head">
        <h3 className="view-title">{t.risks.title}</h3>
        <p className="view-sub">
          {t.risks.intro(`${productBasis(sel.product, locale)} (${productTermTagged(catalog, sel.product)})`, formatDateLong(sel.date, locale))}
        </p>
      </header>
      <NotMeasured />

      <Section title={t.explore.rankCaption} id="rk-rank">
        <RankBars rows={rows} selected={sel.region} onSelect={onRegion} color={dry} />
        <p className="fineprint">
          <Labeled text={t.risks.threshold} tip="spi3" />
        </p>
        {otherHasDate && (
          <button type="button" className="btn btn-quiet" onClick={() => onProduct(other)}>
            {t.risks.seeOther(productPlain(other, locale))}
          </button>
        )}
      </Section>

      <Section title={t.risks.heatTitle} id="rk-heat">
        <Heatmap
          data={heat}
          legend={catalog.legend}
          selectedDate={sel.date}
          selectedRegion={sel.region}
          onSelect={(id, d) => {
            if (d !== sel.date) onDate(d);
            if (id !== sel.region) onRegion(id);
          }}
          title={t.risks.heatCaption(label)}
          description={t.risks.heatAria(label)}
          caption={t.risks.heatCaption(label)}
        />
      </Section>

      <RiskFactors pkg={pkg} sel={sel} outlookTarget={outlookTarget} />

      <Section title={t.risks.impactsTitle} id="rk-impacts" aside={<Tag>{t.risks.statusPending}</Tag>}>
        <Note>{t.risks.impactsBody}</Note>
      </Section>
    </div>
  );
}
