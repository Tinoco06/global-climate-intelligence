import type { ReactNode } from 'react';
import type { Catalog, Legend, ProductId } from '../types';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { productGlossaryId, productPlain, productTermTagged } from '../domain/products';
import { fmtNum } from '../domain/format';
import { InfoTip } from './InfoTip';
import type { GlossaryId } from '../i18n/glossary';
import { es } from '../i18n/es';

export function Warning({ children, tone = 'warn' }: { children: ReactNode; tone?: 'warn' | 'info' }) {
  return (
    <p className={`note note-${tone}`} role={tone === 'warn' ? 'note' : undefined}>
      {children}
    </p>
  );
}

export function CoarseWarning() {
  return (
    <Warning>
      {es.common.coarseWarning} <InfoTip id="cells" />
    </Warning>
  );
}

/** A plain label followed by its InfoTip. */
export function Labeled({ text, tip }: { text: ReactNode; tip: GlossaryId }) {
  return (
    <span className="labeled">
      {text}
      <InfoTip id={tip} />
    </span>
  );
}

/**
 * A data product: plain name first, technical name second and smaller. The synthetic marker of the catalog
 * short name stays visible when present; the full catalog short name is the tooltip.
 */
export function ProductName({
  catalog,
  id,
  tip = false,
}: {
  catalog: Catalog;
  id: ProductId;
  tip?: boolean;
}) {
  const short = catalog.products.find((p) => p.id === id)?.short_name;
  return (
    <span className="pname" title={short}>
      <span className="pname-plain">{productPlain(id)}</span>
      <span className="pname-term">{productTermTagged(catalog, id)}</span>
      {tip && <InfoTip id={productGlossaryId(id)} />}
    </span>
  );
}

export function Swatch({ color, label }: { color: string; label?: string }) {
  return <span className="swatch" style={{ background: color }} role={label ? 'img' : undefined} aria-label={label} />;
}

/** A value of the SPI with its legend class swatch and plain class name (interval kept visible). */
export function ValueWithClass({ value, legend }: { value: number | null; legend: Legend }) {
  const text = fmtNum(value);
  if (text === null) {
    return (
      <span className="valclass">
        <Swatch color={legend.no_data_color} />
        <span className="muted">{es.common.noData}</span>
      </span>
    );
  }
  const cls = classOf(value, legend);
  return (
    <span className="valclass">
      <Swatch color={cls?.color ?? legend.no_data_color} />
      <span className="num">{text}</span>
      <span className="muted small">{cls ? classLabel(cls) : ''}</span>
    </span>
  );
}

export function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'demo' | 'warn' }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

export function Section({ title, children, id }: { title: ReactNode; children: ReactNode; id?: string }) {
  return (
    <section className="block" aria-labelledby={id}>
      <h3 id={id} className="block-title">
        {title}
      </h3>
      {children}
    </section>
  );
}

/** The fixed statement of what the drought indicator does not measure: visible but quiet. */
export function NotMeasured({ text }: { text: string }) {
  return <p className="notmeasured">{text}</p>;
}
