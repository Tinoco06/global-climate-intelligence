import { useEffect, useRef, useState } from 'react';
import { countUpAt, MOTION } from '../motion';
import { useReducedMotion } from './useMediaQuery';

/**
 * Animate a displayed number toward `target`. The animation is decoration only: the final value is always the
 * exact target, and reduced motion shows it immediately. null passes through untouched (no data is never 0).
 */
export function useCountUp(target: number | null, duration: number = MOTION.count): number | null {
  const reduced = useReducedMotion();
  const [shown, setShown] = useState<number | null>(target);
  const from = useRef<number | null>(target);

  useEffect(() => {
    if (target === null || reduced || from.current === null) {
      from.current = target;
      setShown(target);
      return;
    }
    const start = from.current;
    if (start === target) return;
    const t0 = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const v = countUpAt(start, target, now - t0, duration);
      from.current = v;
      setShown(v);
      if (v !== target) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [target, reduced, duration]);

  return shown;
}
