import type {
  AnyToolResult,
  CatalogSummary,
  CompareData,
  Evidence,
  IndicatorData,
  RankData,
  RegionStatsData,
  TimeseriesData,
} from '../assistant/tools';
import type { Catalog, CatalogRegion, Limitation, StatsRecord } from '../types';
import { fmtNum, fmtPct } from '../domain/format';
import { formatDateLong, productOf } from '../domain/dates';
import { productGlossaryId, productPlain, productText } from '../domain/products';
import { useI18n, type Dict } from '../i18n';
import type { Locale } from '../i18n/locale';
import { InfoTip } from './InfoTip';
import { KV, ProductName, type KVRow } from './ui';

function recordRows(t: Dict, record: StatsRecord | null): KVRow[] {
  if (!record) return [[t.stats.meanShort, t.common.noDataRecord, 'regionMean']];
  return [
    [t.stats.meanShort, <span className="num">{fmtNum(record.mean, 3) ?? t.common.noData}</span>, 'regionMean'],
    [t.stats.min, <span className="num">{fmtNum(record.min, 3) ?? t.common.noData}</span>],
    [t.stats.max, <span className="num">{fmtNum(record.max, 3) ?? t.common.noData}</span>],
    [t.stats.shareLe1, <span className="num">{fmtPct(record.share_le_minus1) ?? t.common.noData}</span>, 'shareDry'],
    [t.stats.shareLe2, <span className="num">{fmtPct(record.share_le_minus2) ?? t.common.noData}</span>, 'shareExtreme'],
    [t.stats.validArea, <span className="num">{fmtPct(record.valid_area_fraction)}</span>, 'validArea'],
  ];
}

