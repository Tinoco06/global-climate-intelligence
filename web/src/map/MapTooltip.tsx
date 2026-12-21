import { useRef, useState } from 'react';
import type { LoadedPackage, ProductId, TercileProbs } from '../types';
import { recordAt } from '../domain/stats';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { cellClass, cellValue, regionName } from '../domain/cellValues';
import { fileKey, mostLikely, seasonOf } from '../domain/outlook';
import { cellSizeKm, fmtNum, fmtPct } from '../domain/format';
import { formatDateLong, formatSeason, productOf } from '../domain/dates';
import { productTermTagged } from '../domain/products';
import { useI18n } from '../i18n';
import { useHover, type HoverStore, type HoverTarget } from './hover';
import type { MapOptions } from './options';
import { productOn, type MapView, type OutlookChoice } from './types';
import { useFollow, type TipRoom } from './useFollow';

interface Props {
  pkg: LoadedPackage;
  view: MapView;
  options: MapOptions;
  hover: HoverStore;
  /** part of the map that no panel covers, and the chrome to keep clear of, in map pixels */
  room: () => TipRoom;
}

/**
 * What is under the pointer: the published value and class of that cell first, then the department's average, then
 * the period, one short line each. Pointer only: the panel and the department names give the same facts as text.
 */
export function MapTooltip({ pkg, view, options, hover, room }: Props) {
  const target = useHover(hover);
  // the last words stay while the tooltip fades out
  const [kept, setKept] = useState(target);
  if (target && target !== kept) setKept(target);
  const shown = target ?? kept;
  const el = useRef<HTMLDivElement | null>(null);
  useFollow(el, hover, target !== null, room);
  if (!shown) return null;
  const product = productOn(view, shown.side);
  return (
    <div className="maptip" ref={el} data-open={target ? '' : undefined} aria-hidden="true">
      <p className="maptip-place">{regionName(pkg, shown.dept)}</p>
      {product ? (
        <IndicatorTip pkg={pkg} product={product} date={view.date} target={shown} smooth={options.render === 'smooth'} />
      ) : (
        <OutlookTip pkg={pkg} outlook={view.outlook} target={shown} />
      )}
    </div>
  );
}

function IndicatorTip({ pkg, product, date, target, smooth }: { pkg: LoadedPackage; product: ProductId; date: string; target: HoverTarget; smooth: boolean }) {
  const { t, classNames, locale } = useI18n();
  const { legend } = pkg.catalog;
  const record = recordAt(pkg.stats[product], target.dept, date).record;
  const mean = classOf(record?.mean ?? null, legend);
  const share = fmtPct(record?.share_le_minus1 ?? null, 0);
  const value = target.cell === null ? null : cellValue(pkg, product, date, target.cell);
  const cls = target.cell === null ? null : cellClass(pkg, product, date, target.cell);
  const term = productTermTagged(pkg.catalog, product);
  const km = cellSizeKm(productOf(pkg.catalog, product).grid.resolution_deg);
  return (
    <>
      <div className="maptip-cell">
        <p className="maptip-value">
          <span className={cls ? 'swatch' : 'swatch swatch-nodata'} style={cls ? { background: cls.color } : undefined} />
          <span className="num maptip-num">{fmtNum(value) ?? t.common.noData}</span>
          {cls && <span className="maptip-class">{classLabel(cls, classNames, locale)}</span>}
        </p>
        {/* smoothed, the colour under the pointer is interpolated: the line says the number is the published one */}
        <p className="maptip-meta">{smooth && value !== null ? t.tooltip.cellPublished(term, km) : t.tooltip.cellOf(term, km)}</p>
      </div>
      <div className="maptip-dept">
        <p className="maptip-row">
          <span>{t.tooltip.deptMean}</span>
          <span className="maptip-mean">
            {mean && <span className="swatch" style={{ background: mean.color }} />}
            <span className="num">{fmtNum(record?.mean ?? null) ?? t.common.noData}</span>
          </span>
        </p>
        {share && <p className="maptip-meta">{t.tooltip.shareDry(share)}</p>}
      </div>
      <p className="maptip-foot">{t.tooltip.months(formatDateLong(date, locale))}</p>
    </>
  );
}

function OutlookTip({ pkg, outlook, target }: { pkg: LoadedPackage; outlook: OutlookChoice; target: HoverTarget }) {
  const { t, locale } = useI18n();
  const valid = seasonOf(pkg.outlook, outlook.target)?.valid;
  const file = pkg.outlook?.files[fileKey(outlook.source, outlook.variable, outlook.target)];
  const cell = target.cell === null ? undefined : file?.cells.find((c) => c.id === target.cell);
  const dept = file?.regions[target.dept];
  const pct = (v: number | null) => (v === null ? '—' : `${Math.round(v)} %`);
  const line = (probs: TercileProbs) => {
    const { scenario, prob } = mostLikely(probs);
    if (prob === null) return t.outlook.noForecast;
    return scenario ? t.outlook.mostLikely(t.outlook.scenarioWord[outlook.variable][scenario], pct(prob)) : t.outlook.noTilt;
  };
  const block = (label: string, probs: TercileProbs) => (
    <div className="maptip-dept" key={label}>
      <p className="maptip-label">{label}</p>
      <p className="maptip-line">{line(probs)}</p>
      <p className="maptip-meta">{t.outlook.tipProbs(pct(probs.below), pct(probs.normal), pct(probs.above))}</p>
    </div>
  );
  return (
    <>
      <span className="chip chip-forecast maptip-chip">{t.situation.forecast}</span>
      {cell && block(t.tooltip.forecastCell, cell)}
      {dept && block(t.tooltip.deptMean, dept)}
      <p className="maptip-foot">
        {t.outlook.sourceShort[outlook.source]}, {t.outlook[outlook.variable].toLowerCase()}
        {valid ? `, ${formatSeason(valid.from, valid.to, locale)}` : ''}
      </p>
    </>
  );
}
