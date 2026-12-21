import { useLayoutEffect, useRef, type KeyboardEvent, type ReactNode, type RefObject } from 'react';
import type { Catalog, ProductId } from '../types';
import { productGlossaryId, productPlain, productTermTagged } from '../domain/products';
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
  /** shown but not choosable (for example a source with no data for the chosen season); the keys skip it */
  disabled?: boolean;
}

export interface SegmentedProps<T extends string> {
  label: string;
  options: readonly SegOption<T>[];
  value: T;
  onChange: (v: T) => void;
  className?: string;
}

/** The option a key moves to in a radio group, from option `i`, skipping disabled ones; null for any other key or when none can be chosen. */
export function nextIndex(key: string, i: number, disabled: readonly boolean[]): number | null {
  const n = disabled.length;
  const free = (j: number): boolean => disabled[j] !== true;
  const step = (from: number, dir: 1 | -1): number | null => {
    for (let k = 1; k <= n; k++) {
      const j = (((from + dir * k) % n) + n) % n;
      if (free(j)) return j;
    }
    return null;
  };
  switch (key) {
    case 'ArrowRight':
    case 'ArrowDown':
      return step(i, 1);
    case 'ArrowLeft':
    case 'ArrowUp':
      return step(i, -1);
    case 'Home':
      return step(-1, 1);
    case 'End':
      return step(n, -1);
    default:
      return null;
  }
}

/**
 * Keeps the sliding pill (.seg-ind) under the checked option: writes that option's box to custom properties on the
 * track, and again whenever the track or an option changes size (fonts, language, layout). The first placement comes
 * before the pill is shown (data-ind="on" a frame later), so it never slides in from the corner. With no checked
 * option the pill hides, and each option shows its own state again.
 */
function useSegIndicator(track: RefObject<HTMLDivElement | null>, index: number, optionsKey: string): void {
  useLayoutEffect(() => {
    const el = track.current;
    if (!el) return undefined;
    let frame = 0;
    const place = (): void => {
      const opt = index < 0 ? undefined : el.querySelectorAll<HTMLElement>(':scope > .seg-opt')[index];
      if (!opt) {
        delete el.dataset.ind;
        return;
      }
      if (opt.offsetWidth === 0) return;
      el.style.setProperty('--seg-x', `${opt.offsetLeft}px`);
      el.style.setProperty('--seg-y', `${opt.offsetTop}px`);
      el.style.setProperty('--seg-w', `${opt.offsetWidth}px`);
      el.style.setProperty('--seg-h', `${opt.offsetHeight}px`);
      if (el.dataset.ind !== 'on' && frame === 0) {
        frame = requestAnimationFrame(() => {
          el.dataset.ind = 'on';
        });
      }
    };
    place();
    if (typeof ResizeObserver === 'undefined') return () => cancelAnimationFrame(frame);
    const ro = new ResizeObserver(place);
    ro.observe(el);
    el.querySelectorAll(':scope > .seg-opt').forEach((o) => ro.observe(o));
    return () => {
      ro.disconnect();
      cancelAnimationFrame(frame);
    };
  }, [track, index, optionsKey]); // a new set of options is new elements to watch; new labels resize the watched ones
}

/**
 * Single-choice control (ARIA radio group): one tab stop, arrow keys move and select, the checked option is
 * the only one in tab order. A pill of light slides to the checked option; it is decoration only (aria-hidden),
 * and each option still carries its own checked state.
 */
export function Segmented<T extends string>({ label, options, value, onChange, className }: SegmentedProps<T>) {
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const track = useRef<HTMLDivElement | null>(null);
  const checked = options.findIndex((o) => o.value === value);
  // the one stop of the Tab key: the chosen option, or the first that can be chosen when that one is disabled
  const stop = checked >= 0 && options[checked]?.disabled !== true ? checked : options.findIndex((o) => o.disabled !== true);
  useSegIndicator(track, checked, options.map((o) => o.value).join('\u0000'));
  const onKey = (e: KeyboardEvent<HTMLDivElement>) => {
    const n = nextIndex(e.key, checked, options.map((o) => o.disabled === true));
    if (n === null) return;
    e.preventDefault();
    const next = options[n];
    if (next) {
      onChange(next.value);
      refs.current[n]?.focus();
    }
  };
  return (
    <div
      ref={track}
      className={className ? `seg ${className}` : 'seg'}
      role="radiogroup"
      aria-label={label}
      onKeyDown={onKey}
    >
      {options.map((o, i) => (
        <button
          key={o.value}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={i === stop ? 0 : -1}
          className="seg-opt"
          title={o.title}
          disabled={o.disabled}
          onClick={() => onChange(o.value)}
        >
          <span className="seg-main">{o.label}</span>
          {o.sub && <span className="seg-sub">{o.sub}</span>}
        </button>
      ))}
      <span className="seg-ind" aria-hidden="true" />
    </div>
  );
}
