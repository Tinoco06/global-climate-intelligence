import type { LoadedPackage, ProductId } from '../types';
import { PRODUCT_IDS } from '../types';
import type { Selection } from '../state';
import { formatDateLong, isLastDate, productDates, stepDate } from '../domain/dates';
import { productGlossaryId, productPlain, productTechnical, productTermTagged } from '../domain/products';
import { InfoTip } from './InfoTip';
import { es } from '../i18n/es';

interface Props {
  pkg: LoadedPackage;
  sel: Selection;
  notice: string | null;
  onProduct: (p: ProductId) => void;
  onDate: (d: string) => void;
  onRegion: (r: string) => void;
}

/** Second level: the selection that drives the map and every panel. */
export function Controls({ pkg, sel, notice, onProduct, onDate, onRegion }: Props) {
  const catalog = pkg.catalog;
  const dates = productDates(catalog, sel.product);
  const idx = dates.indexOf(sel.date);
  const latest = isLastDate(dates, sel.date);
  return (
    <div className="controls" role="group" aria-label={es.controls.aria}>
      <div className="ctl" role="radiogroup" aria-labelledby="lbl-product">
        <span className="ctl-label">
          <span id="lbl-product">{es.controls.product}</span>
          <InfoTip id={productGlossaryId(sel.product)} />
        </span>
        <div className="segmented">
          {PRODUCT_IDS.map((p) => (
            <label key={p} className={sel.product === p ? 'seg on' : 'seg'} title={productTechnical(catalog, p)}>
              <input type="radio" name="product" value={p} checked={sel.product === p} onChange={() => onProduct(p)} />
              <span className="seg-main">{productPlain(p)}</span>
              <span className="seg-term">{productTermTagged(catalog, p)}</span>
            </label>
          ))}
        </div>
      </div>

      <div className="ctl">
        <label htmlFor="date-select" className="ctl-label">
          {es.controls.date}
        </label>
        <div className="datebox">
          <button
            type="button"
            className="btn btn-icon"
            aria-label={es.controls.prevDate}
            title={es.controls.prevDate}
            disabled={idx <= 0}
            onClick={() => onDate(stepDate(dates, sel.date, -1))}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="M10 3 5 8l5 5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
          <select id="date-select" value={sel.date} onChange={(e) => onDate(e.target.value)}>
            {dates.map((d, i) => (
              <option key={d} value={d}>
                {formatDateLong(d)}
                {i === dates.length - 1 ? ` (${es.controls.latestShort})` : ''}
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn btn-icon"
            aria-label={es.controls.nextDate}
            title={es.controls.nextDate}
            disabled={idx < 0 || idx >= dates.length - 1}
            onClick={() => onDate(stepDate(dates, sel.date, 1))}
          >
            <svg viewBox="0 0 16 16" aria-hidden="true">
              <path d="m6 3 5 5-5 5" fill="none" stroke="currentColor" strokeWidth="1.8" />
            </svg>
          </button>
          {latest ? (
            <span className="latest-flag">{es.controls.latestAvailable}</span>
          ) : (
            <button type="button" className="btn btn-quiet" onClick={() => onDate(dates[dates.length - 1] ?? sel.date)}>
              {es.controls.goLatest}
            </button>
          )}
        </div>
      </div>

      <div className="ctl ctl-region">
        <label htmlFor="region-select" className="ctl-label">
          {es.controls.region}
        </label>
        <select id="region-select" value={sel.region} onChange={(e) => onRegion(e.target.value)}>
          {catalog.regions.map((r) => (
            <option key={r.id} value={r.id}>
              {r.level === 'country' ? `${r.name} (${es.controls.country})` : r.name}
              {r.demo ? ` (${es.controls.demoCase})` : ''}
            </option>
          ))}
        </select>
      </div>
      {notice && (
        <p className="controls-notice" role="status">
          {notice}
        </p>
      )}
    </div>
  );
}
