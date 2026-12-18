import type { Ref } from 'react';
import { MARK_ARCS, MARK_BAR_PATH, MARK_DOT, MARK_VIEWBOX, arcPath } from './geometry';
import type { MarkState, PulseToken } from './markTiming';

export type MarkVariant = 'boot' | 'bar';

interface GciMarkProps {
  variant: MarkVariant;
  state?: MarkState;
  pulse?: PulseToken;
  className?: string;
  /** The top bar's loading turn reaches the arcs through it (useArcTurn). */
  ref?: Ref<SVGSVGElement>;
}

/**
 * The GCI isohyet mark (ADR-0022): three open isohyets form a "G" around a crossbar and today's point. The component
 * only draws. The motion lives in styles/brand.css and follows the variant and the `data-state` and `data-pulse`
 * attributes, except the top bar's loading turn, which runs in useArcTurn. It is decorative: the product name is
 * always written next to it.
 */
export function GciMark({ variant, state, pulse, className, ref }: GciMarkProps) {
  const classes = ['gci-mark', `gci-mark--${variant}`, className].filter(Boolean).join(' ');
  return (
    <svg
      ref={ref}
      className={classes}
      viewBox={MARK_VIEWBOX}
      aria-hidden="true"
      focusable="false"
      data-state={state}
      data-pulse={pulse ?? undefined}
    >
      {MARK_ARCS.map(({ name, r }) => (
        <g key={name} className={`gci-arc gci-arc--${name}`} data-arc={name}>
          <path className="gci-arc-line" pathLength={100} d={arcPath(r)} />
          {name === 'outer' && <path className="gci-flow" pathLength={100} d={arcPath(r)} />}
        </g>
      ))}
      <path className="gci-bar" d={MARK_BAR_PATH} />
      <circle className="gci-dot" cx={MARK_DOT.cx} cy={MARK_DOT.cy} r={MARK_DOT.r} />
    </svg>
  );
}
