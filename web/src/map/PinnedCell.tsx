import type { CellProps, LoadedPackage, ProductId } from '../types';
import { cellClass, cellValue } from '../domain/cellValues';
import { classLabel } from '../domain/classes';
import { fmtNum, fmtPct } from '../domain/format';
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
        {/* no data keeps the hatch of the map, never a colour that could pass for a class */}
        <span className={cls ? 'swatch' : 'swatch swatch-nodata'} style={cls ? { background: cls.color } : undefined} />
        <span className="num pinned-num">{fmtNum(value, 3) ?? t.common.noData}</span>
        <span className="pinned-class">{cls ? classLabel(cls, classNames, locale) : t.common.noData}</span>
      </p>
      <dl className="pinned-grid">
        <div>
          <dt>{t.cell.lonLat}</dt>
          {/* the same minus sign as every other number on the map */}
          <dd className="num">
            {fmtNum(props.lon, 3)}°, {fmtNum(props.lat, 3)}°
          </dd>
        </div>
        <div>
          <dt>{t.cell.inside}</dt>
          <dd className="num">{fmtPct(props.inside_fraction, 1)}</dd>
        </div>
      </dl>
      <p className="pinned-meta">
        {productText(pkg.catalog, product, locale)}, {formatDateLong(date, locale)}
      </p>
    </section>
  );
}
