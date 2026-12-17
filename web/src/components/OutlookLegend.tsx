import type { OutlookVar } from '../types';
import { TERCILES } from '../types';
import { DEFAULT_BINS, NO_FORECAST, NO_TILT, RAMPS } from '../domain/outlook';
import { InfoTip } from './InfoTip';
import { es } from '../i18n/es';

/** Legend of the seasonal-outlook map: most likely scenario × probability bin, plus "no clear tilt" and "no forecast". */
export function OutlookLegend({ variable }: { variable: OutlookVar }) {
  const bins = DEFAULT_BINS.map((b, i) => (i === DEFAULT_BINS.length - 1 ? `≥${b}` : `${b}`));
  return (
    <div className="maplegend ol-legend" role="group" aria-label={es.outlook.legendTitle(es.outlook[variable])}>
      <div className="maplegend-head">
        <span className="maplegend-title">
          {es.outlook.legendTitle(es.outlook[variable].toLowerCase())}
          <InfoTip id="terciles" />
        </span>
        <span className="maplegend-unit">{es.outlook.legendBins} (%)</span>
      </div>
      <table className="ol-legend-grid">
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{es.outlook.variable}</span>
            </th>
            {bins.map((b) => (
              <th key={b} scope="col" className="num">
                {b}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {TERCILES.map((t) => (
            <tr key={t}>
              <th scope="row">{es.outlook.short[variable][t]}</th>
              {RAMPS[variable][t].map((c, i) => (
                <td key={c}>
                  <span className="ol-chip" style={{ background: c }} aria-label={`${es.outlook.short[variable][t]} ${bins[i]} %`} />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="maplegend-foot">
        <span className="maplegend-nodata">
          <span className="swatch" style={{ background: NO_TILT }} />
          {es.outlook.legendNoTilt}
        </span>
        <span className="maplegend-nodata">
          <span className="swatch" style={{ background: NO_FORECAST }} />
          {es.outlook.legendNoData}
        </span>
      </div>
    </div>
  );
}
