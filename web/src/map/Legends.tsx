import { useState } from 'react';
import type { Legend, OutlookVar } from '../types';
import { TERCILES } from '../types';
import { classLabel } from '../domain/classes';
import { DEFAULT_BINS, NO_FORECAST, NO_TILT, RAMPS } from '../domain/outlook';
import { fmtNum } from '../domain/format';
import { InfoTip } from '../components/InfoTip';
import { useI18n } from '../i18n';

/**
 * Diverging drought-indicator legend: the seven catalog classes in order, their edges as ticks, the three groups
 * in plain words, a readout of the class under the pointer or focus, and every class with the interval
 * convention on demand.
 */
export function SpiLegend({ legend }: { legend: Legend }) {
  const { t, classNames, locale } = useI18n();
  const [active, setActive] = useState<string | null>(null);
  const n = legend.classes.length;
  const edges = legend.classes.slice(0, -1).map((c) => c.max);
  const activeClass = legend.classes.find((c) => c.id === active);
  return (
    <section className="legend" aria-label={`${t.mapLegend.title}. ${t.mapLegend.unit}`} data-avoid="right">
      <div className="legend-head">
        <p className="legend-title">
          {t.mapLegend.title}
          <InfoTip id="spi3" />
        </p>
        <p className="legend-unit">{t.mapLegend.unit}</p>
      </div>
      <div className="legend-bar" role="list">
        {legend.classes.map((c) => (
          <span
            key={c.id}
            role="listitem"
            tabIndex={0}
            className={active === c.id ? 'legend-seg on' : 'legend-seg'}
            style={{ background: c.color }}
            aria-label={classLabel(c, classNames, locale)}
            onMouseEnter={() => setActive(c.id)}
            onMouseLeave={() => setActive((a) => (a === c.id ? null : a))}
            onFocus={() => setActive(c.id)}
            onBlur={() => setActive((a) => (a === c.id ? null : a))}
          />
        ))}
      </div>
      <div className="legend-ticks" aria-hidden="true">
        {edges.map((e, i) => (
          <span key={i} className="legend-tick num" style={{ left: `${((i + 1) / n) * 100}%` }}>
            {e === null ? '' : fmtNum(e, Number.isInteger(e) ? 0 : 1)}
          </span>
        ))}
      </div>
      <div className="legend-groups" aria-hidden="true">
        <span>{t.mapLegend.drier}</span>
        <span>{t.mapLegend.normal}</span>
        <span>{t.mapLegend.wetter}</span>
      </div>
      <p className="legend-readout" aria-hidden="true">
        {activeClass ? (
          <>
            <span className="swatch" style={{ background: activeClass.color }} />
            {classLabel(activeClass, classNames, locale)}
          </>
        ) : (
          <span className="faint">{t.mapLegend.hoverHint}</span>
        )}
      </p>
      <div className="legend-foot">
        <span className="legend-nodata">
          <span className="swatch" style={{ background: legend.no_data_color }} />
          {t.mapLegend.noData}
        </span>
        <details className="disclosure legend-more">
          <summary>{t.mapLegend.details}</summary>
          <ul className="legend-list">
            {legend.classes.map((c) => (
              <li key={c.id}>
                <span className="swatch" style={{ background: c.color }} />
                {classLabel(c, classNames, locale)}
              </li>
            ))}
          </ul>
          <p className="legend-fine">{t.mapLegend.unitTech}</p>
          <p className="legend-fine" lang="es">
            {t.mapLegend.convention}: {legend.interval_convention}
          </p>
        </details>
      </div>
    </section>
  );
}

/** Legend of the seasonal-outlook map: most likely scenario × probability bin, plus no clear tilt and no forecast. */
export function OutlookLegend({ variable }: { variable: OutlookVar }) {
  const { t } = useI18n();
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
      <div className="legend-foot">
        <span className="legend-nodata">
          <span className="swatch" style={{ background: NO_TILT }} />
          {t.outlook.legendNoTilt}
        </span>
        <span className="legend-nodata">
          <span className="swatch" style={{ background: NO_FORECAST }} />
          {t.outlook.legendNoData}
        </span>
      </div>
    </section>
  );
}
