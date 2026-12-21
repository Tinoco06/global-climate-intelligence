import { useState, type CSSProperties, type ReactNode } from 'react';
import type { Legend, LoadedPackage, OutlookVar, ProductId } from '../types';
import { TERCILES } from '../types';
import { cellClass, cellValue } from '../domain/cellValues';
import { classLabel } from '../domain/classes';
import { productOf } from '../domain/dates';
import { DEFAULT_BINS, NO_TILT, RAMPS } from '../domain/outlook';
import { productTermTagged } from '../domain/products';
import { rampCss, rampStops } from '../domain/spiRamp';
import { cellSizeKm, fmtNum } from '../domain/format';
import { InfoTip } from '../components/InfoTip';
import { useI18n, useT } from '../i18n';
import { useHover, type HoverStore } from './hover';
import { edgeLabeled, edgePosition, valuePosition } from './legendScale';
import type { MapOptions, RenderMode } from './options';
import { COMPARE_SIDES, productOn, type MapView } from './types';

interface SpiLegendProps {
  pkg: LoadedPackage;
  view: MapView;
  options: MapOptions;
  hover: HoverStore;
}

const percent = (x: number) => `${(x * 100).toFixed(2)}%`;

/**
 * Legend of the drought indicator. The bar follows the view: one continuous ramp along the value axis when the colours
 * are interpolated, the seven classes of the catalog when every cell keeps its own. The class edges slide from one
 * to the other, and a mark shows where the cell under the pointer stands. Compact on purpose: the seven classes, what
 * each drawing changes and the unit wait in the disclosure.
 */
export function SpiLegend({ pkg, view, options, hover }: SpiLegendProps) {
  const t = useT();
  const { legend } = pkg.catalog;
  const products = view.mode === 'compare' ? [COMPARE_SIDES.left, COMPARE_SIDES.right] : [view.product];
  return (
    <section className="legend" aria-label={`${t.mapLegend.title}. ${t.mapLegend.unit}`} data-avoid="right" data-render={options.render}>
      <div className="legend-head">
        <p className="legend-title">
          {t.mapLegend.title}
          <InfoTip id="spi3" />
        </p>
        {/* the key restarts the entrance when the source changes: the new name is never mistaken for the old one */}
        <ul className="legend-sources" key={products.join()}>
          {products.map((p) => (
            <SourceLine key={p} pkg={pkg} product={p} />
          ))}
        </ul>
      </div>
      <Scale legend={legend} render={options.render} mark={<ValueMark pkg={pkg} view={view} hover={hover} render={options.render} />} />
      <div className="legend-row">
        <Key label={t.mapLegend.noData} />
      </div>
      <LegendMore legend={legend} />
    </section>
  );
}

function SourceLine({ pkg, product }: { pkg: LoadedPackage; product: ProductId }) {
  const t = useT();
  const { resolution_deg } = productOf(pkg.catalog, product).grid;
  return (
    <li>
      <span className="legend-term">{productTermTagged(pkg.catalog, product)}</span> {t.mapLegend.cells(resolution_deg, cellSizeKm(resolution_deg))}
    </li>
  );
}

/** A swatch and its words, for what is not on the scale: no data (hatched, as on the map) or a flat colour. */
function Key({ label, color }: { label: string; color?: string }) {
  return (
    <span className="legend-nodata">
      <span className={color ? 'swatch' : 'swatch swatch-nodata'} style={color ? { background: color } : undefined} />
      {label}
    </span>
  );
}

/** The bar, its class edges and the three groups in plain words. Each class can be pointed at or focused. */
function Scale({ legend, render, mark }: { legend: Legend; render: RenderMode; mark: ReactNode }) {
  const { classNames, locale } = useI18n();
  const [active, setActive] = useState<string | null>(null);
  const last = legend.classes.length - 1;
  const span = (i: number) => {
    const from = i === 0 ? 0 : edgePosition(legend, i - 1, render);
    const to = i === last ? 1 : edgePosition(legend, i, render);
    return { left: percent(from), width: percent(to - from) };
  };
  const leave = (id: string) => setActive((a) => (a === id ? null : a));
  return (
    <div className="legend-scale">
      {mark}
      <div className="legend-bar" role="list">
        <span className="legend-ramp" style={{ background: rampCss(rampStops(legend)) }} aria-hidden="true" />
        {legend.classes.map((c, i) => (
          <span
            key={c.id}
            role="listitem"
            tabIndex={0}
            className={active === c.id ? 'legend-seg on' : 'legend-seg'}
            data-end={i === 0 ? 'first' : i === last ? 'last' : undefined}
            style={{ ...span(i), '--seg': c.color } as CSSProperties}
            aria-label={classLabel(c, classNames, locale)}
            onMouseEnter={() => setActive(c.id)}
            onMouseLeave={() => leave(c.id)}
            onFocus={() => setActive(c.id)}
            onBlur={() => leave(c.id)}
          />
        ))}
        {legend.classes.slice(0, -1).map((c, i) => (
          <span key={c.id} className="legend-notch" style={{ left: percent(edgePosition(legend, i, render)) }} aria-hidden="true" />
        ))}
      </div>
      <Ticks legend={legend} render={render} />
      <Groups active={legend.classes.find((c) => c.id === active)} />
    </div>
  );
}

