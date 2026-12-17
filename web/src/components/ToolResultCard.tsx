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
import { productGlossaryId, productPlain, productText } from '../domain/products';
import { glossary, type GlossaryId } from '../i18n/glossary';
import { InfoTip } from './InfoTip';
import { ProductName } from './ui';
import { es } from '../i18n/es';

type Row = [string, React.ReactNode, GlossaryId?];

function KV({ rows }: { rows: Row[] }) {
  return (
    <dl className="kv">
      {rows.map(([k, v, tip]) => (
        <div key={k}>
          <dt>
            {k}
            {tip && <InfoTip id={tip} />}
          </dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

function RecordRows({ record }: { record: StatsRecord | null }): Row[] {
  if (!record) return [[es.stats.meanShort, es.common.noDataRecord, 'regionMean']];
  return [
    [es.stats.meanShort, <span className="num">{fmtNum(record.mean, 3) ?? es.common.noData}</span>, 'regionMean'],
    [es.stats.min, <span className="num">{fmtNum(record.min, 3) ?? es.common.noData}</span>],
    [es.stats.max, <span className="num">{fmtNum(record.max, 3) ?? es.common.noData}</span>],
    [es.stats.shareLe1, <span className="num">{fmtPct(record.share_le_minus1) ?? es.common.noData}</span>, 'shareDry'],
    [es.stats.shareLe2, <span className="num">{fmtPct(record.share_le_minus2) ?? es.common.noData}</span>, 'shareExtreme'],
    [es.stats.validArea, <span className="num">{fmtPct(record.valid_area_fraction)}</span>, 'validArea'],
  ];
}

function Regions({ regions }: { regions: CatalogRegion[] }) {
  return (
    <div className="tablewrap">
      <table className="data">
        <thead>
          <tr>
            <th scope="col">{es.assistant.colId}</th>
            <th scope="col">{es.assistant.colName}</th>
            <th scope="col">{es.assistant.colLevel}</th>
            <th scope="col">{es.assistant.colArea}</th>
          </tr>
        </thead>
        <tbody>
          {regions.map((r) => (
            <tr key={r.id}>
              <td className="num">{r.id}</td>
              <td>
                {r.name}
                {r.demo ? ` (${es.controls.demoCase})` : ''}
              </td>
              <td>{r.level === 'country' ? es.assistant.levelCountry : r.level === 'department' ? es.assistant.levelDepartment : r.level}</td>
              <td className="num">{r.area_km2.toLocaleString('en-US')}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Limitations({ items }: { items: Limitation[] }) {
  return (
    <ul className="plainlist">
      {items.map((l) => (
        <li key={l.id}>{l.text}</li>
      ))}
    </ul>
  );
}

function Body({ result, catalog }: { result: Extract<AnyToolResult, { ok: true }>; catalog: Catalog }) {
  const prod = (id: string) => (id === 'spc03' || id === 'spa03' ? productText(catalog, id) : id);
  switch (result.tool) {
    case 'get_catalog': {
      const d = result.data as CatalogSummary;
      return (
        <>
          <KV
            rows={[
              [es.assistant.package, <span className="num">{d.package_id}</span>],
              [es.assistant.synthetic, d.synthetic ? es.common.yes : es.common.no],
              [es.assistant.method, `${d.method.id} (${es.assistant.methodStatus(d.method.status)})`, 'regionMean'],
              [es.assistant.commonPeriod, `${d.common_period.first} a ${d.common_period.last}`],
              [es.assistant.outlook, es.assistant.outlookStatus(d.outlook.status)],
            ]}
          />
          <ul className="plainlist">
            {d.products.map((p) => (
              <li key={p.id}>
                {prod(p.id)}: del {p.first} al {p.last} ({es.assistant.periods(p.available_dekads, p.expected_dekads_per_year)},{' '}
                {es.assistant.coverageStatus(p.coverage_status)})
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
              [es.assistant.region, `${d.region.name} (${d.region.id})`],
              [es.assistant.product, prod(d.product), productGlossaryId(d.product)],
              [es.common.date, d.date],
              ...RecordRows({ record: d.record }),
              [es.stats.cellEquivalents, <span className="num">{d.full_cell_equivalents.toFixed(1)}</span>, 'cells'],
              [es.assistant.coarse, d.coarse ? es.common.yes : es.common.no, 'cells'],
              [es.assistant.units, d.units],
            ]}
          />
          <p className="muted small">{es.stats.meanNote}</p>
        </>
      );
    }
    case 'get_region_timeseries': {
      const d = result.data as TimeseriesData;
      return (
        <>
          <p className="small">
            {d.region.name}, {prod(d.product)}, {d.coverage}
          </p>
          <details className="details">
            <summary>{es.assistant.showPoints(d.points.length)}</summary>
            <div className="tablewrap">
              <table className="data">
                <thead>
                  <tr>
                    <th scope="col">{es.common.date}</th>
                    <th scope="col">{es.stats.meanShort}</th>
                    <th scope="col">{es.stats.validArea}</th>
                  </tr>
                </thead>
                <tbody>
                  {d.points.map((p) => (
                    <tr key={p.date}>
                      <th scope="row">{p.date}</th>
                      <td className="num">{fmtNum(p.mean, 3) ?? es.common.noData}</td>
                      <td className="num">{fmtNum(p.valid_area_fraction, 3) ?? es.common.noData}</td>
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
            {d.region.name}, {d.date}
          </p>
          <div className="compare-cols">
            {([d.spc03, d.spa03] as const).map((s) => (
              <div key={s.product} className="compare-col">
                <h4>
                  <ProductName catalog={catalog} id={s.product} tip />
                </h4>
                <KV rows={[...RecordRows({ record: s.record }), [es.assistant.coarse, s.coarse ? es.common.yes : es.common.no, 'cells']]} />
              </div>
            ))}
          </div>
          <p className="small">{es.compare.separate}</p>
          <p className="muted small">{d.independence_note}</p>
        </>
      );
    }
    case 'rank_regions': {
      const d = result.data as RankData;
      return (
        <>
          <p className="small">
            {es.assistant.rankCriterion}, {prod(d.product)}, {d.date}
          </p>
          <div className="tablewrap">
            <table className="data">
              <thead>
                <tr>
                  <th scope="col">#</th>
                  <th scope="col">{es.assistant.colName}</th>
                  <th scope="col">
                    {es.stats.shareLe1}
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
                      {r.coarse ? ` (${es.common.coarseShort})` : ''}
                    </td>
                    <td className="num">{fmtPct(r.share_le_minus1) ?? es.common.noData}</td>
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
            <InfoTip id="spi3" />
            {' '}
            {glossary.spi3.means}
          </p>
          <p className="small">
            <strong>{productPlain(p.id)}</strong>
            <InfoTip id={productGlossaryId(p.id)} />
            {' '}
            {g.means}
          </p>
          <KV
            rows={[
              [es.sources.fields.title, p.title],
              [es.sources.fields.indicator, p.indicator, 'spi3'],
              [es.sources.fields.provider, p.provider],
              [es.sources.fields.dataset, p.source_dataset],
              [es.assistant.units, p.units],
              [es.sources.fields.grid, es.sources.gridValue(p.grid.resolution_deg, p.grid.n_cells_published)],
              [es.sources.fields.baseline, `${p.baseline.value}`],
              [es.sources.fields.coverage, `${p.coverage.first} a ${p.coverage.last} (${es.assistant.coverageStatus(p.coverage.status)})`, 'partial'],
              [es.assistant.method, `${d.method.id} (${es.assistant.methodStatus(d.method.status)})`, 'regionMean'],
            ]}
          />
          <p className="small">{d.method.description}</p>
          <Limitations items={d.limitation_texts} />
        </>
      );
    }
    case 'get_limitations':
      return <Limitations items={(result.data as { limitations: Limitation[] }).limitations} />;
  }
}

export function EvidenceList({ evidence, catalog }: { evidence: Evidence[]; catalog: Catalog }) {
  return (
    <details className="evidence" open>
      <summary>{es.assistant.evidence(evidence.length)}</summary>
      <p className="muted small">{es.assistant.evidenceHint}</p>
      <ul>
        {evidence.map((e, i) => (
          <li key={i}>
            <dl className="evid">
              <div>
                <dt>{es.assistant.evid.product}</dt>
                <dd>{e.product ? productText(catalog, e.product) : '—'}</dd>
              </div>
              <div>
                <dt>{es.assistant.evid.region}</dt>
                <dd>{e.region ?? '—'}</dd>
              </div>
              <div>
                <dt>{es.assistant.evid.date}</dt>
                <dd>{e.date ?? '—'}</dd>
              </div>
              <div>
                <dt>{es.assistant.evid.file}</dt>
                <dd>{e.file}</dd>
              </div>
              <div>
                <dt>{es.assistant.evid.sha256}</dt>
                <dd className="hash">{e.sha256}</dd>
              </div>
            </dl>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function ToolResultCard({
  result,
  argsLabel,
  catalog,
}: {
  result: AnyToolResult;
  argsLabel: string;
  catalog: Catalog;
}) {
  return (
    <article className="toolcard">
      <header>
        <h4>{es.assistant.toolLabels[result.tool]}</h4>
        <span className="muted small">{argsLabel}</span>
        <span className="muted small toolcard-tech" title={es.assistant.technicalName}>
          <code>{result.tool}</code>
        </span>
      </header>
      {result.ok ? (
        <>
          <Body result={result} catalog={catalog} />
          <EvidenceList evidence={result.evidence} catalog={catalog} />
        </>
      ) : (
        <p className="note note-warn" role="alert">
          {result.error.message} <span className="muted small">({result.error.code})</span>
        </p>
      )}
    </article>
  );
}
