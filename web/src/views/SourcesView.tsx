import type { Catalog, CatalogProduct, CatalogProductV2, YearSource } from '../types';
import { PRODUCT_IDS } from '../types';
import { formatDateLong, productOf } from '../domain/dates';
import { productGlossaryId } from '../domain/products';
import { InfoTip } from '../components/InfoTip';
import { Labeled, Note, NotMeasured, ProductName, Section } from '../components/ui';
import { useI18n } from '../i18n';
import type { ViewProps } from './common';

function asText(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v, null, 2);
}

/** One provenance field. `pkg` marks text written in the data package, which stays in Spanish. */
function Field({ k, v, mono, pkg }: { k: string; v: unknown; mono?: boolean; pkg?: boolean }) {
  const { t } = useI18n();
  const text = asText(v);
  return (
    <div>
      <dt>{k}</dt>
      <dd className={mono ? 'hash' : undefined} lang={pkg && text ? 'es' : undefined}>
        {text ?? <span className="faint">{t.sources.notProvided}</span>}
      </dd>
    </div>
  );
}

/** One row per year of a source: where its file came from and how it was updated. Each year has its own file. */
function YearsTable({ full }: { full: CatalogProductV2 }) {
  const { t, locale } = useI18n();
  const c = t.sources.yearCols;
  const text = (v: unknown) => asText(v) ?? t.sources.notProvided;
  const row = (s: YearSource) => {
    const yc = full.coverage.years.find((y) => y.year === s.year);
    return (
      <tr key={s.year}>
        <th scope="row" className="num">
          {s.year}
        </th>
        <td>{yc ? t.sources.yearCoverage(t.sources.yearStatus[yc.status], yc.available) : t.sources.notProvided}</td>
        <td lang="es">{text(s.filename)}</td>
        <td className="hash">{text(s.etag)}</td>
        <td>{text(s.retrieved_utc)}</td>
        <td>{text(s.software_version)}</td>
        <td lang="es">{text(s.update_status)}</td>
      </tr>
    );
  };
  const synthetic = full.sources.every((s) => s.synthetic === true);
  if (synthetic) return null;
  return (
    <details className="disclosure">
      <summary>{t.sources.yearsToggle(full.sources.length)}</summary>
      <p className="fineprint">{t.sources.yearsLead}</p>
      <div className="tablewrap srccard-years" tabIndex={0} role="region" aria-label={t.sources.yearsCaption(full.short_name)}>
        <table className="data">
          <caption className="sr-only">{t.sources.yearsCaption(full.short_name)}</caption>
          <thead>
            <tr>
              <th scope="col" className="num">{c.year}</th>
              <th scope="col">{c.coverage}</th>
              <th scope="col">{c.file}</th>
              <th scope="col">{c.etag}</th>
              <th scope="col">{c.retrieved}</th>
              <th scope="col">{c.software}</th>
              <th scope="col">{c.status}</th>
            </tr>
          </thead>
          <tbody>{[...full.sources].sort((a, b) => b.year - a.year).map(row)}</tbody>
        </table>
      </div>
      {full.coverage.missing_dates.length > 0 && (
        <p className="fineprint">
          {t.sources.periodGaps(full.coverage.missing_dates.length)}: {full.coverage.missing_dates.map((d) => formatDateLong(d, locale)).join(', ')}
        </p>
      )}
    </details>
  );
}

function ProductSource({ p, catalog, full }: { p: CatalogProduct; catalog: Catalog; full?: CatalogProductV2 | undefined }) {
  const { t, glossary, locale } = useI18n();
  const s = p.source;
  const f = t.sources.fields;
  const citation = asText(p.licence?.citation_statement);
  return (
    <article className="srccard" aria-labelledby={`src-${p.id}`}>
      <h4 id={`src-${p.id}`} className="srccard-title">
        <ProductName catalog={catalog} id={p.id} tip />
      </h4>
      <p className="srccard-lead">{glossary[productGlossaryId(p.id)].means}</p>
      <dl className="kv">
        <Field k={t.sources.technicalTitle} v={p.title} pkg />
        <Field k={f.provider} v={p.provider} pkg />
        <Field k={f.dataset} v={p.source_dataset} pkg />
        <Field k={f.indicator} v={p.indicator} pkg />
        <Field k={f.grid} v={t.sources.gridValue(p.grid.resolution_deg, p.grid.n_cells_published)} />
        <Field
          k={f.coverage}
          v={
            full
              ? t.sources.periodValue(
                  formatDateLong(full.coverage.first, locale),
                  formatDateLong(full.coverage.last, locale),
                  full.coverage.available_dekads,
                  full.coverage.expected_dekads,
                  t.sources.yearsRange(Number(full.coverage.first.slice(0, 4)), Number(full.coverage.last.slice(0, 4))),
                ) + (full.coverage.missing_dates.length ? `; ${t.sources.periodGaps(full.coverage.missing_dates.length)}` : '')
              : `${formatDateLong(p.coverage.first, locale)} – ${formatDateLong(p.coverage.last, locale)}, ${t.common.partialYear(catalog.year)}, ${p.coverage.available_dekads}/${p.coverage.expected_dekads_per_year}`
          }
        />
        <Field k={f.baseline} v={`${p.baseline.value} (${p.baseline.source})`} pkg />
      </dl>
      {s.synthetic ? (
        <Note tone="warn">{s.note ?? t.sources.syntheticNote}</Note>
      ) : (
        <details className="disclosure">
          <summary>{full ? `${t.sources.provenance} (${catalog.year})` : t.sources.provenance}</summary>
          <dl className="kv">
            <Field k={f.url} v={s.url} mono />
            <Field k={f.filename} v={s.filename} />
            <Field k={f.etag} v={s.etag} mono />
            <Field k={f.lastModified} v={s.last_modified} />
            <Field k={f.retrieved} v={s.retrieved_utc} />
            <Field k={f.productVersion} v={s.product_version} />
          </dl>
        </details>
      )}
      {full && <YearsTable full={full} />}
      {p.licence ? (
        <details className="disclosure">
          <summary>{t.sources.licence}</summary>
          <dl className="kv">
            <Field k={f.licenceName} v={p.licence.name} pkg />
            <Field k={f.attribution} v={p.licence.attribution} pkg />
            <Field k={f.modification} v={p.licence.modification_notice} pkg />
            <Field k={f.terms} v={p.licence.terms_note} pkg />
          </dl>
          <p className="fineprint">{t.sources.citation}</p>
          <pre className="citation">{citation ?? t.sources.notProvided}</pre>
        </details>
      ) : (
        <Note tone="warn">{t.sources.noLicenceSynthetic}</Note>
      )}
    </article>
  );
}