/** The three groups in plain words, or the class pointed at: one line for both, so the legend never changes height. */
function Groups({ active }: { active: Legend['classes'][number] | undefined }) {
  const { t, classNames, locale } = useI18n();
  return (
    <div className="legend-groups" aria-hidden="true">
      {active ? (
        <span className="legend-active">{classLabel(active, classNames, locale)}</span>
      ) : (
        <>
          <span>{t.mapLegend.drier}</span>
          <span>{t.mapLegend.normal}</span>
          <span>{t.mapLegend.wetter}</span>
        </>
      )}
    </div>
  );
}

/** The numbers under the class edges: all of them between equal segments, the whole values along the value axis. */
function Ticks({ legend, render }: { legend: Legend; render: RenderMode }) {
  return (
    <div className="legend-ticks" aria-hidden="true">
      {legend.classes.slice(0, -1).map((c, i) => (
        <span
          key={c.id}
          className="legend-tick num"
          data-off={edgeLabeled(legend, i, render) ? undefined : ''}
          style={{ left: percent(edgePosition(legend, i, render)) }}
        >
          {c.max === null ? '' : fmtNum(c.max, Number.isInteger(c.max) ? 0 : 1)}
        </span>
      ))}
    </div>
  );
}

/** Where the cell under the pointer stands on the scale: its published value, never the interpolated colour. */
function ValueMark({ pkg, view, hover, render }: { pkg: LoadedPackage; view: MapView; hover: HoverStore; render: RenderMode }) {
  const target = useHover(hover);
  const product = target && productOn(view, target.side);
  const { legend } = pkg.catalog;
  const value = target?.cell != null && product ? cellValue(pkg, product, view.date, target.cell) : null;
  const cls = target?.cell != null && product ? cellClass(pkg, product, view.date, target.cell) : null;
  const on = value !== null && cls !== null;
  const at = on ? valuePosition(legend, value, legend.classes.indexOf(cls), render) : 0.5;
  return <span className="legend-mark" data-on={on ? '' : undefined} style={{ left: percent(at) }} aria-hidden="true" />;
}

/** The seven classes with their intervals, what each drawing of the map changes, the unit and the interval rule. */
function LegendMore({ legend }: { legend: Legend }) {
  const { t, classNames, locale } = useI18n();
  return (
    <details className="disclosure legend-more">
      <summary>{t.mapLegend.details}</summary>
      <div className="legend-more-body">
        <ul className="legend-list">
          {legend.classes.map((c) => (
            <li key={c.id}>
              <span className="swatch" style={{ background: c.color }} />
              {classLabel(c, classNames, locale)}
            </li>
          ))}
        </ul>
        <dl className="legend-modes">
          <div>
            <dt>{t.mapLegend.smooth}</dt>
            <dd>{t.mapLegend.smoothNote}</dd>
          </div>
          <div>
            <dt>{t.mapLegend.native}</dt>
            <dd>{t.mapLegend.nativeNote}</dd>
          </div>
        </dl>
        <p className="legend-fine">
          {t.mapLegend.unit}. {t.mapLegend.unitTech}
        </p>
        <p className="legend-fine" lang="es">
          {t.mapLegend.convention}: {legend.interval_convention}
        </p>
      </div>
    </details>
  );
}

/** Legend of the seasonal-outlook map: most likely scenario × probability bin, plus no clear tilt and no forecast. */
export function OutlookLegend({ variable }: { variable: OutlookVar }) {
  const t = useT();
  const bins = DEFAULT_BINS.map((b, i) => (i === DEFAULT_BINS.length - 1 ? `≥${b}` : `${b}`));
  const name = t.outlook[variable].toLowerCase();
  return (
    <section className="legend legend-ol" aria-label={t.outlook.legendTitle(name)} data-avoid="right">
      <div className="legend-head">
        <p className="legend-title">
          {t.outlook.legendTitle(name)}
          <InfoTip id="terciles" />
        </p>
        <p className="legend-unit">{t.outlook.legendBins} (%)</p>
      </div>
      <table className="legend-grid">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{t.outlook.variable}</span>
            </th>
            {bins.map((b) => (
              <th key={b} scope="col" className="num">
                {b}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TERCILES.map((k) => (
            <tr key={k}>
              <th scope="row">{t.outlook.short[variable][k]}</th>
              {RAMPS[variable][k].map((c, i) => (
                <td key={c}>
                  <span className="legend-chip" style={{ background: c }} role="img" aria-label={`${t.outlook.short[variable][k]} ${bins[i]} %`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="legend-row">
        <Key label={t.outlook.legendNoTilt} color={NO_TILT} />
        <Key label={t.outlook.legendNoData} />
      </div>
    </section>
  );
}
