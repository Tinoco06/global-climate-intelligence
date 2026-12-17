import type { CellProps, LegendClass, LoadedPackage, ProductId } from '../types';
import { fmtNum } from '../domain/format';
import { classLabel } from '../domain/classes';
import { es } from '../i18n/es';

/** Display value of a cell (rounded to 0.001 by the engine); null = no data. */
export function cellValue(pkg: LoadedPackage, product: ProductId, date: string, cellId: number): number | null {
  const v = pkg.values[product];
  const di = v.dates.indexOf(date);
  if (di < 0) return null;
  return v.values[di]?.[cellId] ?? null;
}

/** Legend class of a cell as computed by the engine from the UNROUNDED value; null = no data. */
export function cellClass(pkg: LoadedPackage, product: ProductId, date: string, cellId: number): LegendClass | null {
  const v = pkg.values[product];
  const di = v.dates.indexOf(date);
  const k = di < 0 ? null : (v.classes[di]?.[cellId] ?? null);
  return k === null ? null : (pkg.catalog.legend.classes[k] ?? null);
}

/** Plain class name with the interval kept visible, e.g. "Déficit moderado (−1.5 a −1)". */
export function classText(_pkg: LoadedPackage, cls: LegendClass | null): string {
  if (!cls) return es.common.noData;
  return classLabel(cls);
}

interface Props {
  pkg: LoadedPackage;
  product: ProductId;
  date: string;
  cellId: number;
  onClose: () => void;
}

/** A cell fixed by a click: value, class and position, shown over the map. */
export function PinnedCell({ pkg, product, date, cellId, onClose }: Props) {
  const props: CellProps | undefined = pkg.cells[product].features[cellId]?.properties;
  if (!props) return null;
  const value = cellValue(pkg, product, date, cellId);
  const cls = cellClass(pkg, product, date, cellId);
  const text = fmtNum(value, 3);
  return (
    <div className="pinned" aria-live="polite">
      <div className="pinned-head">
        <span className="pinned-title">{es.pinned.title}</span>
        <button type="button" className="btn-close" aria-label={es.pinned.close} title={es.pinned.close} onClick={onClose}>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.8" />
          </svg>
        </button>
      </div>
      <div className="pinned-value">
        <span className="swatch" style={{ background: cls?.color ?? pkg.catalog.legend.no_data_color }} />
        <span className="num">{text ?? es.common.noData}</span>
        <span className="pinned-unit">{es.tooltip.spi}</span>
      </div>
      <p className="pinned-class">{classText(pkg, cls)}</p>
      <dl className="pinned-grid">
        <div>
          <dt>{es.cell.lonLat}</dt>
          <dd className="num">
            {props.lon.toFixed(3)}°, {props.lat.toFixed(3)}°
          </dd>
        </div>
        <div>
          <dt>{es.cell.inside}</dt>
          <dd className="num">{(props.inside_fraction * 100).toFixed(1)} %</dd>
        </div>
      </dl>
    </div>
  );
}
