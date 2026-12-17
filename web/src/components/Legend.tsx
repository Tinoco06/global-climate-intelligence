import { useState } from 'react';
import type { Legend as LegendT } from '../types';
import { classLabel } from '../domain/classes';
import { InfoTip } from './InfoTip';
import { es } from '../i18n/es';

/**
 * Diverging drought-indicator legend shown over the map: seven equal class segments in order, the class edges
 * as ticks under the segment boundaries, and the three groups named in plain words under the bar. Each segment
 * names its class on hover or keyboard focus; the details list gives every class and the interval convention.
 */
export function Legend({ legend }: { legend: LegendT }) {
  const n = legend.classes.length;
  const edges = legend.classes.slice(0, -1).map((c) => c.max);
  const [active, setActive] = useState<string | null>(null);
  const activeClass = legend.classes.find((c) => c.id === active);
  return (
    <div className="maplegend" role="group" aria-label={`${es.mapLegend.title}. ${es.mapLegend.unit}`}>
      <div className="maplegend-head">
        <span className="maplegend-title">
          {es.mapLegend.title}
          <InfoTip id="spi3" />
        </span>
        <span className="maplegend-unit">{es.mapLegend.unit}</span>
      </div>
      <div className="maplegend-bar" role="list">
        {legend.classes.map((c) => (
          <span
            key={c.id}
            role="listitem"
            tabIndex={0}
            className={active === c.id ? 'maplegend-seg on' : 'maplegend-seg'}
            style={{ background: c.color }}
            title={classLabel(c)}
            aria-label={classLabel(c)}
            onMouseEnter={() => setActive(c.id)}
            onMouseLeave={() => setActive((a) => (a === c.id ? null : a))}
            onFocus={() => setActive(c.id)}
            onBlur={() => setActive((a) => (a === c.id ? null : a))}
          />
        ))}
      </div>
      <div className="maplegend-ticks" aria-hidden="true">
        {edges.map((e, i) => (
          <span key={i} className="maplegend-tick" style={{ left: `${((i + 1) / n) * 100}%` }}>
            {e === null ? '' : e.toString().replace('-', '−')}
          </span>
        ))}
      </div>
      <div className="maplegend-groups" aria-hidden="true">
        <span>{es.mapLegend.drier}</span>
        <span>{es.mapLegend.normal}</span>
        <span>{es.mapLegend.wetter}</span>
      </div>
      <div className="maplegend-readout" aria-hidden="true">
        {activeClass ? (
          <>
            <span className="swatch" style={{ background: activeClass.color }} />
            {classLabel(activeClass)}
          </>
        ) : (
          <span className="muted">{es.mapLegend.hoverHint}</span>
        )}
      </div>
      <div className="maplegend-foot">
        <span className="maplegend-nodata">
          <span className="swatch swatch-nodata" style={{ background: legend.no_data_color }} />
          {es.mapLegend.noData}
        </span>
        <details className="maplegend-conv">
          <summary>{es.mapLegend.details}</summary>
          <ul className="maplegend-list">
            {legend.classes.map((c) => (
              <li key={c.id}>
                <span className="swatch" style={{ background: c.color }} />
                {classLabel(c)}
              </li>
            ))}
          </ul>
          <p>{es.mapLegend.unitTech}</p>
          <p>
            {es.mapLegend.convention}: {legend.interval_convention}
          </p>
        </details>
      </div>
    </div>
  );
}