/** Where the data come from, how a region is summarised, the boundaries, the neighbours on the map, and the limits. */
export function SourcesView({ pkg }: ViewProps) {
  const { t, glossary } = useI18n();
  const { catalog } = pkg;
  const manifest = pkg.history?.manifest ?? pkg.manifest;
  const b = catalog.boundaries;
  const ctx = catalog.context;
  return (
    <div className="view">
      <header className="view-head">
        <h3 className="view-title">{t.sources.title}</h3>
        <p className="view-sub">{t.sources.intro}</p>
        <p className="view-tech">{t.sources.packageLine(manifest.package_id, manifest.schema_version, manifest.created_utc)}</p>
      </header>
      {catalog.synthetic && <Note tone="warn">{t.banner.synthetic}</Note>}
      <p className="lead-strong">
        <Labeled text={glossary.spi3.plain} tip="spi3" />
      </p>
      <NotMeasured />

      <Section title={t.sources.productsTitle} id="src-products">
        <p className="fineprint">{t.sources.productsLead}</p>
        {PRODUCT_IDS.map((id) => (
          <ProductSource key={id} p={productOf(catalog, id)} catalog={catalog} full={pkg.history?.catalog.products.find((x) => x.id === id)} />
        ))}
      </Section>

      <Section title={t.sources.methodTitle} id="src-method">
        <p className="fineprint">
          {t.sources.methodLead} <InfoTip id="regionMean" />
        </p>
        <dl className="kv">
          <Field k={t.sources.fields.methodId} v={`${catalog.method.id}, ${catalog.method.status} (${catalog.method.decision})`} />
          <Field k={t.sources.fields.description} v={catalog.method.description} pkg />
        </dl>
        <p className="fineprint">{t.stats.meanNote}</p>
      </Section>

      <Section title={t.sources.boundariesTitle} id="src-bounds">
        <p className="fineprint">{t.sources.boundariesLead}</p>
        <dl className="kv">
          <Field k={t.sources.fields.dataset} v={`${b.dataset} ${b.version} (${b.scale})`} />
          <Field k={t.sources.fields.licenceName} v={b.licence} pkg />
          <Field k={t.sources.fields.official} v={b.official ? t.common.yes : t.common.no} />
          <Field k={t.sources.fields.note} v={b.note} pkg />
        </dl>
      </Section>

      {ctx && (
        <Section title={t.sources.contextTitle} id="src-context">
          <p className="fineprint">{t.sources.contextLead}</p>
          <dl className="kv">
            <Field k={t.sources.fields.countries} v={ctx.countries.map((c) => c.name).join(', ')} pkg />
            <Field k={t.sources.fields.dataset} v={`${ctx.dataset} ${ctx.version} (${ctx.scale})`} />
            <Field k={t.sources.fields.licenceName} v={ctx.licence} pkg />
            <Field k={t.sources.fields.official} v={ctx.official ? t.common.yes : t.common.no} />
            <Field k={t.sources.fields.purpose} v={ctx.purpose} pkg />
          </dl>
          <p className="fineprint">{t.map.noTerrain}</p>
        </Section>
      )}

      <Section title={t.sources.limitationsTitle} id="src-lim">
        <p className="fineprint">{t.sources.limitationsLead}</p>
        <ul className="plainlist" lang="es">
          {catalog.limitations.map((l) => (
            <li key={l.id}>{l.text}</li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
