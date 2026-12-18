import { useEffect, useLayoutEffect, useRef, type RefObject } from 'react';
import { ARC_TURN, settleEasing, settlePlan, turnTravelled, type ArcTurnSpec } from './arcTurn';
import type { ArcName } from './geometry';

interface TurningArc {
  readonly el: SVGGElement;
  readonly turn: ArcTurnSpec;
}

function turningArcs(root: SVGSVGElement): TurningArc[] {
  return [...root.querySelectorAll<SVGGElement>('.gci-arc')].flatMap((el) => {
    const turn: ArcTurnSpec | undefined = ARC_TURN[el.dataset.arc as ArcName];
    return turn ? [{ el, turn }] : [];
  });
}

/** Starts an arc's endless turn from where the arc stands. */
function startTurn({ el, turn }: TurningArc, travelledDeg: number): Animation {
  const animation = el.animate(
    { rotate: ['0deg', `${turn.dir * 360}deg`] },
    { duration: turn.turnMs, iterations: Infinity, easing: 'linear' },
  );
  animation.currentTime = (travelledDeg / 360) * turn.turnMs;
  return animation;
}

/** Brings a turning arc to rest at the end of its turn; null when it is already at rest. */
function settleTurn({ el, turn }: TurningArc, travelledDeg: number): Animation | null {
  const plan = settlePlan(travelledDeg, turn.turnMs);
  if (!plan) return null;
  // the settle ends at a whole turn, which looks the same as no turn, so the arc does not move when it is removed
  return el.animate(
    { rotate: [`${turn.dir * travelledDeg}deg`, `${turn.dir * 360}deg`] },
    { duration: plan.durationMs, easing: settleEasing(plan.startSlope) },
  );
}

/**
 * The top bar's loading turn (ADR-0022 §4). It runs on the Web Animations API, not in brand.css, so that when the
 * map is ready each arc comes to rest from where it stands instead of jumping back (ARC_TURN, settlePlan). It
 * animates `rotate`, which adds to the `transform` that fans the arcs out under the pointer.
 */
export function useArcTurn(svg: RefObject<SVGSVGElement | null>, turning: boolean): void {
  const running = useRef<readonly Animation[]>([]);
  useLayoutEffect(() => {
    const root = svg.current;
    if (!root || typeof root.animate !== 'function') return;
    // read every angle before cancelling anything: a cancelled animation puts its arc back at rest
    const arcs = turningArcs(root).map((arc) => ({
      arc,
      travelled: turnTravelled(getComputedStyle(arc.el).rotate, arc.turn.dir),
    }));
    running.current.forEach((animation) => animation.cancel());
    running.current = arcs.flatMap(({ arc, travelled }) => {
      const animation = turning ? startTurn(arc, travelled) : settleTurn(arc, travelled);
      return animation ? [animation] : [];
    });
  }, [svg, turning]);
  useEffect(() => () => running.current.forEach((animation) => animation.cancel()), []);
}