function Regions({ regions }: { regions: readonly CatalogRegion[] }) {
  const { t } = useI18n();
  return (
    <div className="tablewrap">
      <table className="data">
        <thead>
          <tr>
            <th scope="col">{t.assistant.colId}</th>
            <th scope="col">{t.assistant.colName}</th>
            <th scope="col">{t.assistant.colLevel}</th>
            <th scope="col" className="num">
              {t.assistant.colArea}
            </th>
          </tr>
        </thead>
        <tbody>
          {regions.map((r) => (
            <tr key={r.id}>
              <td className="num">{r.id}</td>
              <td>
                {r.name}
                {r.demo ? ` (${t.controls.demoCase})` : ''}
              </td>
              <td>{r.level === 'country' ? t.assistant.levelCountry : r.level === 'department' ? t.assistant.levelDepartment : r.level}</td>
              <td className="num">{r.area_km2.toLocaleString('en-US')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Limitations({ items }: { items: readonly Limitation[] }) {
  return (
    <ul className="plainlist" lang="es">
      {items.map((l) => (
        <li key={l.id}>{l.text}</li>
      ))}
    </ul>
  );
}

const day = (d: string, locale: Locale) => formatDateLong(d, locale);

function Body({ result, catalog }: { result: Extract<AnyToolResult, { ok: true }>; catalog: Catalog }) {
  const { t, glossary, locale } = useI18n();
  const prod = (id: string) => (id === 'spc03' || id === 'spa03' ? productText(catalog, id, locale) : id);
  switch (result.tool) {
    case 'get_catalog': {
      const d = result.data as CatalogSummary;
      return (
        <>
          <KV
            rows={[
              [t.assistant.package, <span className="num">{d.package_id}</span>],
              [t.assistant.synthetic, d.synthetic ? t.common.yes : t.common.no],
              [t.assistant.method, `${d.method.id} (${t.assistant.methodStatus(d.method.status)})`, 'regionMean'],
              [t.assistant.commonPeriod, t.assistant.dateRange(day(d.common_period.first, locale), day(d.common_period.last, locale))],
              [t.assistant.outlook, t.assistant.outlookStatus(d.outlook.status)],
            ]}
          />
          <ul className="plainlist">
            {d.products.map((p) => (
              <li key={p.id}>
                {prod(p.id)}:{' '}
                {t.assistant.productSpan(
                  day(p.first, locale),
                  day(p.last, locale),
                  t.assistant.periods(p.available_dekads, p.expected_dekads_per_year),
                  t.assistant.coverageStatus(p.coverage_status),
                )}
              </li>
            ))}
          </ul>
        </>
      );
    }
    case 'list_regions':
      return <Regions regions={(result.data as { regions: CatalogRegion[] }).regions} />;
    case 'get_region_stats': {
      const d = result.data as RegionStatsData;
      return (
        <>
          <KV
            rows={[
              [t.assistant.region, `${d.region.name} (${d.region.id})`],
              [t.assistant.product, prod(d.product), productGlossaryId(d.product)],
              [t.common.date, day(d.date, locale)],
              ...recordRows(t, d.record),
              [t.stats.cellEquivalents, <span className="num">{d.full_cell_equivalents.toFixed(1)}</span>, 'cells'],
              [t.assistant.coarse, d.coarse ? t.common.yes : t.common.no, 'cells'],
              [t.assistant.units, <span lang="es">{d.units}</span>],
            ]}
          />
          <p className="fineprint">{t.stats.meanNote}</p>
        </>
      );
    }
    case 'get_region_timeseries': {
      const d = result.data as TimeseriesData;
      // the product's coverage, from the catalog, in the reader's language (the tool's own text is Spanish)
      const cov = productOf(catalog, d.product).coverage;
      return (
        <>
          <p className="small">
            {d.region.name}, {prod(d.product)}: {t.assistant.dateRange(day(cov.first, locale), day(cov.last, locale))} (
            {t.assistant.coverageStatus(cov.status)})
          </p>
          <details className="disclosure">
            <summary>{t.assistant.showPoints(d.points.length)}</summary>
            <div className="tablewrap">
              <table className="data">
                <thead>
                  <tr>
                    <th scope="col">{t.common.date}</th>
                    <th scope="col" className="num">
                      {t.stats.meanShort}
                    </th>
                    <th scope="col" className="num">
                      {t.stats.validArea}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {d.points.map((p) => (
                    <tr key={p.date}>
                      <th scope="row">{day(p.date, locale)}</th>
                      <td className="num">{fmtNum(p.mean, 3) ?? t.common.noData}</td>
                      <td className="num">{fmtNum(p.valid_area_fraction, 3) ?? t.common.noData}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
        </>
      );
    }
    case 'compare_products': {
      const d = result.data as CompareData;
      return (
        <>
          <p className="small">
            {d.region.name}, {day(d.date, locale)}
          </p>
          <div className="dept-cols">
            {([d.spc03, d.spa03] as const).map((s) => (
              <div key={s.product} className="dept-col">
                <h5 className="dept-col-head">
                  <ProductName catalog={catalog} id={s.product} tip />
                </h5>
                <KV rows={[...recordRows(t, s.record), [t.assistant.coarse, s.coarse ? t.common.yes : t.common.no, 'cells']]} />
              </div>
            ))}
          </div>
          <p className="small">{t.compare.separate}</p>
          <p className="fineprint" lang="es">
            {d.independence_note}
          </p>
        </>
      );
    }
    case 'rank_regions': {
      const d = result.data as RankData;
      return (
        <>
          <p className="small">
            {t.assistant.rankCriterion}, {prod(d.product)}, {day(d.date, locale)}
          </p>
          <div className="tablewrap">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col" className="num">
                    #
                  </th>
                  <th scope="col">{t.assistant.colName}</th>
                  <th scope="col" className="num">
                    {t.stats.shareLe1}
                    <InfoTip id="shareDry" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {d.rows.map((r) => (
                  <tr key={r.region.id}>
                    <td className="num">{r.rank}</td>
                    <td>
                      {r.region.name}
                      {r.coarse ? ` (${t.common.coarseShort})` : ''}
                    </td>
                    <td className="num">{fmtPct(r.share_le_minus1) ?? t.common.noData}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      );
    }
    case 'explain_indicator': {
      const d = result.data as IndicatorData;
      const p = d.product;
      const g = glossary[productGlossaryId(p.id)];
      return (
        <>
          <p className="small">
            <strong>{glossary.spi3.plain}</strong>
            <InfoTip id="spi3" /> {glossary.spi3.means}
          </p>
          <p className="small">
            <strong>{productPlain(p.id, locale)}</strong>
            <InfoTip id={productGlossaryId(p.id)} /> {g.means}
          </p>
          <KV
            rows={[
              [t.sources.fields.title, p.title],
              [t.sources.fields.indicator, p.indicator, 'spi3'],
              [t.sources.fields.provider, p.provider],
              [t.sources.fields.dataset, p.source_dataset],
              [t.assistant.units, <span lang="es">{p.units}</span>],
              [t.sources.fields.grid, t.sources.gridValue(p.grid.resolution_deg, p.grid.n_cells_published)],
              [t.sources.fields.baseline, p.baseline.value],
              [
                t.sources.fields.coverage,
                `${t.assistant.dateRange(day(p.coverage.first, locale), day(p.coverage.last, locale))} (${t.assistant.coverageStatus(p.coverage.status)})`,
                'partial',
              ],
              [t.assistant.method, `${d.method.id} (${t.assistant.methodStatus(d.method.status)})`, 'regionMean'],
            ]}
          />
          <p className="small" lang="es">
            {d.method.description}
          </p>
          <Limitations items={d.limitation_texts} />
        </>
      );
    }
    case 'get_limitations':
      return <Limitations items={(result.data as { limitations: Limitation[] }).limitations} />;
  }
}

export function EvidenceList({ evidence, catalog }: { evidence: readonly Evidence[]; catalog: Catalog }) {
  const { t, locale } = useI18n();
  return (
    <details className="disclosure evidence">
      <summary>{t.assistant.evidence(evidence.length)}</summary>
      <p className="fineprint">{t.assistant.evidenceHint}</p>
      <ul className="evidence-list">
        {evidence.map((e, i) => (
          <li key={i}>
            <dl className="evid">
              <div>
                <dt>{t.assistant.evid.product}</dt>
                <dd>{e.product ? productText(catalog, e.product, locale) : '—'}</dd>
              </div>
              <div>
                <dt>{t.assistant.evid.region}</dt>
                <dd>{e.region ?? '—'}</dd>
              </div>
              <div>
                <dt>{t.assistant.evid.date}</dt>
                <dd>{e.date ?? '—'}</dd>
              </div>
              <div>
                <dt>{t.assistant.evid.file}</dt>
                <dd>{e.file}</dd>
              </div>
              <div>
                <dt>{t.assistant.evid.sha256}</dt>
                <dd className="hash">{e.sha256}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </details>
  );
}

/** One verified-data result: what was asked, the numbers, and the files (with SHA-256) they come from. */
export function ToolResultCard({ result, argsLabel, catalog }: { result: AnyToolResult; argsLabel: string; catalog: Catalog }) {
  const { t } = useI18n();
  return (
    <article className="toolcard">
      <header className="toolcard-head">
        <h5 className="toolcard-title">{t.assistant.toolLabels[result.tool]}</h5>
        <span className="fineprint">{argsLabel}</span>
        <code className="toolcard-tech" title={t.assistant.technicalName} translate="no">
          {result.tool}
        </code>
      </header>
      {result.ok ? (
        <>
          <Body result={result} catalog={catalog} />
          <EvidenceList evidence={result.evidence} catalog={catalog} />
        </>
      ) : (
        <p className="note note-warn" role="alert">
          <span lang="es">{result.error.message}</span> <span className="fineprint">({result.error.code})</span>
        </p>
      )}
    </article>
  );
}
