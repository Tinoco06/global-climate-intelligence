import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { MARK_TIMING, barMarkState, isMapBusy, nextPulseToken, type MarkState, type PulseToken } from './markTiming';
import { useArcTurn } from './useArcTurn';

/** The map stage's own `data-map` attribute says whether the map is being prepared; no stage means not busy. */
function readMapBusy(): boolean {
  return isMapBusy(document.querySelector('.mapstage')?.getAttribute('data-map'));
}

function holdsStage(node: Node): boolean {
  return node instanceof Element && (node.matches('.mapstage') || node.querySelector('.mapstage') !== null);
}

/** Whether a batch of DOM changes can have changed the answer: a `data-map` changed, or a stage came or went. */
function touchesStage(records: readonly MutationRecord[]): boolean {
  return records.some(
    (r) => r.type === 'attributes' || [...r.addedNodes].some(holdsStage) || [...r.removedNodes].some(holdsStage),
  );
}

/**
 * The top-bar mark's state (ADR-0022 §3-4). It is alive for the first seconds and then rests. It turns while the map
 * is being prepared, and it pulses once after `pulseKey` (the source and the date on the map) changes. Pass `ref`
 * to the mark: the loading turn runs through it.
 */
export function useBarMark(pulseKey: string | undefined): {
  state: MarkState;
  pulse: PulseToken;
  ref: RefObject<SVGSVGElement | null>;
} {
  const ref = useRef<SVGSVGElement | null>(null);
  const [alive, setAlive] = useState(true);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState<{ token: PulseToken; pulsing: boolean }>({ token: null, pulsing: false });
  const last = useRef<{ key: string | undefined; token: PulseToken }>({ key: pulseKey, token: null });
  const pulseTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    const id = setTimeout(() => setAlive(false), MARK_TIMING.aliveMs);
    return () => clearTimeout(id);
  }, []);

  // The stage may mount late, remount or go away, so insertions and removals are watched as well as the attribute;
  // the stage is read again only when a change can have touched it.
  // A layout effect reads the stage before the first paint, so the mark lands from its flight already turning.
  useLayoutEffect(() => {
    const sync = () => setBusy(readMapBusy());
    sync();
    const watcher = new MutationObserver((records) => {
      if (touchesStage(records)) sync();
    });
    watcher.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['data-map'] });
    return () => watcher.disconnect();
  }, []);

  // Every change restarts the pulse, which ends MARK_TIMING.pulseMs after the last change; the first value never pulses.
  useEffect(() => {
    const token = nextPulseToken(last.current.key, pulseKey, last.current.token);
    const changed = token !== last.current.token;
    last.current = { key: pulseKey, token };
    if (!changed) return;
    setPulse({ token, pulsing: true });
    clearTimeout(pulseTimer.current);
    pulseTimer.current = setTimeout(() => setPulse((p) => ({ ...p, pulsing: false })), MARK_TIMING.pulseMs);
  }, [pulseKey]);

  useEffect(() => () => clearTimeout(pulseTimer.current), []);

  const elapsedMs = alive ? 0 : MARK_TIMING.aliveMs;
  const state = barMarkState({ elapsedMs, busy, pulsing: pulse.pulsing });
  useArcTurn(ref, state === 'busy');
  return { state, pulse: pulse.token, ref };
}
