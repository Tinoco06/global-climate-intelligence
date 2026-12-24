import type { ReactElement } from 'react';
import { countUpLabels, useCountUp } from '../hooks/useCountUp';

interface Props {
  value: number | null;
  /** formats the counting number and the final one alike, so the figure rounds as it does everywhere else */
  format: (v: number) => string;
  /** shown instead of a number when there is no value */
  noData: string;
  className?: string;
}

/**
 * A key figure that counts to its new value when the value changes; the last frame is the exact value. The counting
 * number is for the eye only: assistive technology reads the final value from a visually hidden twin, once, so no
 * intermediate number is ever announced. At rest the figure is plain text.
 */
export function CountUp({ value, format, noData, className }: Props): ReactElement {
  const [ref, shown] = useCountUp<HTMLSpanElement>(value);
  const labels = countUpLabels(shown, value, format, noData);
  const cls = className ? `countup ${className}` : 'countup';
  if (labels.shown === labels.final) {
    return (
      <span ref={ref} className={cls}>
        {labels.final}
      </span>
    );
  }
  return (
    <span ref={ref} className={`${cls} is-counting`}>
      <span className="countup-shown" aria-hidden="true">
        {labels.shown}
      </span>
      <span className="sr-only">{labels.final}</span>
    </span>
  );
}
