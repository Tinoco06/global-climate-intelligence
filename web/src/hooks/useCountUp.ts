import { useEffect, useRef, useState, type RefObject } from 'react';
import { countUpAt, MOTION } from '../motion';
import { isUnseen, markUnseen } from './unseen';
import { useReducedMotion } from './useMediaQuery';

const drawable = (v: number | null): v is number => v !== null && Number.isFinite(v);

/**
 * Where a count-up starts: the number on screen, when there is one and the new value differs from it. null means the
 * new value is shown at once: nothing on screen yet, no data (never counted to or from), or a number that cannot be drawn.
 */
export function countUpStart(shown: number | null, target: number | null): number | null {
  if (!drawable(shown) || !drawable(target) || shown === target) return null;
  return shown;
}

export interface CountUpLabels {
  /** what the eye sees: the counting number */
  shown: string;
  /** what assistive technology reads: always the final value, never an intermediate one */
  final: string;
}

/** The two texts of a counting figure, both made with the caller's formatter so they round like every other figure. */
export function countUpLabels(shown: number | null, target: number | null, format: (v: number) => string, noData: string): CountUpLabels {
  if (!drawable(target)) return { shown: noData, final: noData };
  const final = format(target);
  return { shown: drawable(shown) ? format(shown) : final, final };
}

/**
 * Animate a displayed number toward `target` when it changes. The animation is decoration only: the final value is
 * always the exact target, and reduced motion shows it immediately. null passes through untouched (no data is never 0).
 * The ref is for the element that shows the number: while it is out of view nothing counts.
 */
export function useCountUp<T extends Element>(target: number | null, duration: number = MOTION.count): [RefObject<T | null>, number | null] {
  const ref = useRef<T | null>(null);
  const reduced = useReducedMotion();
  const [shown, setShown] = useState<number | null>(target);
  const from = useRef<number | null>(target);

  useEffect(() => markUnseen(ref.current), []);

  useEffect(() => {
    const start = reduced || isUnseen(ref.current) ? null : countUpStart(from.current, target);
    if (start === null || target === null) {
      from.current = target;
      setShown(target);
      return;
    }
    const end: number = target;
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const v = countUpAt(start, end, now - t0, duration);
      from.current = v;
      setShown(v);
      if (v !== end) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduced, duration]);

  return [ref, shown];
}
