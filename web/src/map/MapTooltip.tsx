import type { LoadedPackage, ProductId, TercileProbs } from '../types';
import { recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { cellClass, cellValue, regionName } from '../domain/cellValues';
import { fileKey, mostLikely } from '../domain/outlook';
import { peakDeficit } from '../domain/timeline';
import { fmtNum, fmtPct } from '../domain/format';
import { formatDateLong, formatSeason } from '../domain/dates';
import { productText } from '../domain/products';
import { useI18n } from '../i18n';
import type { MapMode, OutlookChoice } from './MapStage';

export interface Hover {
  x: number;
  y: number;
  dept: string | null;
  /** drought-indicator cell, or outlook cell in the outlook view */
  cell: number | null;
  /** side of the compare divider the pointer is on */
  side: 'left' | 'right';
}

interface Props {
  pkg: LoadedPackage;
  mode: MapMode;
  product: ProductId;
  date: string;
  outlook: OutlookChoice;
  hover: Hover;
  width: number;
  height: number;
}

const W = 300;

/**
 * Pointer tooltip: the department, its average and class, the share in deficit, the cell under the pointer,
 * the observation period, the source, and the widest deficit of the year for comparison. Hover only: the same
 * facts are in the panel and in the department names' accessible text.
 */
export function MapTooltip({ pkg, mode, product, date, outlook, hover, width, height }: Props) {
  const { t } = useI18n();
  const flipX = hover.x > width - W - 24;
  const flipY = hover.y > height - 220;
  const style = {
    transform: `translate(${hover.x + (flipX ? -16 : 16)}px, ${hover.y + (flipY ? -16 : 16)}px) translate(${flipX ? '-100%' : '0'}, ${flipY ? '-100%' : '0'})`,
  };
  return (
    <div className="maptip" style={style} aria-hidden="true">
      <p className="maptip-place">{hover.dept ? regionName(pkg, hover.dept) : t.tooltip.outside}</p>
      {mode === 'outlook' ? (
        <OutlookTip pkg={pkg} outlook={outlook} hover={hover} />
      ) : (
        <SpiTip pkg={pkg} product={product} date={date} hover={hover} />
      )}
      {hover.dept && <p className="maptip-hint">{t.tooltip.clickHint}</p>}
    </div>
  );
}

function SpiTip({ pkg, product, date, hover }: { pkg: LoadedPackage; product: ProductId; date: string; hover: Hover }) {
  const { t, classNames, locale } = useI18n();
  const legend = pkg.catalog.legend;
  const rec = hover.dept ? recordAt(pkg.stats[product], hover.dept, date).record : null;
  const cls = classOf(rec?.mean ?? null, legend);
  const share = fmtPct(rec?.share_le_minus1 ?? null, 0);
  const peak = hover.dept ? peakDeficit(pkg.stats[product], hover.dept) : null;
  const cv = hover.cell === null ? null : cellValue(pkg, product, date, hover.cell);
  const cc = hover.cell === null ? null : cellClass(pkg, product, date, hover.cell);
  return (
    <>
      {hover.dept && (
        <div className="maptip-main">
          <span className="maptip-label">{t.tooltip.deptMean}</span>
          <span className="maptip-value">
            <span className="swatch" style={{ background: cls?.color ?? legend.no_data_color }} />
            <span className="num maptip-num">{fmtNum(rec?.mean ?? null) ?? t.common.noData}</span>
            <span className="maptip-class">{cls ? classLabel(cls, classNames, locale) : ''}</span>
          </span>
          {share && <span className="maptip-line">{t.tooltip.shareDry(share)}</span>}
        </div>
      )}
      {hover.cell !== null && (
        <div className="maptip-cell">
          <span className="maptip-label">{t.tooltip.cell}</span>
          <span className="maptip-value">
            <span className="swatch" style={{ background: cc?.color ?? legend.no_data_color }} />
            <span className="num">{fmtNum(cv, 3) ?? t.common.noData}</span>
            <span className="maptip-class">{cc ? classLabel(cc, classNames, locale) : t.common.noData}</span>
          </span>
        </div>
      )}
      <p className="maptip-meta">{t.tooltip.period(formatDateLong(date, locale))}</p>
      <p className="maptip-meta">{productText(pkg.catalog, product, locale)}</p>
      {peak && <p className="maptip-meta">{t.timeline.peak(fmtPct(peak.share, 0) ?? '', formatDateLong(peak.date, locale))}</p>}
    </>
  );
}

function OutlookTip({ pkg, outlook, hover }: { pkg: LoadedPackage; outlook: OutlookChoice; hover: Hover }) {
  const { t, locale } = useI18n();
  const valid = pkg.catalog.outlook.valid;
  const file = pkg.outlook?.files[fileKey(outlook.source, outlook.variable)];
  const cell = hover.cell === null ? undefined : file?.cells.find((c) => c.id === hover.cell);
  const dept = hover.dept ? file?.regions[hover.dept] : undefined;
  const p = (v: number | null | undefined) => (v === null || v === undefined ? '—' : `${Math.round(v)} %`);
  const line = (probs: TercileProbs | undefined) => {
    const ml = mostLikely(probs);
    if (!probs || ml.prob === null) return t.outlook.noForecast;
    return ml.scenario ? t.outlook.mostLikely(t.outlook.scenarioWord[outlook.variable][ml.scenario], p(ml.prob)) : t.outlook.noTilt;
  };
  return (
    <>
      <span className="chip chip-forecast maptip-chip">{t.situation.forecast}</span>
      {dept && (
        <div className="maptip-main">
          <span className="maptip-label">{t.tooltip.deptMean}</span>
          <span className="maptip-line">{line(dept)}</span>
          <span className="maptip-meta">{t.outlook.tipProbs(p(dept.below), p(dept.normal), p(dept.above))}</span>
        </div>
      )}
      {cell && (
        <div className="maptip-cell">
          <span className="maptip-label">{t.tooltip.forecastCell}</span>
          <span className="maptip-line">{line(cell)}</span>
          <span className="maptip-meta">{t.outlook.tipProbs(p(cell.below), p(cell.normal), p(cell.above))}</span>
        </div>
      )}
      <p className="maptip-meta">
        {t.outlook.sourceShort[outlook.source]}, {t.outlook[outlook.variable].toLowerCase()}{valid ? `, ${formatSeason(valid.from, valid.to, locale)}` : ''}
      </p>
    </>
  );
}
