import type { CSSProperties, ReactElement } from 'react';
import type { Legend } from '../types';
import { classOf } from '../domain/legend';
import { classLabel } from '../domain/classes';
import { fmtNum } from '../domain/format';
import { useI18n } from '../i18n';
import { CountUp } from './CountUp';

interface Props {
  /** the region's drought indicator value; null = no data */
  value: number | null;
  legend: Legend;
  /** hero: the one headline figure of a view; column: one of two readings side by side */
  size?: 'hero' | 'column';
}

const two = (v: number) => fmtNum(v) ?? '';

/**
 * A drought indicator value as a headline: the figure, then its legend class (plain name with the interval kept
 * visible) beside a key in the class colour. The figure counts to a new value; the class and its colour are always
 * those of the real value. The colour is the catalog's, carried in --cls for the key and its faint glow.
 */
export function ClassReading({ value, legend, size = 'column' }: Props): ReactElement {
  const { t, classNames, locale } = useI18n();
  const cls = classOf(value, legend);
  const style = { '--cls': cls?.color ?? legend.no_data_color } as CSSProperties;
  return (
    <span className={`creading creading-${size}${cls ? '' : ' is-empty'}`} style={style}>
      <span className="creading-key" aria-hidden="true" />
      <CountUp className="num creading-value" value={value} format={two} noData={t.common.noData} />
      {cls && <span className="creading-class">{classLabel(cls, classNames, locale)}</span>}
    </span>
  );
}
