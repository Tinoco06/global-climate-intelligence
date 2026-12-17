import type { CatalogProduct, LoadedPackage } from '../types';
import { productOf } from '../domain/dates';
import { PRODUCT_IDS } from '../types';
import { Labeled, NotMeasured, ProductName, Section, Warning } from '../components/ui';
import { InfoTip } from '../components/InfoTip';
import { glossary, notMeasured } from '../i18n/glossary';
import { productGlossaryId } from '../domain/products';
import { es } from '../i18n/es';

function asText(v: unknown): string | null {
  if (v === null || v === undefined || v === '') return null;
  if (typeof v === 'string') return v;
  if (typeof v === 'number' || typeof v === 'boolean') return String(v);
  return JSON.stringify(v, null, 2);
}

function Field({ k, v, mono }: { k: string; v: unknown; mono?: boolean }) {
  const text = asText(v);
  return (
    <div>
      <dt>{k}</dt>
      <dd className={mono ? 'hash' : undefined}>{text ?? <span className="muted">{es.sources.notProvided}</span>}</dd>
    </div>
  );
}

function ProductSource({ p, year, catalog }: { p: CatalogProduct; year: number; catalog: LoadedPackage['catalog'] }) {
  const s = p.source;
  const f = es.sources.fields;
  const citation = asText(p.licence?.citation_statement);
  return (
    <article className="srccard" aria-labelledby={`s-${p.id}`}>
      <h3 id={`s-${p.id}`}>
        <ProductName catalog={catalog} id={p.id} tip />
      </h3>
      <p className="srccard-lead">{glossary[productGlossaryId(p.id)].means}</p>
      <dl className="kv">
        <Field k={es.sources.technicalTitle} v={p.title} />
        <Field k={f.provider} v={p.provider} />
        <Field k={f.dataset} v={p.source_dataset} />
        <Field k={f.indicator} v={p.indicator} />
        <Field k={f.grid} v={es.sources.gridValue(p.grid.resolution_deg, p.grid.n_cells_published)} />
        <Field k={f.coverage} v={`${p.coverage.first} → ${p.coverage.last}, ${es.common.partialYear(year)}, ${p.coverage.available_dekads}/${p.coverage.expected_dekads_per_year}`} />
        <Field k={f.baseline} v={`${p.baseline.value} — ${p.baseline.source}`} />
      </dl>
      {s.synthetic ? (
        <Warning>{s.note ?? es.sources.syntheticNote}</Warning>
      ) : (
        <>
          <h4>{es.sources.provenance}</h4>
          <dl className="kv">
            <Field k={f.url} v={s.url} mono />
            <Field k={f.filename} v={s.filename} />
            <Field k={f.etag} v={s.etag} mono />
            <Field k={f.lastModified} v={s.last_modified} />
            <Field k={f.retrieved} v={s.retrieved_utc} />
            <Field k={f.productVersion} v={s.product_version} />
          </dl>
        </>
      )}
      <h4>{es.sources.licence}</h4>
      {p.licence ? (
        <>
          <dl className="kv">
            <Field k={f.licenceName} v={p.licence.name} />
            <Field k={f.attribution} v={p.licence.attribution} />
            <Field k={f.modification} v={p.licence.modification_notice} />
            <Field k={f.terms} v={p.licence.terms_note} />
          </dl>
          <details className="details">
            <summary>{es.sources.citation}</summary>
            <pre className="citation">{citation ?? es.sources.notProvided}</pre>
          </details>
        </>
      ) : (
        <Warning>{es.sources.noLicenceSynthetic}</Warning>
      )}
    </article>
  );
}

export function SourcesTab({ pkg }: { pkg: LoadedPackage }) {
  const { catalog, manifest } = pkg;
  const b = catalog.boundaries;
  return (
    <div className="tab-body">
      <header className="tab-head">
        <h2>{es.sources.title}</h2>
        <p className="muted">{es.sources.packageLine(manifest.package_id, manifest.schema_version, manifest.created_utc)}</p>
      </header>
      {catalog.synthetic && <Warning>{es.banner.synthetic}</Warning>}
      <p>{es.sources.intro}</p>
      <p className="srccard-lead">
        <strong>
          <Labeled text={glossary.spi3.plain} tip="spi3" />
        </strong>
      </p>
      <NotMeasured text={notMeasured} />

      <Section title={es.sources.productsTitle} id="s-products">
        <p>{es.sources.productsLead}</p>
        {PRODUCT_IDS.map((id) => (
          <ProductSource key={id} p={productOf(catalog, id)} year={catalog.year} catalog={catalog} />
        ))}
      </Section>

      <Section title={es.sources.methodTitle} id="s-method">
        <p>
          {es.sources.methodLead} <InfoTip id="regionMean" />
        </p>
        <dl className="kv">
          <Field k={es.sources.fields.methodId} v={`${catalog.method.id}, ${catalog.method.status} (${catalog.method.decision})`} />
          <Field k={es.sources.fields.description} v={catalog.method.description} />
        </dl>
        <p className="muted small">{es.stats.meanNote}</p>
      </Section>

      <Section title={es.sources.boundariesTitle} id="s-bounds">
        <p>{es.sources.boundariesLead}</p>
        <dl className="kv">
          <Field k={es.sources.fields.dataset} v={`${b.dataset} ${b.version} (${b.scale})`} />
          <Field k={es.sources.fields.licenceName} v={b.licence} />
          <Field k={es.sources.fields.official} v={b.official ? es.common.yes : es.common.no} />
          <Field k={es.sources.fields.note} v={b.note} />
        </dl>
      </Section>

      <Section title={es.sources.limitationsTitle} id="s-lim">
        <p>{es.sources.limitationsLead}</p>
        <ul className="limlist">
          {catalog.limitations.map((l) => (
            <li key={l.id}>{l.text}</li>
          ))}
        </ul>
      </Section>
    </div>
  );
}
