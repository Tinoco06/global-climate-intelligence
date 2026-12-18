import { useRef, type KeyboardEvent, type ReactNode } from 'react';
import type { Catalog, Legend, ProductId } from '../types';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { productGlossaryId, productPlain, productTermTagged } from '../domain/products';
import { fmtNum } from '../domain/format';
import type { GlossaryId } from '../i18n/glossary';
import { useI18n, useT } from '../i18n';
import { InfoTip } from './InfoTip';

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' | 'forecast' }) {
  return (
    <p className={`note note-${tone}`} role={tone === 'warn' ? 'note' : undefined}>
      <span>{children}</span>
    </p>
  );
}

export function CoarseWarning() {
  const t = useT();
  return (
    <Note tone="warn">
      {t.common.coarseWarning} <InfoTip id="cells" />
    </Note>
  );
}

/**
 * A plain label followed by its InfoTip. The InfoTip stays on the line of the label's last word: a lone "?"
 * wrapped onto a line of its own reads as a stray mark. `.labeled` is a flex container, so a string label is
 * kept in one inner span: one flex item, inside which the text wraps normally and the last word holds the tip.
 */
export function Labeled({ text, tip, vars }: { text: ReactNode; tip: GlossaryId; vars?: Record<string, string> }) {
  if (typeof text !== 'string') {
    return (
      <span className="labeled">
        {text}
        <InfoTip id={tip} vars={vars} />
      </span>
    );
  }
  const cut = text.trimEnd().lastIndexOf(' ') + 1;
  return (
    <span className="labeled">
      <span>
        {text.slice(0, cut)}
        <span className="nowrap">
          {text.slice(cut).trimEnd()}
          <InfoTip id={tip} vars={vars} />
        </span>
      </span>
    </span>
  );
}

/**
 * A data product: plain name first, technical name second and smaller. The synthetic marker of the catalog
 * short name stays visible when present; the full catalog short name is the tooltip.
 */
export function ProductName({ catalog, id, tip = false }: { catalog: Catalog; id: ProductId; tip?: boolean }) {
  const { locale } = useI18n();
  const short = catalog.products.find((p) => p.id === id)?.short_name;
  return (
    <span className="pname" title={short}>
      <span className="pname-plain">{productPlain(id, locale)}</span>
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
  const { t, classNames, locale } = useI18n();
  const text = fmtNum(value);
  if (text === null) {
    return (
      <span className="valclass">
        <Swatch color={legend.no_data_color} />
        <span className="muted">{t.common.noData}</span>
      </span>
    );
  }
  const cls = classOf(value, legend);
  return (
    <span className="valclass">
      <Swatch color={cls?.color ?? legend.no_data_color} />
      <span className="num valclass-v">{text}</span>
      <span className="muted small">{cls ? classLabel(cls, classNames, locale) : ''}</span>
    </span>
  );
}

export function Tag({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'demo' | 'warn' }) {
  return <span className={`tag tag-${tone}`}>{children}</span>;
}

/** A titled block of the analysis panel. */
export function Section({
  title,
  children,
  id,
  aside,
}: {
  title: ReactNode;
  children: ReactNode;
  id: string;
  aside?: ReactNode;
}) {
  return (
    <section className="psec" aria-labelledby={id}>
      <div className="psec-head">
        <h3 id={id} className="psec-title">
          {title}
        </h3>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** The fixed statement of what the drought indicator does not measure: visible but quiet. */
export function NotMeasured() {
  const { notMeasured } = useI18n();
  return <p className="notmeasured">{notMeasured}</p>;
}

/**
 * What the regional average is and what it hides. A secondary explanation, so it waits behind a disclosure;
 * the same caveat is in the InfoTip of the average's label.
 */
export function MeanNote() {
  const t = useT();
  return (
    <details className="disclosure">
      <summary>{t.common.meanSummary}</summary>
      <p className="fineprint">{t.stats.meanNote}</p>
    </details>
  );
}

export type KVRow = readonly [label: string, value: ReactNode, tip?: GlossaryId];

/** Label and value pairs. `numeric`: key figures, set in a right-aligned column of tabular numerals. */
export function KV({ rows, numeric = false }: { rows: readonly KVRow[]; numeric?: boolean }) {
  return (
    <dl className={numeric ? 'kv kv-num' : 'kv'}>
      {rows.map(([k, v, tip]) => (
        <div key={k}>
          <dt>{tip ? <Labeled text={k} tip={tip} /> : k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export interface SegOption<T extends string> {
  value: T;
  label: ReactNode;
  sub?: ReactNode;
  title?: string;
}

/**
 * Single-choice control (ARIA radio group): one tab stop, arrow keys move and select, the checked option is
 * the only one in tab order.
 */
export function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
  className,
}: {
  label: string;
  options: readonly SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const i = options.findIndex((o) => o.value === value);
    let n = i;
    if (e.key === 'ArrowRight' || e.key === 'ArrowDown') n = (i + 1) % options.length;
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowUp') n = (i - 1 + options.length) % options.length;
    else if (e.key === 'Home') n = 0;
    else if (e.key === 'End') n = options.length - 1;
    else return;
    e.preventDefault();
    const next = options[n];
    if (next) {
      onChange(next.value);
      refs.current[n]?.focus();
    }
  };
  return (
    <div className={className ? `seg ${className}` : 'seg'} role="radiogroup" aria-label={label} onKeyDown={onKey}>
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === value ? 0 : -1}
          className="seg-opt"
          title={o.title}
          onClick={() => onChange(o.value)}
        >
          <span className="seg-main">{o.label}</span>
          {o.sub && <span className="seg-sub">{o.sub}</span>}
        </button>
      ))}
    </div>
  );
}
