import type { CellProps, LoadedPackage, ProductId } from '../types';
import { cellClass, cellValue } from '../domain/cellValues';
import { classLabel } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { formatDateLong } from '../domain/dates';
import { productText } from '../domain/products';
import { Icon } from '../components/Icon';
import { useI18n } from '../i18n';

interface Props {
  pkg: LoadedPackage;
  product: ProductId;
  date: string;
  cellId: number;
  onClose: () => void;
}

/** A cell fixed by a click: its engine value and class, its position and how much of it lies in Honduras. */
export function PinnedCell({ pkg, product, date, cellId, onClose }: Props) {
  const { t, classNames, locale } = useI18n();
  const props: CellProps | undefined = pkg.cells[product].features[cellId]?.properties;
  if (!props) return null;
  const value = cellValue(pkg, product, date, cellId);
  const cls = cellClass(pkg, product, date, cellId);
  return (
    <section className="pinned" aria-label={t.pinned.title} aria-live="polite" data-avoid="left">
      <div className="pinned-head">
        <p className="pinned-title">
          <Icon name="pin" className="icon icon-sm" />
          {t.pinned.title}
        </p>
        <button type="button" className="icon-btn pinned-close" aria-label={t.pinned.close} title={t.pinned.close} onClick={onClose}>
          <Icon name="close" className="icon icon-sm" />
        </button>
      </div>
      <p className="pinned-value">
        <span className="swatch" style={{ background: cls?.color ?? pkg.catalog.legend.no_data_color }} />
        <span className="num pinned-num">{fmtNum(value, 3) ?? t.common.noData}</span>
        <span className="pinned-class">{cls ? classLabel(cls, classNames, locale) : t.common.noData}</span>
      </p>
      <dl className="pinned-grid">
        <div>
          <dt>{t.cell.lonLat}</dt>
          <dd className="num">
            {props.lon.toFixed(3)}°, {props.lat.toFixed(3)}°
          </dd>
        </div>
        <div>
          <dt>{t.cell.inside}</dt>
          <dd className="num">{(props.inside_fraction * 100).toFixed(1)} %</dd>
        </div>
      </dl>
      <p className="pinned-meta">
        {productText(pkg.catalog, product, locale)}, {formatDateLong(date, locale)}
      </p>
    </section>
  );
}
