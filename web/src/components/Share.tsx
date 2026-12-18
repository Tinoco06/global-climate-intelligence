import type { ReactElement } from 'react';
import { fmtPct } from '../domain/format';
import { useT } from '../i18n';
import { CountUp } from './CountUp';

/** A share as a whole-number percentage without its unit: fmtPct's own text, so it rounds exactly the same. */
export function pctFigure(v: number): string {
  return (fmtPct(v, 0) ?? '').replace(/\s*%$/, '');
}

/**
 * A share of the territory as a key figure: the whole-number percentage, counted to a new value when it changes, with
 * its unit set small beside it. A missing share reads "no data", never 0 %.
 */
export function Share({ value }: { value: number | null }): ReactElement {
  const t = useT();
  return (
    <span className="share">
      <CountUp className="num share-value" value={value} format={pctFigure} noData={t.common.noData} />
      {value !== null && <span className="share-unit">%</span>}
    </span>
  );
}
